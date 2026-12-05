/**The new tests should verify six important behaviors:
1. OWNER and ADMIN are included, even without explicit project membership.
2. MANAGER and MEMBER are included with their project roles.
3. Workspace-only members are excluded.
4. Outsiders are excluded.
5. Users without project access receive an empty array.
6. A nonexistent project returns an empty array. */

import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { eq, inArray } from "drizzle-orm";

import { getProjectTaskAssignees } from "./get-project-task-assignees";
import { db } from "@/lib/db";
import {
  project,
  projectMember,
  user,
  workspace,
  workspaceMember,
} from "@/lib/db/schema";

const userIds = {
  owner: `assignee-owner-${randomUUID()}`,
  admin: `assignee-admin-${randomUUID()}`,
  manager: `assignee-manager-${randomUUID()}`,
  member: `assignee-member-${randomUUID()}`,
  workspaceOnly: `assignee-workspace-only-${randomUUID()}`,
  outsider: `assignee-outsider-${randomUUID()}`,
};

let workspaceId: string;
let projectId: string;

describe("getProjectTaskAssignees integration tests", () => {
  beforeAll(async () => {
    await db.insert(user).values([
      {
        id: userIds.owner,
        name: "Assignee Owner",
        email: `${userIds.owner}@example.com`,
      },
      {
        id: userIds.admin,
        name: "Assignee Admin",
        email: `${userIds.admin}@example.com`,
      },
      {
        id: userIds.manager,
        name: "Assignee Manager",
        email: `${userIds.manager}@example.com`,
      },
      {
        id: userIds.member,
        name: "Assignee Member",
        email: `${userIds.member}@example.com`,
      },
      {
        id: userIds.workspaceOnly,
        name: "Workspace Only User",
        email: `${userIds.workspaceOnly}@example.com`,
      },
      {
        id: userIds.outsider,
        name: "Assignee Outsider",
        email: `${userIds.outsider}@example.com`,
      },
    ]);

    const [createdWorkspace] = await db
      .insert(workspace)
      .values({
        name: "Task Assignee Integration Workspace",
        slug: `task-assignees-${randomUUID()}`,
      })
      .returning({ id: workspace.id });

    if (!createdWorkspace) {
      throw new Error("Failed to create integration-test workspace.");
    }

    workspaceId = createdWorkspace.id;

    await db.insert(workspaceMember).values([
      { workspaceId, userId: userIds.owner, role: "OWNER" },
      { workspaceId, userId: userIds.admin, role: "ADMIN" },
      { workspaceId, userId: userIds.manager, role: "MEMBER" },
      { workspaceId, userId: userIds.member, role: "MEMBER" },
      { workspaceId, userId: userIds.workspaceOnly, role: "MEMBER" },
    ]);

    const [createdProject] = await db
      .insert(project)
      .values({
        workspaceId,
        name: "Task Assignee Integration Project",
      })
      .returning({ id: project.id });

    if (!createdProject) {
      throw new Error("Failed to create integration-test project.");
    }

    projectId = createdProject.id;

    await db.insert(projectMember).values([
      {
        projectId,
        workspaceId,
        userId: userIds.manager,
        role: "MANAGER",
      },
      {
        projectId,
        workspaceId,
        userId: userIds.member,
        role: "MEMBER",
      },
    ]);
  });

  afterAll(async () => {
    if (workspaceId) {
      await db.delete(workspace).where(eq(workspace.id, workspaceId));
    }

    await db.delete(user).where(inArray(user.id, Object.values(userIds)));
  });

  it("includes workspace OWNER and ADMIN without explicit project membership", async () => {
    const result = await getProjectTaskAssignees({
      projectId,
      userId: userIds.owner,
    });

    expect(result.map((assignee) => assignee.userId)).toContain(userIds.owner);
    expect(result.map((assignee) => assignee.userId)).toContain(userIds.admin);

    const owner = result.find((assignee) => assignee.userId === userIds.owner);

    const admin = result.find((assignee) => assignee.userId === userIds.admin);

    expect(owner).toMatchObject({
      workspaceRole: "OWNER",
      projectRole: null,
    });

    expect(admin).toMatchObject({
      workspaceRole: "ADMIN",
      projectRole: null,
    });
  });

  it("includes project MANAGER and MEMBER with their project roles", async () => {
    const result = await getProjectTaskAssignees({
      projectId,
      userId: userIds.owner,
    });

    expect(result).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          userId: userIds.manager,
          workspaceRole: "MEMBER",
          projectRole: "MANAGER",
        }),
        expect.objectContaining({
          userId: userIds.member,
          workspaceRole: "MEMBER",
          projectRole: "MEMBER",
        }),
      ]),
    );
  });

  it("excludes workspace members without project membership", async () => {
    const result = await getProjectTaskAssignees({
      projectId,
      userId: userIds.owner,
    });

    expect(result.map((assignee) => assignee.userId)).not.toContain(
      userIds.workspaceOnly,
    );
  });

  it("does not include users outside the workspace", async () => {
    const result = await getProjectTaskAssignees({
      projectId,
      userId: userIds.owner,
    });

    expect(result.map((assignee) => assignee.userId)).not.toContain(
      userIds.outsider,
    );
  });

  it("returns an empty array when the requesting user cannot access the project", async () => {
    const result = await getProjectTaskAssignees({
      projectId,
      userId: userIds.workspaceOnly,
    });

    expect(result).toEqual([]);
  });

  it("returns an empty array when the project does not exist", async () => {
    const result = await getProjectTaskAssignees({
      projectId: randomUUID(),
      userId: userIds.owner,
    });

    expect(result).toEqual([]);
  });
});
