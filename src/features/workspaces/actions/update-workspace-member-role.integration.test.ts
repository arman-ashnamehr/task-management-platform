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

import { updateWorkspaceMemberRoleAction } from "./update-workspace-member-role";
import { db } from "@/lib/db";
import { user, workspace, workspaceMember } from "@/lib/db/schema";

// Mock authentication only. All database operations remain real.
const { mockGetSession } = vi.hoisted(() => ({
  mockGetSession: vi.fn(),
}));

vi.mock("@/lib/auth/session", () => ({
  getSession: mockGetSession,
}));

const userIds = {
  owner: `workspace-role-owner-${randomUUID()}`,
  admin: `workspace-role-admin-${randomUUID()}`,
  member: `workspace-role-member-${randomUUID()}`,
  memberToPromote: `workspace-role-promote-${randomUUID()}`,
  adminToDemote: `workspace-role-demote-${randomUUID()}`,
  anotherOwner: `workspace-role-another-owner-${randomUUID()}`,
  nonMember: `workspace-role-non-member-${randomUUID()}`,
};

let workspaceId: string;

function authenticateAs(userId: string) {
  mockGetSession.mockResolvedValue({
    user: {
      id: userId,
    },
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

describe("updateWorkspaceMemberRoleAction integration tests", () => {
  beforeAll(async () => {
    // 1. Create isolated users for this integration test.
    await db.insert(user).values([
      {
        id: userIds.owner,
        name: "Workspace Role Owner",
        email: `${userIds.owner}@example.com`,
      },
      {
        id: userIds.admin,
        name: "Workspace Role Admin",
        email: `${userIds.admin}@example.com`,
      },
      {
        id: userIds.member,
        name: "Workspace Role Member",
        email: `${userIds.member}@example.com`,
      },
      {
        id: userIds.memberToPromote,
        name: "Workspace Member To Promote",
        email: `${userIds.memberToPromote}@example.com`,
      },
      {
        id: userIds.adminToDemote,
        name: "Workspace Admin To Demote",
        email: `${userIds.adminToDemote}@example.com`,
      },
      {
        id: userIds.anotherOwner,
        name: "Workspace Another Owner",
        email: `${userIds.anotherOwner}@example.com`,
      },
      {
        id: userIds.nonMember,
        name: "Workspace Non Member",
        email: `${userIds.nonMember}@example.com`,
      },
    ]);

    // 2. Create an isolated workspace.
    const [createdWorkspace] = await db
      .insert(workspace)
      .values({
        name: "Workspace Role Integration Test",
        slug: `workspace-role-${randomUUID()}`,
      })
      .returning({
        id: workspace.id,
      });

    if (!createdWorkspace) {
      throw new Error("Failed to create the integration-test workspace.");
    }

    workspaceId = createdWorkspace.id;

    // 3. Create the initial membership records.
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
        userId: userIds.member,
        role: "MEMBER",
      },
      {
        workspaceId,
        userId: userIds.memberToPromote,
        role: "MEMBER",
      },
      {
        workspaceId,
        userId: userIds.adminToDemote,
        role: "ADMIN",
      },
      {
        workspaceId,
        userId: userIds.anotherOwner,
        role: "OWNER",
      },
    ]);
  });

  beforeEach(() => {
    mockGetSession.mockReset();
    authenticateAs(userIds.owner);
  });

  afterAll(async () => {
    // Workspace deletion cascades to its membership records.
    if (workspaceId) {
      await db.delete(workspace).where(eq(workspace.id, workspaceId));
    }

    // Delete only the users created by this test.
    await db.delete(user).where(inArray(user.id, Object.values(userIds)));
  });

  describe("successful role changes", () => {
    it("allows an OWNER to promote a MEMBER to ADMIN", async () => {
      const result = await updateWorkspaceMemberRoleAction(
        workspaceId,
        userIds.memberToPromote,
        "ADMIN",
      );

      expect(result).toMatchObject({
        success: true,
        member: {
          userId: userIds.memberToPromote,
          role: "ADMIN",
        },
      });

      // Verify the role was actually persisted in PostgreSQL.
      expect(await findWorkspaceMember(userIds.memberToPromote)).toMatchObject({
        userId: userIds.memberToPromote,
        role: "ADMIN",
      });
    });

    it("allows an OWNER to demote an ADMIN to MEMBER", async () => {
      const result = await updateWorkspaceMemberRoleAction(
        workspaceId,
        userIds.adminToDemote,
        "MEMBER",
      );

      expect(result).toMatchObject({
        success: true,
        member: {
          userId: userIds.adminToDemote,
          role: "MEMBER",
        },
      });

      // Verify the role was actually persisted in PostgreSQL.
      expect(await findWorkspaceMember(userIds.adminToDemote)).toMatchObject({
        userId: userIds.adminToDemote,
        role: "MEMBER",
      });
    });
  });

  describe("role authorization", () => {
    it("prevents an ADMIN from changing another member's role", async () => {
      authenticateAs(userIds.admin);

      const result = await updateWorkspaceMemberRoleAction(
        workspaceId,
        userIds.member,
        "ADMIN",
      );

      expect(result).toEqual({
        success: false,
        message: "Only workspace owners can change member roles.",
      });

      // The target's original role must remain unchanged.
      expect(await findWorkspaceMember(userIds.member)).toMatchObject({
        userId: userIds.member,
        role: "MEMBER",
      });
    });

    it("prevents a MEMBER from changing another member's role", async () => {
      authenticateAs(userIds.member);

      const result = await updateWorkspaceMemberRoleAction(
        workspaceId,
        userIds.admin,
        "MEMBER",
      );

      expect(result).toEqual({
        success: false,
        message: "Only workspace owners can change member roles.",
      });

      // The target's original role must remain unchanged.
      expect(await findWorkspaceMember(userIds.admin)).toMatchObject({
        userId: userIds.admin,
        role: "ADMIN",
      });
    });

    it("prevents an OWNER from changing their own role", async () => {
      const result = await updateWorkspaceMemberRoleAction(
        workspaceId,
        userIds.owner,
        "MEMBER",
      );

      expect(result).toEqual({
        success: false,
        message: "You cannot change your own workspace role.",
      });

      expect(await findWorkspaceMember(userIds.owner)).toMatchObject({
        userId: userIds.owner,
        role: "OWNER",
      });
    });

    it("prevents an OWNER from changing another OWNER's role", async () => {
      const result = await updateWorkspaceMemberRoleAction(
        workspaceId,
        userIds.anotherOwner,
        "MEMBER",
      );

      expect(result).toEqual({
        success: false,
        message: "Workspace owner roles cannot be changed here.",
      });

      expect(await findWorkspaceMember(userIds.anotherOwner)).toMatchObject({
        userId: userIds.anotherOwner,
        role: "OWNER",
      });
    });

    it("rejects a user who is not a workspace member", async () => {
      const result = await updateWorkspaceMemberRoleAction(
        workspaceId,
        userIds.nonMember,
        "ADMIN",
      );

      expect(result).toEqual({
        success: false,
        message: "This user is not a member of the workspace.",
      });

      expect(await findWorkspaceMember(userIds.nonMember)).toBeNull();
    });
  });

  describe("authentication", () => {
    it("rejects an unauthenticated request", async () => {
      mockGetSession.mockResolvedValue(null);

      const result = await updateWorkspaceMemberRoleAction(
        workspaceId,
        userIds.member,
        "ADMIN",
      );

      expect(result).toEqual({
        success: false,
        message: "You must be signed in to change workspace member roles.",
      });

      // The member's role must remain unchanged.
      expect(await findWorkspaceMember(userIds.member)).toMatchObject({
        userId: userIds.member,
        role: "MEMBER",
      });
    });
  });
});
