"use server";

import { and, eq } from "drizzle-orm";

import { getSession } from "@/lib/auth/session";
import { db } from "@/lib/db";
import {
  project,
  projectMember,
  task,
  workspace,
  workspaceMember,
} from "@/lib/db/schema";

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type RemoveProjectMemberResult =
  | {
      success: true;
      member: {
        id: string;
        userId: string;
        role: "MANAGER" | "MEMBER";
      };
    }
  | {
      success: false;
      message: string;
    };

export async function removeProjectMemberAction(
  projectId: string,
  targetUserId: string,
): Promise<RemoveProjectMemberResult> {
  // 1. Authenticate the actor.
  const session = await getSession();

  if (!session) {
    return {
      success: false,
      message: "You must be signed in to remove a project member.",
    };
  }

  // 2. Validate untrusted input.
  if (
    typeof projectId !== "string" ||
    !UUID_PATTERN.test(projectId) ||
    typeof targetUserId !== "string"
  ) {
    return {
      success: false,
      message: "Invalid project or user.",
    };
  }

  const normalizedTargetUserId = targetUserId.trim();

  if (!normalizedTargetUserId || normalizedTargetUserId.length > 255) {
    return {
      success: false,
      message: "Invalid project or user.",
    };
  }

  try {
    const result = await db.transaction(async (tx) => {
      // 3. Find the workspace that owns this project.
      const [projectRecord] = await tx
        .select({
          workspaceId: project.workspaceId,
        })
        .from(project)
        .where(eq(project.id, projectId))
        .limit(1);

      if (!projectRecord) {
        return {
          success: false as const,
          message: "Project not found.",
        };
      }

      // 4. Lock the workspace.
      // This coordinates project-member removal with workspace-member removal.
      const [lockedWorkspace] = await tx
        .select({
          id: workspace.id,
        })
        .from(workspace)
        .where(eq(workspace.id, projectRecord.workspaceId))
        .for("update")
        .limit(1);

      if (!lockedWorkspace) {
        return {
          success: false as const,
          message: "Project not found.",
        };
      }

      // 5. Read the actor's workspace role from the database.
      const [actorWorkspaceMembership] = await tx
        .select({
          role: workspaceMember.role,
        })
        .from(workspaceMember)
        .where(
          and(
            eq(workspaceMember.workspaceId, projectRecord.workspaceId),
            eq(workspaceMember.userId, session.user.id),
          ),
        )
        .limit(1);

      if (!actorWorkspaceMembership) {
        return {
          success: false as const,
          message: "Project not found.",
        };
      }

      // 6. Read the actor's project role.
      const [actorProjectMembership] = await tx
        .select({
          role: projectMember.role,
        })
        .from(projectMember)
        .where(
          and(
            eq(projectMember.projectId, projectId),
            eq(projectMember.userId, session.user.id),
          ),
        )
        .limit(1);

      const isWorkspaceAdmin =
        actorWorkspaceMembership.role === "OWNER" ||
        actorWorkspaceMembership.role === "ADMIN";

      const isProjectManager = actorProjectMembership?.role === "MANAGER";

      if (!isWorkspaceAdmin && !isProjectManager) {
        return {
          success: false as const,
          message: "You don't have permission to remove project members.",
        };
      }

      // 7. Find the target's existing project membership.
      const [targetMembership] = await tx
        .select({
          id: projectMember.id,
          userId: projectMember.userId,
          role: projectMember.role,
        })
        .from(projectMember)
        .where(
          and(
            eq(projectMember.projectId, projectId),
            eq(projectMember.userId, normalizedTargetUserId),
          ),
        )
        .limit(1);

      if (!targetMembership) {
        return {
          success: false as const,
          message: "This user is not a member of the project.",
        };
      }

      // 8. Project managers can remove MEMBER, but not MANAGER.
      if (targetMembership.role === "MANAGER" && !isWorkspaceAdmin) {
        return {
          success: false as const,
          message:
            "Only workspace administrators can remove a project manager.",
        };
      }

      // 9. Unassign the target from tasks in this project.
      await tx
        .update(task)
        .set({
          assigneeId: null,
        })
        .where(
          and(
            eq(task.projectId, projectId),
            eq(task.assigneeId, normalizedTargetUserId),
          ),
        );

      // 10. Delete the project membership.
      // Keep the MEMBER condition for project managers as a final safeguard.
      const deleteConditions =
        isWorkspaceAdmin ?
          and(
            eq(projectMember.projectId, projectId),
            eq(projectMember.userId, normalizedTargetUserId),
          )
        : and(
            eq(projectMember.projectId, projectId),
            eq(projectMember.userId, normalizedTargetUserId),
            eq(projectMember.role, "MEMBER"),
          );

      const [deletedMember] = await tx
        .delete(projectMember)
        .where(deleteConditions)
        .returning({
          id: projectMember.id,
          userId: projectMember.userId,
          role: projectMember.role,
        });

      if (!deletedMember) {
        return {
          success: false as const,
          message: "The membership changed or can no longer be removed.",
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
      message: "We couldn't remove this project member. Please try again.",
    };
  }
}
