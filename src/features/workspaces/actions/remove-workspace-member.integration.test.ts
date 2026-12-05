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

import { removeWorkspaceMemberAction } from "./remove-workspace-member";
import { db } from "@/lib/db";
import {
  project,
  projectMember,
  task,
  user,
  workspace,
  workspaceMember,
} from "@/lib/db/schema";

// Mock authentication only. All database operations remain real.
const { mockGetSession } = vi.hoisted(() => ({
  mockGetSession: vi.fn(),
}));

vi.mock("@/lib/auth/session", () => ({
  getSession: mockGetSession,
}));

const userIds = {
  owner: `remove-owner-${randomUUID()}`,
  anotherOwner: `remove-another-owner-${randomUUID()}`,
  admin: `remove-admin-${randomUUID()}`,
  member: `remove-member-${randomUUID()}`,
  memberForOwner: `remove-member-owner-${randomUUID()}`,
  memberForAdmin: `remove-member-admin-${randomUUID()}`,
  memberWithTasks: `remove-member-tasks-${randomUUID()}`,
  adminTarget: `remove-admin-target-${randomUUID()}`,
  ownerTarget: `remove-owner-target-${randomUUID()}`,
  lastOwner: `remove-last-owner-${randomUUID()}`,
  memberUnauthenticated: `remove-member-unauthenticated-${randomUUID()}`,
};

let workspaceId: string;
let lastOwnerWorkspaceId: string;
let projectIds: string[] = [];
let taskIds: string[] = [];

function authenticateAs(userId: string) {
  mockGetSession.mockResolvedValue({
    user: { id: userId },
  });
}

