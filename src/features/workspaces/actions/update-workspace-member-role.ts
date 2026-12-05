"use server";

import { and, eq, inArray } from "drizzle-orm";

import { getSession } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { workspace, workspaceMember } from "@/lib/db/schema";

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type WorkspaceRole = (typeof workspaceMember.$inferSelect)["role"];

export type UpdateWorkspaceMemberRoleResult =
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

export async function updateWorkspaceMemberRoleAction(
  workspaceId: string,
  targetUserId: string,
  requestedRole: string,
): Promise<UpdateWorkspaceMemberRoleResult> {
  // 1. Authenticate the actor.
  const session = await getSession();

  if (!session) {
    return {
      success: false,
      message: "You must be signed in to change workspace member roles.",
    };
  }

  // 2. Validate untrusted input.
  if (
    typeof workspaceId !== "string" ||
    !UUID_PATTERN.test(workspaceId) ||
    typeof targetUserId !== "string" ||
    typeof requestedRole !== "string"
  ) {
    return {
      success: false,
      message: "Invalid workspace, user, or role.",
    };
  }

  const normalizedTargetUserId = targetUserId.trim();

  if (
    !normalizedTargetUserId ||
    normalizedTargetUserId.length > 255 ||
    (requestedRole !== "ADMIN" && requestedRole !== "MEMBER")
  ) {
    return {
      success: false,
      message: "Invalid workspace, user, or role.",
    };
  }

  try {
    // 3. Serialize workspace membership mutations.
    const result = await db.transaction(async (tx) => {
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
      //We don't accept OWNER from the browser or trust a role passed as a parameter.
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

      // 5. Only workspace OWNER can change workspace roles.
      if (actorMembership.role !== "OWNER") {
        return {
          success: false as const,
          message: "Only workspace owners can change member roles.",
        };
      }

      // 6. Prevent users from changing their own role.
      if (normalizedTargetUserId === session.user.id) {
        return {
          success: false as const,
          message: "You cannot change your own workspace role.",
        };
      }

      // 7. Find the target's existing workspace membership.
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

      // 8. Ownership changes must use a separate transfer workflow.
      if (targetMembership.role === "OWNER") {
        return {
          success: false as const,
          message: "Workspace owner roles cannot be changed here.",
        };
      }

      // 9. Update only ADMIN or MEMBER memberships.
      // This condition is an additional database-level safeguard.
      const [updatedMember] = await tx
        .update(workspaceMember)
        .set({
          role: requestedRole,
        })
        .where(
          and(
            eq(workspaceMember.workspaceId, workspaceId),
            eq(workspaceMember.userId, normalizedTargetUserId),
            // where workspaceMember.role in ('ADMIN','MEMBER')
            inArray(workspaceMember.role, ["ADMIN", "MEMBER"]),
          ),
        )
        .returning({
          id: workspaceMember.id,
          userId: workspaceMember.userId,
          role: workspaceMember.role,
        });

      if (!updatedMember) {
        return {
          success: false as const,
          message: "This workspace membership could not be updated.",
        };
      }

      return {
        success: true as const,
        member: updatedMember,
      };
    });

    return result;
  } catch {
    return {
      success: false,
      message:
        "We couldn't update this workspace member's role. Please try again.",
    };
  }
}
