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

vi.mock("@/lib/auth/session", () => ({
  getSession: mocks.getSession,
}));

vi.mock("@/lib/db", () => ({
  db: {
    transaction: mocks.transaction,
  },
}));

import { removeWorkspaceMemberAction } from "./remove-workspace-member";

// -----------------------------------------------------------------------------
// Test data
// -----------------------------------------------------------------------------

const workspaceId = "123e4567-e89b-12d3-a456-426614174000";
const ownerUserId = "owner-user-id";
const targetUserId = "target-user-id";

const ownerSession = {
  user: {
    id: ownerUserId,
  },
};

const deletedMember = {
  id: "membership-id",
  userId: targetUserId,
  role: "MEMBER" as const,
};

// -----------------------------------------------------------------------------
// Helpers
// -----------------------------------------------------------------------------

let selectResults: unknown[][] = [];

function mockSelectResults(results: unknown[][]) {
  selectResults = [...results];

  mocks.selectLimit.mockImplementation(async () => {
    return selectResults.shift() ?? [];
  });
}

function mockAuthorizedActor({
  actorRole = "OWNER",
  targetRole = "MEMBER",
  ownerCount = 2,
}: {
  actorRole?: "OWNER" | "ADMIN" | "MEMBER";
  targetRole?: "OWNER" | "ADMIN" | "MEMBER";
  ownerCount?: number;
} = {}) {
  const results: unknown[][] = [
    // Locked workspace
    [{ id: workspaceId }],

    // Actor membership
    [{ role: actorRole }],

    // Target membership
    [
      {
        id: "membership-id",
        userId: targetUserId,
        role: targetRole,
      },
    ],
  ];

  // The owner-count query runs only when removing an OWNER.
  if (targetRole === "OWNER") {
    results.push([{ total: ownerCount }]);
  }

  mockSelectResults(results);
}

// -----------------------------------------------------------------------------
// Tests
// -----------------------------------------------------------------------------

