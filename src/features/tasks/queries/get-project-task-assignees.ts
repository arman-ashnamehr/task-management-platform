import { and, eq, isNotNull, or } from "drizzle-orm";

import { getUserProject } from "@/features/projects/queries/get-user-project";
import { db } from "@/lib/db";
import { projectMember, user, workspaceMember } from "@/lib/db/schema";

type GetProjectTaskAssigneesParams = {
  projectId: string;
  userId: string;
};

export async function getProjectTaskAssignees({
  projectId,
  userId,
}: GetProjectTaskAssigneesParams) {
  // Verify that the current user can access this project.
  const currentProject = await getUserProject({
    projectId,
    userId,
  });

  if (!currentProject) {
    return [];
  }

  // Eligible assignees are:
  // 1. Workspace OWNERs and ADMINs.
  // 2. Users with explicit membership in this project.
  return db
    .select({
      userId: workspaceMember.userId,
      name: user.name,
      email: user.email,
      image: user.image,
      workspaceRole: workspaceMember.role,
      projectRole: projectMember.role,
    })
    .from(workspaceMember)
    .innerJoin(user, eq(workspaceMember.userId, user.id))
    .leftJoin(
      projectMember,
      and(
        eq(projectMember.projectId, currentProject.id),
        eq(projectMember.userId, workspaceMember.userId),
      ),
    )
    .where(
      and(
        eq(workspaceMember.workspaceId, currentProject.workspaceId),
        or(
          eq(workspaceMember.role, "OWNER"),
          eq(workspaceMember.role, "ADMIN"),
          isNotNull(projectMember.id),
        ),
      ),
    )
    .orderBy(user.name);
}
