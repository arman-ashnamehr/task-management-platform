import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { eq, inArray } from "drizzle-orm";

import { getProjectTasks } from "./get-project-tasks";
import { db } from "@/lib/db";
import {
  project,
  projectMember,
  task,
  user,
  workspace,
  workspaceMember,
} from "@/lib/db/schema";

const userIds = {
  owner: `integration-owner-${randomUUID()}`,
  admin: `integration-admin-${randomUUID()}`,
  manager: `integration-manager-${randomUUID()}`,
  member: `integration-member-${randomUUID()}`,
  workspaceOnly: `integration-workspace-only-${randomUUID()}`,
  outsider: `integration-outsider-${randomUUID()}`,
};

let workspaceId: string;
let projectId: string;
let otherProjectId: string;
let emptyProjectId: string;

let assignedTaskId: string;
let unassignedTaskId: string;
let otherProjectTaskId: string;

describe("getProjectTasks integration tests", () => {
  beforeAll(async () => {
    // 1. Create the users needed by the access-control scenarios.
    await db.insert(user).values([
      {
        id: userIds.owner,
        name: "Integration Owner",
        email: `${userIds.owner}@example.com`,
      },
      {
        id: userIds.admin,
        name: "Integration Admin",
        email: `${userIds.admin}@example.com`,
      },
      {
        id: userIds.manager,
        name: "Integration Manager",
        email: `${userIds.manager}@example.com`,
      },
      {
        id: userIds.member,
        name: "Integration Member",
        email: `${userIds.member}@example.com`,
        image: "https://example.com/integration-member.png",
      },
      {
        id: userIds.workspaceOnly,
        name: "Workspace Only Member",
        email: `${userIds.workspaceOnly}@example.com`,
      },
      {
        id: userIds.outsider,
        name: "Integration Outsider",
        email: `${userIds.outsider}@example.com`,
      },
    ]);

    // 2. Create a workspace.
    const [createdWorkspace] = await db
      .insert(workspace)
      .values({
        name: "Task Query Integration Workspace",
        slug: `task-query-${randomUUID()}`,
      })
      .returning({ id: workspace.id });

    if (!createdWorkspace) {
      throw new Error("Failed to create integration-test workspace.");
    }

    workspaceId = createdWorkspace.id;

    // 3. Add the users who belong to this workspace.
    // The outsider deliberately receives no workspace membership.
    await db.insert(workspaceMember).values([
      {
        workspaceId,
        userId: userIds.owner,
        role: "OWNER",
      },
      {
        workspaceId,
        userId: userIds.admin,
        role: "ADMIN",
      },
      {
        workspaceId,
        userId: userIds.manager,
        role: "MEMBER",
      },
      {
        workspaceId,
        userId: userIds.member,
        role: "MEMBER",
      },
      {
        workspaceId,
        userId: userIds.workspaceOnly,
        role: "MEMBER",
      },
    ]);

    // 4. Create the project being queried.
    const [createdProject] = await db
      .insert(project)
      .values({
        workspaceId,
        name: "Task Query Integration Project",
        description: "The main project used by these integration tests.",
      })
      .returning({ id: project.id });

    if (!createdProject) {
      throw new Error("Failed to create integration-test project.");
    }

    projectId = createdProject.id;

    // 5. Create a second project to verify task isolation.
    const [createdOtherProject] = await db
      .insert(project)
      .values({
        workspaceId,
        name: "Other Integration Project",
      })
      .returning({ id: project.id });

    if (!createdOtherProject) {
      throw new Error("Failed to create the second integration-test project.");
    }

    otherProjectId = createdOtherProject.id;

    // 6. Create an empty project to verify that an authorized user
    // receives an empty array rather than null.
    const [createdEmptyProject] = await db
      .insert(project)
      .values({
        workspaceId,
        name: "Empty Integration Project",
      })
      .returning({ id: project.id });

    if (!createdEmptyProject) {
      throw new Error("Failed to create the empty integration-test project.");
    }

    emptyProjectId = createdEmptyProject.id;

    // 7. Give the manager and member explicit membership in the main project.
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

    // 8. Create one assigned task.
    const [createdAssignedTask] = await db
      .insert(task)
      .values({
        projectId,
        title: "Assigned integration task",
        description: "This task has an assignee.",
        status: "IN_PROGRESS",
        priority: "HIGH",
        assigneeId: userIds.member,
        createdById: userIds.owner,
        createdAt: new Date("2026-01-02T10:00:00.000Z"),
      })
      .returning({ id: task.id });

    if (!createdAssignedTask) {
      throw new Error("Failed to create the assigned integration task.");
    }

    assignedTaskId = createdAssignedTask.id;

    // 9. Create one unassigned task.
    const [createdUnassignedTask] = await db
      .insert(task)
      .values({
        projectId,
        title: "Unassigned integration task",
        description: "This task deliberately has no assignee.",
        status: "TODO",
        priority: "MEDIUM",
        createdById: userIds.owner,
        createdAt: new Date("2026-01-03T10:00:00.000Z"),
      })
      .returning({ id: task.id });

    if (!createdUnassignedTask) {
      throw new Error("Failed to create the unassigned integration task.");
    }

    unassignedTaskId = createdUnassignedTask.id;

    // 10. Create a task in the other project.
    const [createdOtherProjectTask] = await db
      .insert(task)
      .values({
        projectId: otherProjectId,
        title: "Task belonging to another project",
        createdById: userIds.owner,
      })
      .returning({ id: task.id });

    if (!createdOtherProjectTask) {
      throw new Error("Failed to create the other-project integration task.");
    }

    otherProjectTaskId = createdOtherProjectTask.id;
  });

  afterAll(async () => {
    // Deleting the workspace cascades to its projects, memberships, and tasks.
    if (workspaceId) {
      await db.delete(workspace).where(eq(workspace.id, workspaceId));
    }

    // Delete only the users created by this test.
    await db.delete(user).where(inArray(user.id, Object.values(userIds)));
  });

  describe("project access control", () => {
    it.each([
      ["OWNER", userIds.owner],
      ["ADMIN", userIds.admin],
      ["MANAGER", userIds.manager],
      ["MEMBER", userIds.member],
    ])("allows a project %s to retrieve its tasks", async (_role, userId) => {
      const result = await getProjectTasks({
        projectId,
        userId,
      });

      expect(result).not.toBeNull();
      expect(result).toHaveLength(2);
    });

    it("returns null for a workspace member without project membership", async () => {
      const result = await getProjectTasks({
        projectId,
        userId: userIds.workspaceOnly,
      });

      expect(result).toBeNull();
    });

    it("returns null for a user who is not a workspace member", async () => {
      const result = await getProjectTasks({
        projectId,
        userId: userIds.outsider,
      });

      expect(result).toBeNull();
    });

    it("returns null when the project does not exist", async () => {
      const result = await getProjectTasks({
        projectId: randomUUID(),
        userId: userIds.owner,
      });

      expect(result).toBeNull();
    });

    it("returns null when the project ID is not a valid UUID", async () => {
      const result = await getProjectTasks({
        projectId: "not-a-valid-uuid",
        userId: userIds.owner,
      });

      expect(result).toBeNull();
    });
  });

  describe("task retrieval", () => {
    it("returns task details and assignee information", async () => {
      const result = await getProjectTasks({
        projectId,
        userId: userIds.owner,
      });

      expect(result).not.toBeNull();

      const assignedTask = result?.find((item) => item.id === assignedTaskId);

      expect(assignedTask).toMatchObject({
        id: assignedTaskId,
        projectId,
        title: "Assigned integration task",
        description: "This task has an assignee.",
        status: "IN_PROGRESS",
        priority: "HIGH",
        assigneeId: userIds.member,
        assigneeName: "Integration Member",
        assigneeImage: "https://example.com/integration-member.png",
        createdById: userIds.owner,
      });
    });

    it("preserves tasks that do not have an assignee", async () => {
      const result = await getProjectTasks({
        projectId,
        userId: userIds.owner,
      });

      expect(result).not.toBeNull();

      const unassignedTask = result?.find(
        (item) => item.id === unassignedTaskId,
      );

      expect(unassignedTask).toMatchObject({
        id: unassignedTaskId,
        title: "Unassigned integration task",
        assigneeId: null,
        assigneeName: null,
        assigneeImage: null,
      });
    });

    it("does not return tasks belonging to another project", async () => {
      const result = await getProjectTasks({
        projectId,
        userId: userIds.owner,
      });

      expect(result).not.toBeNull();

      const returnedTaskIds = result?.map((item) => item.id);

      expect(returnedTaskIds).toContain(assignedTaskId);
      expect(returnedTaskIds).toContain(unassignedTaskId);
      expect(returnedTaskIds).not.toContain(otherProjectTaskId);
    });

    it("returns an empty array when the accessible project has no tasks", async () => {
      const result = await getProjectTasks({
        projectId: emptyProjectId,
        userId: userIds.owner,
      });

      expect(result).toEqual([]);
    });
  });
});