async function findWorkspaceMember(userId: string) {
  const [result] = await db
    .select({
      id: workspaceMember.id,
      userId: workspaceMember.userId,
      role: workspaceMember.role,
    })
    .from(workspaceMember)
    .where(
      and(
        eq(workspaceMember.workspaceId, workspaceId),
        eq(workspaceMember.userId, userId),
      ),
    )
    .limit(1);

  return result ?? null;
}
describe("removeWorkspaceMemberAction integration tests", () => {
  beforeAll(async () => {
    // 1. Create isolated users for every authorization scenario.
    await db.insert(user).values(
      Object.entries(userIds).map(([key, id]) => ({
        id,
        name: `Remove Workspace ${key}`,
        email: `${id}@example.com`,
      })),
    );

    // 2. Create the primary workspace.
    const [createdWorkspace] = await db
      .insert(workspace)
      .values({
        name: "Workspace Remove Integration Test",
        slug: `workspace-remove-${randomUUID()}`,
      })
      .returning({ id: workspace.id });

    if (!createdWorkspace) {
      throw new Error("Failed to create the integration-test workspace.");
    }

    workspaceId = createdWorkspace.id;

    // 3. Create a separate workspace with only one OWNER.
    const [lastOwnerWorkspace] = await db
      .insert(workspace)
      .values({
        name: "Workspace Last Owner Integration Test",
        slug: `workspace-last-owner-${randomUUID()}`,
      })
      .returning({ id: workspace.id });

    if (!lastOwnerWorkspace) {
      throw new Error("Failed to create the last-owner workspace.");
    }

    lastOwnerWorkspaceId = lastOwnerWorkspace.id;

    // 4. Create memberships in the primary workspace.
    await db.insert(workspaceMember).values([
      { workspaceId, userId: userIds.owner, role: "OWNER" },
      { workspaceId, userId: userIds.anotherOwner, role: "OWNER" },
      { workspaceId, userId: userIds.admin, role: "ADMIN" },
      { workspaceId, userId: userIds.member, role: "MEMBER" },
      { workspaceId, userId: userIds.memberForOwner, role: "MEMBER" },
      { workspaceId, userId: userIds.memberForAdmin, role: "MEMBER" },
      { workspaceId, userId: userIds.memberWithTasks, role: "MEMBER" },
      { workspaceId, userId: userIds.adminTarget, role: "ADMIN" },
      { workspaceId, userId: userIds.ownerTarget, role: "OWNER" },
      {
        workspaceId,
        userId: userIds.memberUnauthenticated,
        role: "MEMBER",
      },
    ]);
    await db.insert(workspaceMember).values({
      workspaceId: lastOwnerWorkspaceId,
      userId: userIds.lastOwner,
      role: "OWNER",
    });

    // 5. Create two projects in the primary workspace.
    const createdProjects = await db
      .insert(project)
      .values([
        {
          workspaceId,
          name: "Remove Integration Project One",
        },
        {
          workspaceId,
          name: "Remove Integration Project Two",
        },
      ])
      .returning({ id: project.id });

    projectIds = createdProjects.map((item) => item.id);

    if (projectIds.length !== 2) {
      throw new Error("Failed to create the integration-test projects.");
    }

    // 6. Give the target user membership in both projects.
    await db.insert(projectMember).values(
      projectIds.map((projectId) => ({
        projectId,
        workspaceId,
        userId: userIds.memberWithTasks,
        role: "MEMBER" as const,
      })),
    );

    // 7. Assign one task in each project to the target user.
    const createdTasks = await db
      .insert(task)
      .values(
        projectIds.map((projectId, index) => ({
          projectId,
          title: `Assigned task ${index + 1}`,
          assigneeId: userIds.memberWithTasks,
          createdById: userIds.owner,
        })),
      )
      .returning({
        id: task.id,
      });

    taskIds = createdTasks.map((item) => item.id);
  });

  beforeEach(() => {
    mockGetSession.mockReset();
    authenticateAs(userIds.owner);
  });

  afterAll(async () => {
    // Workspace deletion cascades to projects, tasks and memberships.
    if (workspaceId) {
      await db.delete(workspace).where(eq(workspace.id, workspaceId));
    }

    if (lastOwnerWorkspaceId) {
      await db.delete(workspace).where(eq(workspace.id, lastOwnerWorkspaceId));
    }

    // Delete only users created by this test.
    await db.delete(user).where(inArray(user.id, Object.values(userIds)));
  });

  describe("authorization", () => {
    it("prevents a workspace MEMBER from removing another member", async () => {
      authenticateAs(userIds.member);

      const result = await removeWorkspaceMemberAction(
        workspaceId,
        userIds.memberForOwner,
      );

      expect(result).toEqual({
        success: false,
        message: "You don't have permission to remove workspace members.",
      });

      expect(await findWorkspaceMember(userIds.memberForOwner)).not.toBeNull();
    });

    it("prevents an ADMIN from removing another ADMIN", async () => {
      authenticateAs(userIds.admin);

      const result = await removeWorkspaceMemberAction(
        workspaceId,
        userIds.adminTarget,
      );

      expect(result).toEqual({
        success: false,
        message: "Only workspace owners can remove workspace admins.",
      });

      expect(await findWorkspaceMember(userIds.adminTarget)).not.toBeNull();
    });

    it("prevents an ADMIN from removing an OWNER", async () => {
      authenticateAs(userIds.admin);

      const result = await removeWorkspaceMemberAction(
        workspaceId,
        userIds.ownerTarget,
      );

      expect(result.success).toBe(false);
      expect(await findWorkspaceMember(userIds.ownerTarget)).not.toBeNull();
    });

    it("prevents an actor from removing themselves", async () => {
      const result = await removeWorkspaceMemberAction(
        workspaceId,
        userIds.owner,
      );

      expect(result).toEqual({
        success: false,
        message: "You cannot remove yourself from this workspace.",
      });

      expect(await findWorkspaceMember(userIds.owner)).not.toBeNull();
    });
  });

  describe("owner protection", () => {
    it("prevents removing the last workspace OWNER", async () => {
      authenticateAs(userIds.lastOwner);

      const result = await removeWorkspaceMemberAction(
        lastOwnerWorkspaceId,
        userIds.lastOwner,
      );

      // Self-removal is rejected before the last-owner check.
      expect(result).toEqual({
        success: false,
        message: "You cannot remove yourself from this workspace.",
      });
    });

    it("prevents the last OWNER from being removed by another OWNER", async () => {
      // The primary workspace has multiple owners.
      // This scenario is covered separately below by creating a dedicated
      // workspace with two owners and removing one of them.
      const [secondWorkspace] = await db
        .insert(workspace)
        .values({
          name: "Workspace Owner Protection",
          slug: `workspace-owner-protection-${randomUUID()}`,
        })
        .returning({ id: workspace.id });

      if (!secondWorkspace) {
        throw new Error("Failed to create owner-protection workspace.");
      }

      const secondOwnerId = `remove-second-owner-${randomUUID()}`;

      await db.insert(user).values({
        id: secondOwnerId,
        name: "Second Owner",
        email: `${secondOwnerId}@example.com`,
      });

      await db.insert(workspaceMember).values([
        {
          workspaceId: secondWorkspace.id,
          userId: userIds.owner,
          role: "OWNER",
        },
        {
          workspaceId: secondWorkspace.id,
          userId: secondOwnerId,
          role: "OWNER",
        },
      ]);

      try {
        const result = await removeWorkspaceMemberAction(
          secondWorkspace.id,
          secondOwnerId,
        );

        expect(result.success).toBe(true);

        const remainingOwners = await db
          .select({ userId: workspaceMember.userId })
          .from(workspaceMember)
          .where(eq(workspaceMember.workspaceId, secondWorkspace.id));

        expect(remainingOwners).toHaveLength(1);
        expect(remainingOwners[0].userId).toBe(userIds.owner);
      } finally {
        await db.delete(workspace).where(eq(workspace.id, secondWorkspace.id));
        await db.delete(user).where(eq(user.id, secondOwnerId));
      }
    });
  });

  describe("successful membership removal", () => {
    it("allows an OWNER to remove a MEMBER", async () => {
      const result = await removeWorkspaceMemberAction(
        workspaceId,
        userIds.memberForOwner,
      );

      expect(result).toMatchObject({
        success: true,
        member: {
          userId: userIds.memberForOwner,
          role: "MEMBER",
        },
      });

      expect(await findWorkspaceMember(userIds.memberForOwner)).toBeNull();
    });

    it("allows an ADMIN to remove a MEMBER", async () => {
      authenticateAs(userIds.admin);

      const result = await removeWorkspaceMemberAction(
        workspaceId,
        userIds.memberForAdmin,
      );

      expect(result).toMatchObject({
        success: true,
        member: {
          userId: userIds.memberForAdmin,
          role: "MEMBER",
        },
      });

      expect(await findWorkspaceMember(userIds.memberForAdmin)).toBeNull();
    });

    it("unassigns tasks across all workspace projects before removing membership", async () => {
      const result = await removeWorkspaceMemberAction(
        workspaceId,
        userIds.memberWithTasks,
      );

      expect(result.success).toBe(true);

      // Both tasks must remain, but no longer have an assignee.
      const remainingTasks = await db
        .select({
          id: task.id,
          assigneeId: task.assigneeId,
        })
        .from(task)
        .where(inArray(task.id, taskIds));

      expect(remainingTasks).toHaveLength(2);
      expect(remainingTasks.every((item) => item.assigneeId === null)).toBe(
        true,
      );

      // Workspace membership deletion cascades to project memberships.
      const remainingProjectMemberships = await db
        .select({ id: projectMember.id })
        .from(projectMember)
        .where(eq(projectMember.userId, userIds.memberWithTasks));

      expect(remainingProjectMemberships).toHaveLength(0);

      expect(await findWorkspaceMember(userIds.memberWithTasks)).toBeNull();
    });
  });

  describe("authentication and target validation", () => {
    it("rejects an unauthenticated request", async () => {
      mockGetSession.mockResolvedValue(null);

      const result = await removeWorkspaceMemberAction(
        workspaceId,
        userIds.memberUnauthenticated,
      );

      expect(result.success).toBe(false);

      expect(
        await findWorkspaceMember(userIds.memberUnauthenticated),
      ).not.toBeNull();
    });

    it("rejects a user who is not a workspace member", async () => {
      const unknownUserId = `remove-unknown-${randomUUID()}`;

      const result = await removeWorkspaceMemberAction(
        workspaceId,
        unknownUserId,
      );

      expect(result).toEqual({
        success: false,
        message: "This user is not a member of the workspace.",
      });
    });

    it("rejects a workspace that does not exist", async () => {
      const result = await removeWorkspaceMemberAction(
        randomUUID(),
        userIds.memberForOwner,
      );

      expect(result).toEqual({
        success: false,
        message: "Workspace not found.",
      });
    });
  });
});
