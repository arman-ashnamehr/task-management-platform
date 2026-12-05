import { randomUUID } from "node:crypto";

import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import { and, eq, inArray } from "drizzle-orm";

import { createTaskAction } from "./create-task";
import { db } from "@/lib/db";
import {
  project,
  projectMember,
  task,
  user,
  workspace,
  workspaceMember,
} from "@/lib/db/schema";

// Mock authentication only. Database operations remain real.
const { mockGetSession } = vi.hoisted(() => ({
  mockGetSession: vi.fn(),
}));

vi.mock("@/lib/auth/session", () => ({
  getSession: mockGetSession,
}));

const userIds = {
  owner: `task-create-owner-${randomUUID()}`,
  admin: `task-create-admin-${randomUUID()}`,
  rollbackAdmin: `task-create-rollback-admin-${randomUUID()}`,
  manager: `task-create-manager-${randomUUID()}`,
  member: `task-create-member-${randomUUID()}`,
  workspaceOnly: `task-create-workspace-only-${randomUUID()}`,
  outsider: `task-create-outsider-${randomUUID()}`,
  preserveAdmin: `task-create-preserve-admin-${randomUUID()}`,
};

let workspaceId: string;
let projectId: string;

function authenticateAs(userId: string) {
  mockGetSession.mockResolvedValue({
    user: {
      id: userId,
    },
  });
}

function createFormData(title: string, assigneeId?: string): FormData {
  const formData = new FormData();

  formData.set("title", title);

  if (assigneeId) {
    formData.set("assigneeId", assigneeId);
  }

  return formData;
}

async function findTaskByTitle(title: string) {
  const [result] = await db
    .select()
    .from(task)
    .where(eq(task.title, title))
    .limit(1);

  return result ?? null;
}

async function findProjectMembership(userId: string) {
  const [result] = await db
    .select({
      id: projectMember.id,
      role: projectMember.role,
    })
    .from(projectMember)
    .where(
      and(
        eq(projectMember.projectId, projectId),
        eq(projectMember.userId, userId),
      ),
    )
    .limit(1);

  return result ?? null;
}

