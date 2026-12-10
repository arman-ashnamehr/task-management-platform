"use server";

import { and, eq, inArray } from "drizzle-orm";

import { getSession } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { project, task, workspace, workspaceMember } from "@/lib/db/schema";

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type DeleteWorkspaceResult =
  | {
      success: true;
      workspaceId: string;
    }
  | {
      success: false;
      message: string;
    };

export async function deleteWorkspaceAction(
  workspaceId: string,
): Promise<DeleteWorkspaceResult> {
  // 1. Authenticate the current user.
  const session = await getSession();

  if (!session) {
    return {
      success: false,
      message: "You must be signed in to delete a workspace.",
    };
  }

  // 2. Validate the workspace ID.
  if (typeof workspaceId !== "string" || !UUID_PATTERN.test(workspaceId)) {
    return {
      success: false,
      message: "Invalid workspace.",
    };
  }

  try {
    return await db.transaction(async (tx) => {
      // 3. Lock the workspace to serialize this operation
      // with other workspace membership mutations.
      const [lockedWorkspace] = await tx
        .select({
          id: workspace.id,
        })
        .from(workspace)
        .where(eq(workspace.id, workspaceId))
        .for("update")
        .limit(1);

      if (!lockedWorkspace) {
        return {
          success: false as const,
          message: "Workspace not found.",
        };
      }

      // 4. Read the actor's current role from the database.
      const [membership] = await tx
        .select({
          role: workspaceMember.role,
        })
        .from(workspaceMember)
        .where(
          and(
            eq(workspaceMember.workspaceId, workspaceId),
            eq(workspaceMember.userId, session.user.id),
          ),
        )
        .limit(1);

      if (!membership) {
        return {
          success: false as const,
          message: "You are not a member of this workspace.",
        };
      }

      if (membership.role !== "OWNER") {
        return {
          success: false as const,
          message: "Only workspace owners can delete a workspace.",
        };
      }

      // 5. Delete tasks before projects and memberships.
      // task_project_assignee_fk uses ON DELETE NO ACTION,
      // so these references must be removed first.
      await tx.delete(task).where(
        inArray(
          task.projectId,
          tx
            .select({
              id: project.id,
            })
            .from(project)
            .where(eq(project.workspaceId, workspaceId)),
        ),
      );

      // 6. Delete the workspace.
      // Existing foreign keys cascade to projects,
      // workspace memberships, and project memberships.
      const [deletedWorkspace] = await tx
        .delete(workspace)
        .where(eq(workspace.id, workspaceId))
        .returning({
          id: workspace.id,
        });

      if (!deletedWorkspace) {
        return {
          success: false as const,
          message: "The workspace could not be deleted.",
        };
      }

      return {
        success: true as const,
        workspaceId: deletedWorkspace.id,
      };
    });
  } catch {
    return {
      success: false,
      message: "We couldn't delete this workspace. Please try again.",
    };
  }
}
