import { asc, eq } from "drizzle-orm";

import { db } from "@/lib/db";
import { user, workspaceMember } from "@/lib/db/schema";

import { getUserWorkspace } from "./get-user-workspace";

type GetWorkspaceMembersParams = {
  workspaceId: string;
  userId: string;
};

export async function getWorkspaceMembers({
  workspaceId,
  userId,
}: GetWorkspaceMembersParams) {
  // Verify that the current user belongs to this workspace.
  const currentWorkspace = await getUserWorkspace({
    workspaceId,
    userId,
  });

  if (!currentWorkspace) {
    return null;
  }

  // Retrieve all workspace memberships and their associated user details.
  return db
    .select({
      id: workspaceMember.id,
      userId: workspaceMember.userId,
      name: user.name,
      email: user.email,
      image: user.image,
      role: workspaceMember.role,
      joinedAt: workspaceMember.joinedAt,
    })
    .from(workspaceMember)
    .innerJoin(user, eq(workspaceMember.userId, user.id))
    .where(eq(workspaceMember.workspaceId, workspaceId))
    .orderBy(asc(workspaceMember.joinedAt));
}
