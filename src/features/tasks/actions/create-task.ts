"use server";

import { and, eq } from "drizzle-orm";

import { getUserProject } from "@/features/projects/queries/get-user-project";
import { getSession } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { projectMember, task, workspaceMember } from "@/lib/db/schema";
import { createTaskSchema } from "@/lib/validations/task";

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// type CreatedTask = {
//   id: string;
//   projectId: string;
//   title: string;
//   description: string | null;
//   status: "TODO" | "IN_PROGRESS" | "IN_REVIEW" | "DONE";
//   priority: "LOW" | "MEDIUM" | "HIGH" | "URGENT";
//   assigneeId: string | null;
//   dueDate: Date | null;
// };
type CreatedTask = Pick<
  typeof task.$inferSelect,
  | "id"
  | "projectId"
  | "title"
  | "description"
  | "status"
  | "priority"
  | "assigneeId"
  | "dueDate"
>;
export type CreateTaskResult =
  | {
      success: true;
      task: CreatedTask;
    }
  | {
      success: false;
      message: string;
      fieldErrors?: {
        title?: string[];
        description?: string[];
        status?: string[];
        priority?: string[];
        assigneeId?: string[];
        dueDate?: string[];
      };
    };

export async function createTaskAction(
  formData: FormData,
  projectId: string,
): Promise<CreateTaskResult> {
  // 1. Authenticate the current user.
  const session = await getSession();

  if (!session) {
    return {
      success: false,
      message: "You must be signed in to create a task.",
    };
  }

  // 2. Validate the project ID.
  if (!UUID_PATTERN.test(projectId)) {
    return {
      success: false,
      message: "Invalid project.",
    };
  }

  // 3. Validate the submitted task data.
  const validationResult = createTaskSchema.safeParse({
    title: formData.get("title"),
    description: formData.get("description") ?? undefined,
    status: formData.get("status") ?? undefined,
    priority: formData.get("priority") ?? undefined,
    assigneeId: formData.get("assigneeId") ?? undefined,
    dueDate: formData.get("dueDate") ?? undefined,
  });

  if (!validationResult.success) {
    const issues = validationResult.error.issues;

    return {
      success: false,
      message: "Please correct the task details.",
      fieldErrors: {
        title: issues
          .filter((issue) => issue.path[0] === "title")
          .map((issue) => issue.message),

        description: issues
          .filter((issue) => issue.path[0] === "description")
          .map((issue) => issue.message),

        status: issues
          .filter((issue) => issue.path[0] === "status")
          .map((issue) => issue.message),

        priority: issues
          .filter((issue) => issue.path[0] === "priority")
          .map((issue) => issue.message),

        assigneeId: issues
          .filter((issue) => issue.path[0] === "assigneeId")
          .map((issue) => issue.message),

        dueDate: issues
          .filter((issue) => issue.path[0] === "dueDate")
          .map((issue) => issue.message),
      },
    };
  }

  const { title, description, status, priority, assigneeId, dueDate } =
    validationResult.data;

  try {
    // 4. Verify the actor's project access.
    const currentProject = await getUserProject({
      projectId,
      userId: session.user.id,
    });

    if (!currentProject) {
      return {
        success: false,
        message: "Project not found.",
      };
    }

    // 5. Create the task and prepare its assignee atomically.
    const transactionResult = await db.transaction(async (tx) => {
      if (assigneeId) {
        // Verify that the requested assignee belongs to this workspace.
        const [assigneeWorkspaceMembership] = await tx
          .select({
            role: workspaceMember.role,
          })
          .from(workspaceMember)
          .where(
            and(
              eq(workspaceMember.workspaceId, currentProject.workspaceId),
              eq(workspaceMember.userId, assigneeId),
            ),
          )
          .limit(1);

        if (!assigneeWorkspaceMembership) {
          return {
            success: false as const,
            message: "The selected assignee is not a workspace member.",
          };
        }

        if (assigneeWorkspaceMembership.role === "MEMBER") {
          // Regular workspace members must already belong to the project.
          const [assigneeProjectMembership] = await tx
            .select({
              id: projectMember.id,
            })
            .from(projectMember)
            .where(
              and(
                eq(projectMember.projectId, projectId),
                eq(projectMember.userId, assigneeId),
              ),
            )
            .limit(1);

          if (!assigneeProjectMembership) {
            return {
              success: false as const,
              message: "The selected assignee is not a member of this project.",
            };
          }
        } else {
          // Workspace OWNER and ADMIN have automatic project access.
          // Create an explicit MEMBER record only when one does not exist.
          // onConflictDoNothing also protects against duplicate concurrent inserts.
          await tx
            .insert(projectMember)
            .values({
              projectId,
              workspaceId: currentProject.workspaceId,
              userId: assigneeId,
              role: "MEMBER",
            })
            .onConflictDoNothing({
              target: [projectMember.projectId, projectMember.userId],
            });
        }
      }

      // Insert the task after the assignee relationship is valid.
      const [createdTask] = await tx
        .insert(task)
        .values({
          projectId,
          title,
          description: description ?? null,
          status,
          priority,
          assigneeId: assigneeId ?? null,
          createdById: session.user.id,
          dueDate: dueDate ?? null,
        })
        .returning({
          id: task.id,
          projectId: task.projectId,
          title: task.title,
          description: task.description,
          status: task.status,
          priority: task.priority,
          assigneeId: task.assigneeId,
          dueDate: task.dueDate,
        });

      if (!createdTask) {
        throw new Error("Task insertion returned no record.");
      }

      return {
        success: true as const,
        task: createdTask,
      };
    });

    if (!transactionResult.success) {
      return transactionResult;
    }

    return transactionResult;
  } catch {
    return {
      success: false,
      message: "We couldn't create the task. Please try again.",
    };
  }
}
