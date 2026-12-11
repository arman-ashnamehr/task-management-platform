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
import { updateTaskSchema } from "@/lib/validations/task";

type UpdateTaskResult = { success: true } | { success: false; error: string };

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function updateTaskAction(
  workspaceId: string,
  projectId: string,
  taskId: string,
  formData: FormData,
): Promise<UpdateTaskResult> {
  const session = await getSession();

  if (!session?.user?.id) {
    return { success: false, error: "You must be signed in." };
  }

  const userId = session.user.id;

  if (
    !UUID_REGEX.test(workspaceId) ||
    !UUID_REGEX.test(projectId) ||
    !UUID_REGEX.test(taskId)
  ) {
    return { success: false, error: "Invalid request." };
  }

  const validationResult = updateTaskSchema.safeParse({
    title: formData.get("title"),
    description: formData.get("description") || undefined,
    status: formData.get("status"),
    priority: formData.get("priority"),
    assigneeId: formData.get("assigneeId") || undefined,
    dueDate: formData.get("dueDate") || undefined,
  });

  if (!validationResult.success) {
    return {
      success: false,
      error: "Please check the task details and try again.",
    };
  }

  const input = validationResult.data;

  try {
    return await db.transaction(async (tx) => {
      // Lock the workspace and project rows before checking permissions.
      // This follows the locking convention used by our other mutations.
      const [workspaceRecord] = await tx
        .select({ id: workspace.id })
        .from(workspace)
        .where(eq(workspace.id, workspaceId))
        .for("update");

      if (!workspaceRecord) {
        return { success: false, error: "Workspace not found." };
      }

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

      // Read the actor's current workspace role from the database.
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

      // Read the actor's project role, if they have explicit membership.
      const [projectMembership] = await tx
        .select({ role: projectMember.role })
        .from(projectMember)
        .where(
          and(
            eq(projectMember.projectId, projectId),
            eq(projectMember.userId, userId),
          ),
        );

      // Fetch the task only if it belongs to this project.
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

      const isWorkspaceAdmin =
        workspaceMembership.role === "OWNER" ||
        workspaceMembership.role === "ADMIN";

      const isProjectManager = projectMembership?.role === "MANAGER";

      const isAssignedProjectMember =
        projectMembership?.role === "MEMBER" &&
        existingTask.assigneeId === userId;

      // Authorization is based on the actor's current database roles.
      const canEdit =
        isWorkspaceAdmin || isProjectManager || isAssignedProjectMember;

      if (!canEdit) {
        return {
          success: false,
          error: "You do not have permission to edit this task.",
        };
      }

      // Validate the new assignee, if one was provided.
      if (input.assigneeId) {
        const [assigneeWorkspaceMembership] = await tx
          .select({ userId: workspaceMember.userId })
          .from(workspaceMember)
          .where(
            and(
              eq(workspaceMember.workspaceId, workspaceId),
              eq(workspaceMember.userId, input.assigneeId),
            ),
          );

        if (!assigneeWorkspaceMembership) {
          return {
            success: false,
            error: "The selected assignee is not a workspace member.",
          };
        }

        const [assigneeProjectMembership] = await tx
          .select({ userId: projectMember.userId })
          .from(projectMember)
          .where(
            and(
              eq(projectMember.projectId, projectId),
              eq(projectMember.userId, input.assigneeId),
            ),
          );

        // Workspace OWNERs and ADMINs have automatic project access.
        // Create explicit project membership if they are not already members.
        if (!assigneeProjectMembership) {
          const [assigneeWorkspaceRole] = await tx
            .select({ role: workspaceMember.role })
            .from(workspaceMember)
            .where(
              and(
                eq(workspaceMember.workspaceId, workspaceId),
                eq(workspaceMember.userId, input.assigneeId),
              ),
            );

          const isAssigneeWorkspaceAdmin =
            assigneeWorkspaceRole?.role === "OWNER" ||
            assigneeWorkspaceRole?.role === "ADMIN";

          if (!isAssigneeWorkspaceAdmin) {
            return {
              success: false,
              error: "The selected assignee is not a project member.",
            };
          }

          await tx
            .insert(projectMember)
            .values({
              workspaceId,
              projectId,
              userId: input.assigneeId,
              role: "MEMBER",
            })
            .onConflictDoNothing();
        }
      }

      const dueDate =
        input.dueDate ? new Date(`${input.dueDate}T00:00:00.000Z`) : null;

      await tx
        .update(task)
        .set({
          title: input.title,
          description: input.description ?? null,
          status: input.status,
          priority: input.priority,
          assigneeId: input.assigneeId ?? null,
          dueDate,
          updatedAt: new Date(),
        })
        .where(and(eq(task.id, taskId), eq(task.projectId, projectId)));

      return { success: true };
    });
  } catch {
    return {
      success: false,
      error: "Something went wrong while updating the task.",
    };
  }
}
