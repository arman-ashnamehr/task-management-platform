import { and, desc, eq, isNotNull, or } from "drizzle-orm";

import { db } from "@/lib/db";
import { project, projectMember, workspaceMember } from "@/lib/db/schema";

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type GetWorkspaceProjectsParams = {
  workspaceId: string;
  userId: string;
};

export async function getWorkspaceProjects({
  workspaceId,
  userId,
}: GetWorkspaceProjectsParams) {
  if (!UUID_PATTERN.test(workspaceId)) {
    return [];
  }

  return db
    .select({
      id: project.id,
      workspaceId: project.workspaceId,
      name: project.name,
      description: project.description,
      createdAt: project.createdAt,
      updatedAt: project.updatedAt,
    })
    .from(project)
    .innerJoin(
      workspaceMember,
      and(
        eq(workspaceMember.workspaceId, project.workspaceId),
        eq(workspaceMember.userId, userId),
      ),
    )
    .leftJoin(
      projectMember,
      and(
        eq(projectMember.projectId, project.id),
        eq(projectMember.userId, userId),
      ),
    )
    .where(
      and(
        eq(project.workspaceId, workspaceId),
        or(
          eq(workspaceMember.role, "OWNER"),
          eq(workspaceMember.role, "ADMIN"),
          isNotNull(projectMember.id),
        ),
      ),
    )
    .orderBy(desc(project.createdAt));
}
