import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getSession: vi.fn(),

  transaction: vi.fn(),

  select: vi.fn(),
  selectFrom: vi.fn(),
  selectWhere: vi.fn(),
  selectFor: vi.fn(),
  selectLimit: vi.fn(),

  update: vi.fn(),
  updateSet: vi.fn(),
  updateWhere: vi.fn(),

  delete: vi.fn(),
  deleteWhere: vi.fn(),
  deleteReturning: vi.fn(),
}));

vi.mock("@/lib/db", () => ({
  db: {
    transaction: mocks.transaction,
  },
}));

vi.mock("@/lib/auth/session", () => ({
  getSession: mocks.getSession,
}));

import { removeProjectMemberAction } from "./remove-project-member";

// -----------------------------------------------------------------------------
// Test data
// -----------------------------------------------------------------------------

const projectId = "123e4567-e89b-12d3-a456-426614174000";
const workspaceId = "workspace-id";

const actorId = "actor-user-id";
const targetUserId = "target-user-id";

const targetMembership = {
  id: "membership-id",
  userId: targetUserId,
  role: "MEMBER" as const,
};

const deletedMember = {
  id: "membership-id",
  userId: targetUserId,
  role: "MEMBER" as const,
};

// -----------------------------------------------------------------------------
// Helpers
// -----------------------------------------------------------------------------

/**
 * Configures the sequential results returned by the SELECT query chain.
 *
 * The action performs these queries in order:
 * 1. Find the project and its workspace.
 * 2. Lock the workspace row.
 * 3. Retrieve the actor's workspace membership.
 * 4. Retrieve the actor's project membership.
 * 5. Retrieve the target's project membership.
 */
function mockSelectResults(results: unknown[][]) {
  const queue = [...results];

  mocks.selectLimit.mockImplementation(async () => {
    return queue.shift() ?? [];
  });
}

/**
 * Configures an authenticated actor with the specified workspace
 * and project roles, plus the target member's project membership.
 */
function mockAuthorizedActor({
  workspaceRole,
  projectRole,
  targetRole = "MEMBER",
}: {
  workspaceRole: "OWNER" | "ADMIN" | "MEMBER";
  projectRole: "MANAGER" | "MEMBER" | null;
  targetRole?: "MANAGER" | "MEMBER";
}) {
  const results: unknown[][] = [
    [{ workspaceId }],
    [{ id: workspaceId }],
    [{ role: workspaceRole }],
    projectRole ? [{ role: projectRole }] : [],
    [{ ...targetMembership, role: targetRole }],
  ];

  mockSelectResults(results);
}

// -----------------------------------------------------------------------------
// Tests
// -----------------------------------------------------------------------------

