import { desc, eq } from "drizzle-orm";

import { getUserProject } from "@/features/projects/queries/get-user-project";
import { db } from "@/lib/db";
import { task, user } from "@/lib/db/schema";

type GetProjectTasksParams = {
  projectId: string;
  userId: string;
};

export async function getProjectTasks({
  projectId,
  userId,
}: GetProjectTasksParams) {
  // First, verify that the user has access to this project.
  const accessibleProject = await getUserProject({
    projectId,
    userId,
  });

  // null means the project is inaccessible or does not exist.
  if (!accessibleProject) {
    return null;
  }

  // Retrieve tasks belonging exclusively to this project.
  // The LEFT JOIN preserves unassigned tasks.
  return db
    .select({
      id: task.id,
      projectId: task.projectId,
      title: task.title,
      description: task.description,
      status: task.status,
      priority: task.priority,
      assigneeId: task.assigneeId,
      assigneeName: user.name,
      assigneeImage: user.image,
      createdById: task.createdById,
      dueDate: task.dueDate,
      createdAt: task.createdAt,
      updatedAt: task.updatedAt,
    })
    .from(task)
    .leftJoin(user, eq(task.assigneeId, user.id))
    .where(eq(task.projectId, projectId))
    .orderBy(desc(task.createdAt), desc(task.id));
}
