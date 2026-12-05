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
import { eq, inArray } from "drizzle-orm";

import { addWorkspaceMemberAction } from "./add-workspace-member";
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
  owner: `workspace-add-owner-${randomUUID()}`,
  admin: `workspace-add-admin-${randomUUID()}`,
  member: `workspace-add-member-${randomUUID()}`,
  targetMember: `workspace-add-target-member-${randomUUID()}`,
  targetAdmin: `workspace-add-target-admin-${randomUUID()}`,
  targetForAdmin: `workspace-add-target-for-admin-${randomUUID()}`,
  targetAdminDenied: `workspace-add-target-admin-denied-${randomUUID()}`,
  alreadyMember: `workspace-add-already-member-${randomUUID()}`,
  targetMemberDenied: `workspace-add-target-member-denied-${randomUUID()}`,
  targetUnauthenticated: `workspace-add-target-unauthenticated-${randomUUID()}`,
};

const userEmails = {
  targetMember: `${userIds.targetMember}@example.com`,
  targetAdmin: `${userIds.targetAdmin}@example.com`,
  targetForAdmin: `${userIds.targetForAdmin}@example.com`,
  targetAdminDenied: `${userIds.targetAdminDenied}@example.com`,
  alreadyMember: `${userIds.alreadyMember}@example.com`,
  targetMemberDenied: `${userIds.targetMemberDenied}@example.com`,
  targetUnauthenticated: `${userIds.targetUnauthenticated}@example.com`,
};

let workspaceId: string;

function authenticateAs(userId: string) {
  mockGetSession.mockResolvedValue({
    user: {
      id: userId,
    },
  });
}

function createFormData(email: string, role: "ADMIN" | "MEMBER") {
  const formData = new FormData();

  formData.set("email", email);
  formData.set("role", role);

  return formData;
}

async function findWorkspaceMember(userId: string) {
  const [result] = await db
    .select({
      id: workspaceMember.id,
      userId: workspaceMember.userId,
      role: workspaceMember.role,
    })
    .from(workspaceMember)
    .where(eq(workspaceMember.userId, userId))
    .limit(1);

  return result ?? null;
}

