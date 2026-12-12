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

type DeleteTaskResult = { success: true } | { success: false; error: string };

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function deleteTaskAction(
  workspaceId: string,
  projectId: string,
  taskId: string,
): Promise<DeleteTaskResult> {
  // 1. Authenticate the current user.
  const session = await getSession();

  if (!session?.user?.id) {
    return { success: false, error: "You must be signed in." };
  }

  const userId = session.user.id;

  // 2. Validate all identifiers.
  if (
    !UUID_REGEX.test(workspaceId) ||
    !UUID_REGEX.test(projectId) ||
    !UUID_REGEX.test(taskId)
  ) {
    return { success: false, error: "Invalid request." };
  }

  try {
    return await db.transaction(async (tx) => {
      // 3. Lock the workspace.
      const [workspaceRecord] = await tx
        .select({ id: workspace.id })
        .from(workspace)
        .where(eq(workspace.id, workspaceId))
        .for("update");

      if (!workspaceRecord) {
        return { success: false, error: "Workspace not found." };
      }

      // 4. Lock the project and verify its workspace.
      const [projectRecord] = await tx
        .select({ id: project.id })
        .from(project)
        .where(
          and(eq(project.id, projectId), eq(project.workspaceId, workspaceId)),
        )
        .for("update");

      if (!projectRecord) {
        return { success: false, error: "Project not found." };
      }

      // 5. Read the actor's current workspace role.
      const [workspaceMembership] = await tx
        .select({ role: workspaceMember.role })
        .from(workspaceMember)
        .where(
          and(
            eq(workspaceMember.workspaceId, workspaceId),
            eq(workspaceMember.userId, userId),
          ),
        );

      if (!workspaceMembership) {
        return {
          success: false,
          error: "You do not have access to this workspace.",
        };
      }

      // 6. Read the actor's project role.
      const [projectMembership] = await tx
        .select({ role: projectMember.role })
        .from(projectMember)
        .where(
          and(
            eq(projectMember.projectId, projectId),
            eq(projectMember.userId, userId),
          ),
        );

      // 7. Fetch and lock the task.
      const [existingTask] = await tx
        .select({
          id: task.id,
          assigneeId: task.assigneeId,
        })
        .from(task)
        .where(and(eq(task.id, taskId), eq(task.projectId, projectId)))
        .for("update");

      if (!existingTask) {
        return { success: false, error: "Task not found." };
      }

      // 8. Determine deletion permissions.
      const isWorkspaceAdmin =
        workspaceMembership.role === "OWNER" ||
        workspaceMembership.role === "ADMIN";

      const isProjectManager = projectMembership?.role === "MANAGER";

      const isAssignedProjectMember =
        projectMembership?.role === "MEMBER" &&
        existingTask.assigneeId === userId;

      const canDelete =
        isWorkspaceAdmin || isProjectManager || isAssignedProjectMember;

      if (!canDelete) {
        return {
          success: false,
          error: "You do not have permission to delete this task.",
        };
      }

      // 9. Delete the task.
      const [deletedTask] = await tx
        .delete(task)
        .where(and(eq(task.id, taskId), eq(task.projectId, projectId)))
        .returning({ id: task.id });

      if (!deletedTask) {
        return { success: false, error: "Task not found." };
      }

      return { success: true };
    });
  } catch {
    return {
      success: false,
      error: "Something went wrong while deleting the task.",
    };
  }
}
