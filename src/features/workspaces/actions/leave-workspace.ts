"use server";

import { and, count, eq, inArray } from "drizzle-orm";

import { getSession } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { project, task, workspace, workspaceMember } from "@/lib/db/schema";

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type WorkspaceRole = (typeof workspaceMember.$inferSelect)["role"];

export type LeaveWorkspaceResult =
  | {
      success: true;
      membership: {
        id: string;
        workspaceId: string;
        userId: string;
        role: WorkspaceRole;
      };
    }
  | {
      success: false;
      message: string;
    };

export async function leaveWorkspaceAction(
  workspaceId: string,
): Promise<LeaveWorkspaceResult> {
  // 1. Authenticate the user who wants to leave.
  const session = await getSession();

  if (!session) {
    return {
      success: false,
      message: "You must be signed in to leave a workspace.",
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
      // 3. Lock the workspace row.
      // This serializes this operation with other membership mutations.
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

      // 4. Read the current user's membership and role from the database.
      const [membership] = await tx
        .select({
          id: workspaceMember.id,
          workspaceId: workspaceMember.workspaceId,
          userId: workspaceMember.userId,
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

      // 5. Protect workspace ownership.
      if (membership.role === "OWNER") {
        const [ownerCountResult] = await tx
          .select({
            total: count(),
          })
          .from(workspaceMember)
          .where(
            and(
              eq(workspaceMember.workspaceId, workspaceId),
              eq(workspaceMember.role, "OWNER"),
            ),
          );

        if (Number(ownerCountResult.total) <= 1) {
          return {
            success: false as const,
            message:
              "You are the last workspace owner. Transfer ownership before leaving.",
          };
        }
      }

      // 6. Unassign this user from tasks across the workspace.
      // This must happen before deleting membership because of the
      // task_project_assignee_fk constraint.
      await tx
        .update(task)
        .set({
          assigneeId: null,
        })
        .where(
          and(
            eq(task.assigneeId, session.user.id),
            inArray(
              task.projectId,
              tx
                .select({
                  id: project.id,
                })
                .from(project)
                .where(eq(project.workspaceId, workspaceId)),
            ),
          ),
        );
      const test = await tx
        .update(task)
        .set({
          assigneeId: null,
        })
        .where(
          and(
            eq(task.assigneeId, session.user.id),
            inArray(
              task.projectId,
              tx
                .select({
                  id: project.id,
                })
                .from(project)
                .where(eq(project.workspaceId, workspaceId)),
            ),
          ),
        )
        .toSQL();
      console.log("fefeeeeeee", test);
      // 7. Delete the user's workspace membership.
      // Project memberships are removed through the existing cascade FK.
      const [deletedMembership] = await tx
        .delete(workspaceMember)
        .where(
          and(
            eq(workspaceMember.workspaceId, workspaceId),
            eq(workspaceMember.userId, session.user.id),
            eq(workspaceMember.role, membership.role),
          ),
        )
        .returning({
          id: workspaceMember.id,
          workspaceId: workspaceMember.workspaceId,
          userId: workspaceMember.userId,
          role: workspaceMember.role,
        });

      if (!deletedMembership) {
        return {
          success: false as const,
          message: "Your workspace membership could not be removed.",
        };
      }

      return {
        success: true as const,
        membership: deletedMembership,
      };
    });
  } catch {
    return {
      success: false,
      message: "We couldn't leave this workspace. Please try again.",
    };
  }
}