describe("createTaskAction integration tests", () => {
  beforeAll(async () => {
    // 1. Create the users required for the authorization scenarios.
    await db.insert(user).values([
      {
        id: userIds.owner,
        name: "Task Creation Owner",
        email: `${userIds.owner}@example.com`,
      },
      {
        id: userIds.preserveAdmin,
        name: "Task Creation Preserve Admin",
        email: `${userIds.preserveAdmin}@example.com`,
      },
      {
        id: userIds.admin,
        name: "Task Creation Admin",
        email: `${userIds.admin}@example.com`,
      },
      {
        id: userIds.rollbackAdmin,
        name: "Task Creation Rollback Admin",
        email: `${userIds.rollbackAdmin}@example.com`,
      },
      {
        id: userIds.manager,
        name: "Task Creation Manager",
        email: `${userIds.manager}@example.com`,
      },
      {
        id: userIds.member,
        name: "Task Creation Member",
        email: `${userIds.member}@example.com`,
      },
      {
        id: userIds.workspaceOnly,
        name: "Task Creation Workspace Only",
        email: `${userIds.workspaceOnly}@example.com`,
      },
      {
        id: userIds.outsider,
        name: "Task Creation Outsider",
        email: `${userIds.outsider}@example.com`,
      },
    ]);

    // 2. Create the workspace.
    const [createdWorkspace] = await db
      .insert(workspace)
      .values({
        name: "Task Creation Integration Workspace",
        slug: `task-create-${randomUUID()}`,
      })
      .returning({
        id: workspace.id,
      });

    if (!createdWorkspace) {
      throw new Error("Failed to create the integration-test workspace.");
    }

    workspaceId = createdWorkspace.id;

    // 3. Add workspace memberships.
    // The outsider deliberately has no workspace membership.
    await db.insert(workspaceMember).values([
      {
        workspaceId,
        userId: userIds.owner,
        role: "OWNER",
      },
      {
        workspaceId,
        userId: userIds.preserveAdmin,
        role: "ADMIN",
      },
      {
        workspaceId,
        userId: userIds.admin,
        role: "ADMIN",
      },
      {
        workspaceId,
        userId: userIds.rollbackAdmin,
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

    // 4. Create the project used by these tests.
    const [createdProject] = await db
      .insert(project)
      .values({
        workspaceId,
        name: "Task Creation Integration Project",
      })
      .returning({
        id: project.id,
      });

    if (!createdProject) {
      throw new Error("Failed to create the integration-test project.");
    }

    projectId = createdProject.id;

    // 5. Add explicit project memberships for the manager and member.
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

  beforeEach(() => {
    mockGetSession.mockReset();
    authenticateAs(userIds.owner);
  });

  afterAll(async () => {
    // Deleting the workspace cascades to its projects,
    // memberships, and tasks.
    if (workspaceId) {
      await db.delete(workspace).where(eq(workspace.id, workspaceId));
    }

    // Delete only the users created by this test.
    await db.delete(user).where(inArray(user.id, Object.values(userIds)));
  });

  describe("task creation", () => {
    it("creates a task without an assignee", async () => {
      const title = "Integration test: unassigned task";

      const result = await createTaskAction(createFormData(title), projectId);

      expect(result.success).toBe(true);

      if (!result.success) return;

      expect(result.task).toMatchObject({
        projectId,
        title,
        assigneeId: null,
        status: "TODO",
        priority: "MEDIUM",
      });

      const storedTask = await findTaskByTitle(title);

      expect(storedTask).toMatchObject({
        projectId,
        title,
        createdById: userIds.owner,
        assigneeId: null,
      });
    });

    it("assigns a task to an existing project member", async () => {
      const title = "Integration test: assigned task";

      const result = await createTaskAction(
        createFormData(title, userIds.member),
        projectId,
      );

      expect(result.success).toBe(true);

      if (!result.success) return;

      expect(result.task.assigneeId).toBe(userIds.member);

      const storedTask = await findTaskByTitle(title);

      expect(storedTask).toMatchObject({
        projectId,
        title,
        assigneeId: userIds.member,
        createdById: userIds.owner,
      });
    });
  });

  describe("assignee authorization", () => {
    it("rejects an assignee who is not a workspace member", async () => {
      const title = "Integration test: outsider assignee";

      const result = await createTaskAction(
        createFormData(title, userIds.outsider),
        projectId,
      );

      expect(result).toEqual({
        success: false,
        message: "The selected assignee is not a workspace member.",
      });

      expect(await findTaskByTitle(title)).toBeNull();
    });

    it("rejects a workspace member without project membership", async () => {
      const title = "Integration test: workspace-only assignee";

      const result = await createTaskAction(
        createFormData(title, userIds.workspaceOnly),
        projectId,
      );

      expect(result).toEqual({
        success: false,
        message: "The selected assignee is not a member of this project.",
      });

      expect(await findTaskByTitle(title)).toBeNull();
    });

    it.each([
      ["OWNER", userIds.owner],
      ["ADMIN", userIds.admin],
    ] as const)(
      "allows a workspace %s to be assigned without prior project membership",
      async (_role, assigneeId) => {
        const title = `Integration test: automatic membership ${_role}`;

        // Confirm the user does not already have explicit project membership.
        expect(await findProjectMembership(assigneeId)).toBeNull();

        const result = await createTaskAction(
          createFormData(title, assigneeId),
          projectId,
        );

        expect(result.success).toBe(true);

        if (!result.success) return;

        expect(result.task.assigneeId).toBe(assigneeId);

        // Verify the membership was actually persisted.
        expect(await findProjectMembership(assigneeId)).toMatchObject({
          role: "MEMBER",
        });

        // Verify the task was actually persisted.
        expect(await findTaskByTitle(title)).toMatchObject({
          projectId,
          assigneeId,
          createdById: userIds.owner,
        });
      },
    );

    it("preserves an existing project membership role", async () => {
      await db.insert(projectMember).values({
        projectId,
        workspaceId,
        userId: userIds.preserveAdmin,
        role: "MANAGER",
      });

      const title = "Integration test: preserve membership role";

      const result = await createTaskAction(
        createFormData(title, userIds.preserveAdmin),
        projectId,
      );

      expect(result.success).toBe(true);

      expect(await findProjectMembership(userIds.preserveAdmin)).toMatchObject({
        role: "MANAGER",
      });

      expect(await findTaskByTitle(title)).toMatchObject({
        projectId,
        assigneeId: userIds.preserveAdmin,
        createdById: userIds.owner,
      });
    });
  });

  describe("actor authorization", () => {
    it("rejects a workspace member without project access", async () => {
      authenticateAs(userIds.workspaceOnly);

      const title = "Integration test: unauthorized actor";

      const result = await createTaskAction(createFormData(title), projectId);

      expect(result).toEqual({
        success: false,
        message: "Project not found.",
      });

      expect(await findTaskByTitle(title)).toBeNull();
    });

    it("rejects a user outside the workspace", async () => {
      authenticateAs(userIds.outsider);

      const title = "Integration test: outsider actor";

      const result = await createTaskAction(createFormData(title), projectId);

      expect(result).toEqual({
        success: false,
        message: "Project not found.",
      });

      expect(await findTaskByTitle(title)).toBeNull();
    });
  });

  describe("transaction behavior", () => {
    it("rolls back project membership when task insertion fails", async () => {
      const assigneeId = userIds.rollbackAdmin;

      // This user has workspace ADMIN access but no project membership.
      expect(await findProjectMembership(assigneeId)).toBeNull();

      // PostgreSQL text values cannot contain a NUL character.
      // Zod accepts this title, but PostgreSQL rejects the task INSERT.
      // The preceding project-member INSERT must therefore roll back.
      const invalidDatabaseTitle = "Task\u0000Failure";

      const result = await createTaskAction(
        createFormData(invalidDatabaseTitle, assigneeId),
        projectId,
      );

      expect(result).toEqual({
        success: false,
        message: "We couldn't create the task. Please try again.",
      });

      // The project membership must not survive the failed transaction.
      expect(await findProjectMembership(assigneeId)).toBeNull();
    });
  });
});