describe("removeProjectMemberAction", () => {
  beforeEach(() => {
    vi.clearAllMocks();

    const tx = {
      select: mocks.select,
      update: mocks.update,
      delete: mocks.delete,
    };

    // Default authenticated actor.
    mocks.getSession.mockResolvedValue({
      user: {
        id: actorId,
      },
    });

    // Execute the transaction callback using our mocked transaction.
    mocks.transaction.mockImplementation(async (callback) => {
      return callback(tx);
    });

    // SELECT query chain.
    mocks.select.mockReturnValue({
      from: mocks.selectFrom,
    });

    mocks.selectFrom.mockReturnValue({
      where: mocks.selectWhere,
    });

    mocks.selectWhere.mockReturnValue({
      for: mocks.selectFor,
      limit: mocks.selectLimit,
    });

    mocks.selectFor.mockReturnValue({
      limit: mocks.selectLimit,
    });

    // UPDATE query chain.
    mocks.update.mockReturnValue({
      set: mocks.updateSet,
    });

    mocks.updateSet.mockReturnValue({
      where: mocks.updateWhere,
    });

    mocks.updateWhere.mockResolvedValue(undefined);

    // DELETE query chain.
    mocks.delete.mockReturnValue({
      where: mocks.deleteWhere,
    });

    mocks.deleteWhere.mockReturnValue({
      returning: mocks.deleteReturning,
    });

    mocks.deleteReturning.mockResolvedValue([deletedMember]);

    // Default scenario: Workspace OWNER removes a project MEMBER.
    mockAuthorizedActor({
      workspaceRole: "OWNER",
      projectRole: null,
    });
  });

  it("rejects an unauthenticated user", async () => {
    mocks.getSession.mockResolvedValue(null);

    const result = await removeProjectMemberAction(projectId, targetUserId);

    expect(result.success).toBe(false);
    expect(mocks.transaction).not.toHaveBeenCalled();
    expect(mocks.delete).not.toHaveBeenCalled();
  });

  it("rejects an invalid project ID", async () => {
    const result = await removeProjectMemberAction(
      "invalid-project-id",
      targetUserId,
    );

    expect(result.success).toBe(false);
    expect(mocks.transaction).not.toHaveBeenCalled();
    expect(mocks.delete).not.toHaveBeenCalled();
  });

  it("rejects an empty target user ID", async () => {
    const result = await removeProjectMemberAction(projectId, "   ");

    expect(result.success).toBe(false);
    expect(mocks.transaction).not.toHaveBeenCalled();
    expect(mocks.delete).not.toHaveBeenCalled();
  });

  it("rejects a user without project access", async () => {
    mockAuthorizedActor({
      workspaceRole: "MEMBER",
      projectRole: null,
    });

    const result = await removeProjectMemberAction(projectId, targetUserId);

    expect(result.success).toBe(false);
    expect(mocks.select).toHaveBeenCalled();
    expect(mocks.delete).not.toHaveBeenCalled();
  });

  it("rejects a Project MEMBER trying to remove another member", async () => {
    mockAuthorizedActor({
      workspaceRole: "MEMBER",
      projectRole: "MEMBER",
    });

    const result = await removeProjectMemberAction(projectId, targetUserId);

    expect(result.success).toBe(false);
    expect(mocks.delete).not.toHaveBeenCalled();
  });

  it("rejects a target who is not a project member", async () => {
    mockSelectResults([
      [{ workspaceId }],
      [{ id: workspaceId }],
      [{ role: "OWNER" }],
      [],
      [],
    ]);

    const result = await removeProjectMemberAction(projectId, targetUserId);

    expect(result.success).toBe(false);
    expect(mocks.delete).not.toHaveBeenCalled();
  });

  it("prevents a Project MANAGER from removing another MANAGER", async () => {
    mockAuthorizedActor({
      workspaceRole: "MEMBER",
      projectRole: "MANAGER",
      targetRole: "MANAGER",
    });

    const result = await removeProjectMemberAction(projectId, targetUserId);

    expect(result.success).toBe(false);
    expect(mocks.delete).not.toHaveBeenCalled();
  });

  it("allows a Project MANAGER to remove a project MEMBER", async () => {
    mockAuthorizedActor({
      workspaceRole: "MEMBER",
      projectRole: "MANAGER",
    });

    const result = await removeProjectMemberAction(projectId, targetUserId);

    expect(result).toEqual({
      success: true,
      member: deletedMember,
    });

    expect(mocks.update).toHaveBeenCalled();
    expect(mocks.delete).toHaveBeenCalled();
  });

  it("allows a Workspace OWNER to remove a project MANAGER", async () => {
    mockAuthorizedActor({
      workspaceRole: "OWNER",
      projectRole: null,
      targetRole: "MANAGER",
    });

    const managerMember = {
      ...deletedMember,
      role: "MANAGER",
    };

    mocks.deleteReturning.mockResolvedValue([managerMember]);

    const result = await removeProjectMemberAction(projectId, targetUserId);

    expect(result).toEqual({
      success: true,
      member: managerMember,
    });

    expect(mocks.update).toHaveBeenCalled();
    expect(mocks.delete).toHaveBeenCalled();
  });

  it("allows a Workspace ADMIN to remove a project MANAGER", async () => {
    mockAuthorizedActor({
      workspaceRole: "ADMIN",
      projectRole: null,
      targetRole: "MANAGER",
    });

    const managerMember = {
      ...deletedMember,
      role: "MANAGER",
    };

    mocks.deleteReturning.mockResolvedValue([managerMember]);

    const result = await removeProjectMemberAction(projectId, targetUserId);

    expect(result).toEqual({
      success: true,
      member: managerMember,
    });

    expect(mocks.delete).toHaveBeenCalled();
  });

  it("handles a membership that cannot be deleted", async () => {
    mocks.deleteReturning.mockResolvedValue([]);

    const result = await removeProjectMemberAction(projectId, targetUserId);

    expect(result).toEqual({
      success: false,
      message: "The membership changed or can no longer be removed.",
    });
  });

  it("returns a generic error when the database operation fails", async () => {
    mocks.transaction.mockRejectedValue(
      new Error("Database connection details"),
    );

    const result = await removeProjectMemberAction(projectId, targetUserId);

    expect(result).toEqual({
      success: false,
      message: "We couldn't remove this project member. Please try again.",
    });

    expect(mocks.getSession).toHaveBeenCalledOnce();
    expect(mocks.transaction).toHaveBeenCalledOnce();

    expect(JSON.stringify(result)).not.toContain("Database connection details");
  });
});
