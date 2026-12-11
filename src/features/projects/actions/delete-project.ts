"use server";

import { and, eq } from "drizzle-orm";

import { getSession } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { project, task, workspace, workspaceMember } from "@/lib/db/schema";

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type DeleteProjectResult =
  | {
      success: true;
      projectId: string;
      workspaceId: string;
    }
  | {
      success: false;
      message: string;
    };

export async function deleteProjectAction(
  workspaceId: string,
  projectId: string,
): Promise<DeleteProjectResult> {
  // 1. Authenticate the current user.
  const session = await getSession();

  if (!session?.user) {
    return {
      success: false,
      message: "You must be signed in to delete a project.",
    };
  }

  // 2. Validate the supplied IDs.
  if (
    typeof workspaceId !== "string" ||
    !UUID_PATTERN.test(workspaceId) ||
    typeof projectId !== "string" ||
    !UUID_PATTERN.test(projectId)
  ) {
    return {
      success: false,
      message: "Invalid workspace or project.",
    };
  }

  try {
    return await db.transaction(async (tx) => {
      // 3. Lock the workspace to serialize this operation
      // with workspace membership and role mutations.
      const [lockedWorkspace] = await tx
        .select({ id: workspace.id })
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

      // 4. Verify that the project belongs to this workspace.
      const [projectRecord] = await tx
        .select({ id: project.id })
        .from(project)
        .where(
          and(eq(project.id, projectId), eq(project.workspaceId, workspaceId)),
        )
        .for("update")
        .limit(1);

      if (!projectRecord) {
        return {
          success: false as const,
          message: "Project not found.",
        };
      }

      // 5. Read the actor's current workspace role from the database.
      const [membership] = await tx
        .select({ role: workspaceMember.role })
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
          message: "You don't have access to this workspace.",
        };
      }

      // 6. Only workspace owners and admins can delete projects.
      if (membership.role !== "OWNER" && membership.role !== "ADMIN") {
        return {
          success: false as const,
          message: "Only workspace owners and admins can delete projects.",
        };
      }

      // 7. Delete tasks before deleting project memberships.
      // Tasks have a composite FK to ProjectMember with NO ACTION.
      await tx.delete(task).where(eq(task.projectId, projectId));

      // 8. Delete the project.
      // ProjectMember records are removed through ON DELETE CASCADE.
      const [deletedProject] = await tx
        .delete(project)
        .where(
          and(eq(project.id, projectId), eq(project.workspaceId, workspaceId)),
        )
        .returning({
          id: project.id,
          workspaceId: project.workspaceId,
        });

      if (!deletedProject) {
        return {
          success: false as const,
          message: "The project could not be deleted.",
        };
      }

      return {
        success: true as const,
        projectId: deletedProject.id,
        workspaceId: deletedProject.workspaceId,
      };
    });
  } catch {
    return {
      success: false,
      message: "We couldn't delete this project. Please try again.",
    };
  }
}
