"use server";

import { and, eq, inArray, count } from "drizzle-orm";

import { getSession } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { project, task, workspace, workspaceMember } from "@/lib/db/schema";

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type WorkspaceRole = (typeof workspaceMember.$inferSelect)["role"];

export type RemoveWorkspaceMemberResult =
  | {
      success: true;
      member: {
        id: string;
        userId: string;
        role: WorkspaceRole;
      };
    }
  | {
      success: false;
      message: string;
    };

export async function removeWorkspaceMemberAction(
  workspaceId: string,
  targetUserId: string,
): Promise<RemoveWorkspaceMemberResult> {
  // 1. Authenticate the actor.
  const session = await getSession();

  if (!session) {
    return {
      success: false,
      message: "You must be signed in to remove a workspace member.",
    };
  }

  // 2. Validate untrusted input.
  // 2. Validate untrusted input.
  if (
    typeof workspaceId !== "string" ||
    !UUID_PATTERN.test(workspaceId) ||
    typeof targetUserId !== "string"
  ) {
    return {
      success: false,
      message: "Invalid workspace or user.",
    };
  }

  const normalizedTargetUserId = targetUserId.trim();

  if (!normalizedTargetUserId || normalizedTargetUserId.length > 255) {
    return {
      success: false,
      message: "Invalid workspace or user.",
    };
  }

  try {
    const result = await db.transaction(async (tx) => {
      // 3. Lock the workspace to serialize membership mutations.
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
      const [actorMembership] = await tx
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

      if (!actorMembership) {
        return {
          success: false as const,
          message: "Workspace not found.",
        };
      }

      const isOwner = actorMembership.role === "OWNER";
      const isAdmin = actorMembership.role === "ADMIN";

      if (!isOwner && !isAdmin) {
        return {
          success: false as const,
          message: "You don't have permission to remove workspace members.",
        };
      }

      // 5. Prevent self-removal through this action.
      if (normalizedTargetUserId === session.user.id) {
        return {
          success: false as const,
          message: "You cannot remove yourself from this workspace.",
        };
      }

      // 6. Retrieve the target's existing membership.
      const [targetMembership] = await tx
        .select({
          id: workspaceMember.id,
          userId: workspaceMember.userId,
          role: workspaceMember.role,
        })
        .from(workspaceMember)
        .where(
          and(
            eq(workspaceMember.workspaceId, workspaceId),
            eq(workspaceMember.userId, normalizedTargetUserId),
          ),
        )
        .limit(1);

      if (!targetMembership) {
        return {
          success: false as const,
          message: "This user is not a member of the workspace.",
        };
      }

      // 7. ADMIN can remove MEMBER only.
      if (!isOwner && targetMembership.role !== "MEMBER") {
        return {
          success: false as const,
          message: "Only workspace owners can remove workspace admins.",
        };
      }
      // multiple workspace owners are allowed. The action should prevent removal of the last OWNER,
      // rather than automatically blocking removal of every OWNER. An OWNER may remove another OWNER if at least one other owner remains;
      // an ADMIN cannot remove an OWNER.
      // OWNER memberships must use a separate ownership workflow.
      if (targetMembership.role === "OWNER") {
        if (!isOwner) {
          return {
            success: false as const,
            message: "Only workspace owners can remove another owner.",
          };
        }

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
            message: "The last workspace owner cannot be removed.",
          };
        }
      }

      // 8. Unassign the user from tasks in every project
      // belonging to this workspace.
      await tx
        .update(task)
        .set({
          assigneeId: null,
        })
        .where(
          and(
            eq(task.assigneeId, normalizedTargetUserId),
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

      // 9. Delete workspace membership.
      // The project_member FK cascades the user's project memberships.
      const [deletedMember] = await tx
        .delete(workspaceMember)
        .where(
          and(
            eq(workspaceMember.workspaceId, workspaceId),
            eq(workspaceMember.userId, normalizedTargetUserId),
            eq(workspaceMember.role, targetMembership.role),
          ),
        )
        .returning({
          id: workspaceMember.id,
          userId: workspaceMember.userId,
          role: workspaceMember.role,
        });

      if (!deletedMember) {
        return {
          success: false as const,
          message: "The workspace membership could not be removed.",
        };
      }

      return {
        success: true as const,
        member: deletedMember,
      };
    });

    return result;
  } catch {
    return {
      success: false,
      message: "We couldn't remove this workspace member. Please try again.",
    };
  }
}