describe("removeWorkspaceMemberAction", () => {
  beforeEach(() => {
    vi.clearAllMocks();

    selectResults = [];

    mocks.getSession.mockResolvedValue(ownerSession);

    mocks.transaction.mockImplementation(async (callback) => {
      return callback({
        select: mocks.select,
        update: mocks.update,
        delete: mocks.delete,
      });
    });

    // SELECT query chain
    mocks.select.mockReturnValue({
      from: mocks.selectFrom,
    });

    mocks.selectFrom.mockReturnValue({
      where: mocks.selectWhere,
    });

    mocks.selectWhere.mockImplementation(
      () =>
        ({
          for: mocks.selectFor,
          limit: mocks.selectLimit,

          then: (
            onFulfilled: (value: unknown[]) => unknown,
            onRejected?: (reason: unknown) => unknown,
          ) =>
            Promise.resolve(selectResults.shift() ?? []).then(
              onFulfilled,
              onRejected,
            ),
        }) as never,
    );

    mocks.selectFor.mockReturnValue({
      limit: mocks.selectLimit,
    });

    // UPDATE query chain
    mocks.update.mockReturnValue({
      set: mocks.updateSet,
    });

    mocks.updateSet.mockReturnValue({
      where: mocks.updateWhere,
    });

    mocks.updateWhere.mockResolvedValue(undefined);

    // DELETE query chain
    mocks.delete.mockReturnValue({
      where: mocks.deleteWhere,
    });

    mocks.deleteWhere.mockReturnValue({
      returning: mocks.deleteReturning,
    });

    mocks.deleteReturning.mockResolvedValue([deletedMember]);

    // Default scenario: OWNER removes a MEMBER.
    mockAuthorizedActor();
  });

  it("rejects an unauthenticated user", async () => {
    mocks.getSession.mockResolvedValue(null);

    const result = await removeWorkspaceMemberAction(workspaceId, targetUserId);

    expect(result).toEqual({
      success: false,
      message: "You must be signed in to remove a workspace member.",
    });

    expect(mocks.transaction).not.toHaveBeenCalled();
  });

  it("rejects an invalid workspace ID", async () => {
    const result = await removeWorkspaceMemberAction(
      "invalid-workspace-id",
      targetUserId,
    );

    expect(result).toEqual({
      success: false,
      message: "Invalid workspace or user.",
    });

    expect(mocks.transaction).not.toHaveBeenCalled();
  });

  it("rejects an empty target user ID", async () => {
    const result = await removeWorkspaceMemberAction(workspaceId, "   ");

    expect(result).toEqual({
      success: false,
      message: "Invalid workspace or user.",
    });

    expect(mocks.transaction).not.toHaveBeenCalled();
  });

  it("rejects a workspace that does not exist", async () => {
    mockSelectResults([[]]);

    const result = await removeWorkspaceMemberAction(workspaceId, targetUserId);

    expect(result).toEqual({
      success: false,
      message: "Workspace not found.",
    });

    expect(mocks.delete).not.toHaveBeenCalled();
  });

  it("rejects an actor who is not a workspace member", async () => {
    mockSelectResults([[{ id: workspaceId }], []]);

    const result = await removeWorkspaceMemberAction(workspaceId, targetUserId);

    expect(result).toEqual({
      success: false,
      message: "Workspace not found.",
    });

    expect(mocks.delete).not.toHaveBeenCalled();
  });

  it("rejects a MEMBER trying to remove another workspace member", async () => {
    mockSelectResults([[{ id: workspaceId }], [{ role: "MEMBER" }]]);

    const result = await removeWorkspaceMemberAction(workspaceId, targetUserId);

    expect(result).toEqual({
      success: false,
      message: "You don't have permission to remove workspace members.",
    });

    expect(mocks.delete).not.toHaveBeenCalled();
  });

  it("prevents an owner from removing themselves", async () => {
    const result = await removeWorkspaceMemberAction(workspaceId, ownerUserId);

    expect(result).toEqual({
      success: false,
      message: "You cannot remove yourself from this workspace.",
    });

    expect(mocks.delete).not.toHaveBeenCalled();
  });

  it("rejects a target who is not a workspace member", async () => {
    mockSelectResults([[{ id: workspaceId }], [{ role: "OWNER" }], []]);

    const result = await removeWorkspaceMemberAction(workspaceId, targetUserId);

    expect(result).toEqual({
      success: false,
      message: "This user is not a member of the workspace.",
    });

    expect(mocks.delete).not.toHaveBeenCalled();
  });

  it("prevents an ADMIN from removing another ADMIN", async () => {
    mockAuthorizedActor({
      actorRole: "ADMIN",
      targetRole: "ADMIN",
    });

    const result = await removeWorkspaceMemberAction(workspaceId, targetUserId);

    expect(result).toEqual({
      success: false,
      message: "Only workspace owners can remove workspace admins.",
    });

    expect(mocks.delete).not.toHaveBeenCalled();
  });

  it("prevents an ADMIN from removing an OWNER", async () => {
    mockAuthorizedActor({
      actorRole: "ADMIN",
      targetRole: "OWNER",
    });

    const result = await removeWorkspaceMemberAction(workspaceId, targetUserId);

    expect(result).toEqual({
      success: false,
      message: "Only workspace owners can remove workspace admins.",
    });

    expect(mocks.delete).not.toHaveBeenCalled();
  });

  it("prevents removing the last workspace OWNER", async () => {
    mockAuthorizedActor({
      actorRole: "OWNER",
      targetRole: "OWNER",
      ownerCount: 1,
    });

    const result = await removeWorkspaceMemberAction(workspaceId, targetUserId);

    expect(result).toEqual({
      success: false,
      message: "The last workspace owner cannot be removed.",
    });

    expect(mocks.delete).not.toHaveBeenCalled();
  });

  it("allows an OWNER to remove another OWNER when another owner remains", async () => {
    const deletedOwner = {
      id: "membership-id",
      userId: targetUserId,
      role: "OWNER" as const,
    };

    mockAuthorizedActor({
      actorRole: "OWNER",
      targetRole: "OWNER",
      ownerCount: 2,
    });

    mocks.deleteReturning.mockResolvedValue([deletedOwner]);

    const result = await removeWorkspaceMemberAction(workspaceId, targetUserId);

    expect(result).toEqual({
      success: true,
      member: deletedOwner,
    });

    expect(mocks.update).toHaveBeenCalledOnce();
    expect(mocks.delete).toHaveBeenCalledOnce();
  });

  it("allows an OWNER to remove a MEMBER", async () => {
    const result = await removeWorkspaceMemberAction(workspaceId, targetUserId);

    expect(result).toEqual({
      success: true,
      member: deletedMember,
    });

    expect(mocks.update).toHaveBeenCalledOnce();
    expect(mocks.delete).toHaveBeenCalledOnce();
  });

  it("allows an ADMIN to remove a MEMBER", async () => {
    mockAuthorizedActor({
      actorRole: "ADMIN",
      targetRole: "MEMBER",
    });

    const result = await removeWorkspaceMemberAction(workspaceId, targetUserId);

    expect(result).toEqual({
      success: true,
      member: deletedMember,
    });

    expect(mocks.update).toHaveBeenCalledOnce();
    expect(mocks.delete).toHaveBeenCalledOnce();
  });

  it("unassigns tasks before deleting workspace membership", async () => {
    await removeWorkspaceMemberAction(workspaceId, targetUserId);

    expect(mocks.update).toHaveBeenCalledBefore(mocks.delete);
  });

  it("handles a membership that cannot be deleted", async () => {
    mocks.deleteReturning.mockResolvedValue([]);

    const result = await removeWorkspaceMemberAction(workspaceId, targetUserId);

    expect(result).toEqual({
      success: false,
      message: "The workspace membership could not be removed.",
    });
  });
  const workspaceId = "550e8400-e29b-41d4-a716-446655440000";
  const targetUserId = "243567895-e29b-41d4-a716-424234";
});