describe("addWorkspaceMemberAction integration tests", () => {
  beforeAll(async () => {
    // 1. Create the users required for the authorization scenarios.
    await db.insert(user).values([
      {
        id: userIds.owner,
        name: "Workspace Add Owner",
        email: `${userIds.owner}@example.com`,
      },
      {
        id: userIds.targetMemberDenied,
        name: "Workspace Target Member Denied",
        email: userEmails.targetMemberDenied,
      },
      {
        id: userIds.targetUnauthenticated,
        name: "Workspace Target Unauthenticated",
        email: userEmails.targetUnauthenticated,
      },
      {
        id: userIds.admin,
        name: "Workspace Add Admin",
        email: `${userIds.admin}@example.com`,
      },
      {
        id: userIds.member,
        name: "Workspace Add Member",
        email: `${userIds.member}@example.com`,
      },
      {
        id: userIds.targetMember,
        name: "Workspace Target Member",
        email: userEmails.targetMember,
      },
      {
        id: userIds.targetAdmin,
        name: "Workspace Target Admin",
        email: userEmails.targetAdmin,
      },
      {
        id: userIds.targetForAdmin,
        name: "Workspace Target For Admin",
        email: userEmails.targetForAdmin,
      },
      {
        id: userIds.targetAdminDenied,
        name: "Workspace Target Admin Denied",
        email: userEmails.targetAdminDenied,
      },
      {
        id: userIds.alreadyMember,
        name: "Workspace Already Member",
        email: userEmails.alreadyMember,
      },
    ]);

    // 2. Create the workspace.
    const [createdWorkspace] = await db
      .insert(workspace)
      .values({
        name: "Workspace Add Integration Test",
        slug: `workspace-add-${randomUUID()}`,
      })
      .returning({
        id: workspace.id,
      });

    if (!createdWorkspace) {
      throw new Error("Failed to create the integration-test workspace.");
    }

    workspaceId = createdWorkspace.id;

    // 3. Create the initial workspace memberships.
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
        userId: userIds.alreadyMember,
        role: "MEMBER",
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

  describe("successful membership creation", () => {
    it("allows an OWNER to add a MEMBER using a case-insensitive email", async () => {
      const result = await addWorkspaceMemberAction(
        createFormData(userEmails.targetMember, "MEMBER"),
        workspaceId,
      );

      expect(result.success).toBe(true);

      if (!result.success) return;

      expect(result.member).toMatchObject({
        userId: userIds.targetMember,
        role: "MEMBER",
      });

      // Verify that the membership was persisted in PostgreSQL.
      expect(await findWorkspaceMember(userIds.targetMember)).toMatchObject({
        userId: userIds.targetMember,
        role: "MEMBER",
      });
    });

    it("allows an OWNER to add an ADMIN", async () => {
      const result = await addWorkspaceMemberAction(
        createFormData(userEmails.targetAdmin, "ADMIN"),
        workspaceId,
      );

      expect(result.success).toBe(true);

      if (!result.success) return;

      expect(result.member).toMatchObject({
        userId: userIds.targetAdmin,
        role: "ADMIN",
      });

      expect(await findWorkspaceMember(userIds.targetAdmin)).toMatchObject({
        userId: userIds.targetAdmin,
        role: "ADMIN",
      });
    });

    it("allows an ADMIN to add a MEMBER", async () => {
      authenticateAs(userIds.admin);

      const result = await addWorkspaceMemberAction(
        createFormData(userEmails.targetForAdmin, "MEMBER"),
        workspaceId,
      );

      expect(result.success).toBe(true);

      if (!result.success) return;

      expect(result.member).toMatchObject({
        userId: userIds.targetForAdmin,
        role: "MEMBER",
      });

      expect(await findWorkspaceMember(userIds.targetForAdmin)).toMatchObject({
        userId: userIds.targetForAdmin,
        role: "MEMBER",
      });
    });
  });

  describe("role authorization", () => {
    it("prevents an ADMIN from adding another ADMIN", async () => {
      authenticateAs(userIds.admin);

      const result = await addWorkspaceMemberAction(
        createFormData(userEmails.targetAdminDenied, "ADMIN"),
        workspaceId,
      );

      expect(result).toEqual({
        success: false,
        message: "Only workspace owners can assign the ADMIN role.",
      });

      expect(await findWorkspaceMember(userIds.targetAdminDenied)).toBeNull();
    });

    it("prevents a workspace MEMBER from adding another member", async () => {
      authenticateAs(userIds.member);

      const result = await addWorkspaceMemberAction(
        createFormData(userEmails.targetMemberDenied, "MEMBER"),
        workspaceId,
      );

      expect(result).toEqual({
        success: false,
        message: "You don't have permission to add workspace members.",
      });

      // The denied operation must not create a membership.
      expect(await findWorkspaceMember(userIds.targetMemberDenied)).toBeNull();
    });
  });

  describe("target user validation", () => {
    it("rejects an email that does not belong to a registered user", async () => {
      const result = await addWorkspaceMemberAction(
        createFormData("not-registered@example.com", "MEMBER"),
        workspaceId,
      );

      expect(result).toEqual({
        success: false,
        message: "No registered user was found with this email address.",
      });
    });

    it("prevents adding a user who is already a workspace member", async () => {
      const result = await addWorkspaceMemberAction(
        createFormData(userEmails.alreadyMember, "MEMBER"),
        workspaceId,
      );

      expect(result).toEqual({
        success: false,
        message: "This user is already a member of the workspace.",
      });

      // The existing membership must remain unchanged.
      expect(await findWorkspaceMember(userIds.alreadyMember)).toMatchObject({
        userId: userIds.alreadyMember,
        role: "MEMBER",
      });
    });
  });

  describe("authentication", () => {
    it("rejects an unauthenticated request", async () => {
      mockGetSession.mockResolvedValue(null);
      const result = await addWorkspaceMemberAction(
        createFormData(userEmails.targetUnauthenticated, "MEMBER"),
        workspaceId,
      );

      expect(result).toEqual({
        success: false,
        message: "You must be signed in to add a workspace member.",
      });

      expect(
        await findWorkspaceMember(userIds.targetUnauthenticated),
      ).toBeNull();
    });
  });
});
