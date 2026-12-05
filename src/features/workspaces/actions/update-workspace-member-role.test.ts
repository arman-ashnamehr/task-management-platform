import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => {
  const selectLimit = vi.fn();
  const selectFor = vi.fn(() => ({
    limit: selectLimit,
  }));
  const selectWhere = vi.fn(() => ({
    for: selectFor,
    limit: selectLimit,
  }));
  const selectFrom = vi.fn(() => ({
    where: selectWhere,
  }));
  const select = vi.fn(() => ({
    from: selectFrom,
  }));

  const updateReturning = vi.fn();
  const updateWhere = vi.fn(() => ({
    returning: updateReturning,
  }));
  const updateSet = vi.fn(() => ({
    where: updateWhere,
  }));
  const update = vi.fn(() => ({
    set: updateSet,
  }));

  const transaction = vi.fn();

  return {
    getSession: vi.fn(),
    transaction,
    select,
    selectFrom,
    selectWhere,
    selectFor,
    selectLimit,
    update,
    updateSet,
    updateWhere,
    updateReturning,
  };
});

vi.mock("@/lib/auth/session", () => ({
  getSession: mocks.getSession,
}));

vi.mock("@/lib/db", () => ({
  db: {
    transaction: mocks.transaction,
  },
}));

import { updateWorkspaceMemberRoleAction } from "./update-workspace-member-role";

const workspaceId = "123e4567-e89b-12d3-a456-426614174000";
const ownerUserId = "owner-user-id";
const targetUserId = "target-user-id";

const ownerSession = {
  user: {
    id: ownerUserId,
  },
};

function mockSelectResults(results: unknown[]) {
  for (const result of results) {
    mocks.selectLimit.mockResolvedValueOnce(
      result === undefined ? [] : [result],
    );
  }
}
function mockAuthorizedActor({
  actorRole = "OWNER",
  targetRole = "MEMBER",
}: {
  actorRole?: string;
  targetRole?: string;
} = {}) {
  mockSelectResults([
    // Locked workspace
    { id: workspaceId },

    // Actor membership
    { role: actorRole },

    // Target membership
    {
      id: "membership-id",
      userId: targetUserId,
      role: targetRole,
    },
  ]);
}

describe("updateWorkspaceMemberRoleAction", () => {
  beforeEach(() => {
    vi.clearAllMocks();

    mocks.getSession.mockResolvedValue(ownerSession);

    mocks.transaction.mockImplementation(
      async (callback: (tx: unknown) => Promise<unknown>) =>
        callback({
          select: mocks.select,
          update: mocks.update,
        }),
    );
  });

  it("rejects unauthenticated requests", async () => {
    mocks.getSession.mockResolvedValue(null);

    const result = await updateWorkspaceMemberRoleAction(
      workspaceId,
      targetUserId,
      "ADMIN",
    );

    expect(result).toEqual({
      success: false,
      message: "You must be signed in to change workspace member roles.",
    });

    expect(mocks.transaction).not.toHaveBeenCalled();
  });

  it("rejects an invalid workspace ID", async () => {
    const result = await updateWorkspaceMemberRoleAction(
      "invalid-id",
      targetUserId,
      "ADMIN",
    );

    expect(result).toEqual({
      success: false,
      message: "Invalid workspace, user, or role.",
    });

    expect(mocks.transaction).not.toHaveBeenCalled();
  });

  it("rejects an empty target user ID", async () => {
    const result = await updateWorkspaceMemberRoleAction(
      workspaceId,
      "   ",
      "ADMIN",
    );

    expect(result).toEqual({
      success: false,
      message: "Invalid workspace, user, or role.",
    });

    expect(mocks.transaction).not.toHaveBeenCalled();
  });

  it("rejects an invalid requested role", async () => {
    const result = await updateWorkspaceMemberRoleAction(
      workspaceId,
      targetUserId,
      "OWNER",
    );

    expect(result).toEqual({
      success: false,
      message: "Invalid workspace, user, or role.",
    });

    expect(mocks.transaction).not.toHaveBeenCalled();
  });

  it("rejects a workspace that does not exist", async () => {
    mockSelectResults([undefined]);

    const result = await updateWorkspaceMemberRoleAction(
      workspaceId,
      targetUserId,
      "ADMIN",
    );

    expect(result).toEqual({
      success: false,
      message: "Workspace not found.",
    });
  });

  it("rejects an actor who is not a workspace member", async () => {
    mockSelectResults([{ id: workspaceId }, undefined]);

    const result = await updateWorkspaceMemberRoleAction(
      workspaceId,
      targetUserId,
      "ADMIN",
    );

    expect(result).toEqual({
      success: false,
      message: "Workspace not found.",
    });
  });

  it("rejects an ADMIN attempting to change another member's role", async () => {
    mockSelectResults([{ id: workspaceId }, { role: "ADMIN" }]);

    const result = await updateWorkspaceMemberRoleAction(
      workspaceId,
      targetUserId,
      "ADMIN",
    );

    expect(result).toEqual({
      success: false,
      message: "Only workspace owners can change member roles.",
    });
  });

  it("rejects a MEMBER attempting to change another member's role", async () => {
    mockSelectResults([{ id: workspaceId }, { role: "MEMBER" }]);

    const result = await updateWorkspaceMemberRoleAction(
      workspaceId,
      targetUserId,
      "ADMIN",
    );

    expect(result).toEqual({
      success: false,
      message: "Only workspace owners can change member roles.",
    });
  });

  it("prevents an owner from changing their own role", async () => {
    mockSelectResults([{ id: workspaceId }, { role: "OWNER" }]);

    const result = await updateWorkspaceMemberRoleAction(
      workspaceId,
      ownerUserId,
      "MEMBER",
    );

    expect(result).toEqual({
      success: false,
      message: "You cannot change your own workspace role.",
    });
  });

  it("rejects a target who is not a workspace member", async () => {
    mockSelectResults([{ id: workspaceId }, { role: "OWNER" }, undefined]);

    const result = await updateWorkspaceMemberRoleAction(
      workspaceId,
      targetUserId,
      "ADMIN",
    );

    expect(result).toEqual({
      success: false,
      message: "This user is not a member of the workspace.",
    });
  });

  it("does not allow changing another owner's role", async () => {
    mockSelectResults([
      { id: workspaceId },
      { role: "OWNER" },
      {
        id: "target-membership-id",
        userId: targetUserId,
        role: "OWNER",
      },
    ]);

    const result = await updateWorkspaceMemberRoleAction(
      workspaceId,
      targetUserId,
      "MEMBER",
    );

    expect(result).toEqual({
      success: false,
      message: "Workspace owner roles cannot be changed here.",
    });

    expect(mocks.update).not.toHaveBeenCalled();
  });

  it("allows an owner to promote a MEMBER to ADMIN", async () => {
    mockAuthorizedActor({
      actorRole: "OWNER",
      targetRole: "MEMBER",
    });

    const updatedMember = {
      id: "membership-id",
      userId: targetUserId,
      role: "ADMIN",
    };

    mocks.updateReturning.mockResolvedValueOnce([updatedMember]);

    const result = await updateWorkspaceMemberRoleAction(
      workspaceId,
      targetUserId,
      "ADMIN",
    );

    expect(result).toEqual({
      success: true,
      member: updatedMember,
    });

    expect(mocks.transaction).toHaveBeenCalledOnce();
    expect(mocks.update).toHaveBeenCalledOnce();
    expect(mocks.updateSet).toHaveBeenCalledWith({
      role: "ADMIN",
    });
    expect(mocks.updateReturning).toHaveBeenCalledOnce();
  });

  it("allows an owner to demote an ADMIN to MEMBER", async () => {
    mockAuthorizedActor({
      actorRole: "OWNER",
      targetRole: "ADMIN",
    });

    const updatedMember = {
      id: "membership-id",
      userId: targetUserId,
      role: "MEMBER",
    };

    mocks.updateReturning.mockResolvedValueOnce([updatedMember]);

    const result = await updateWorkspaceMemberRoleAction(
      workspaceId,
      targetUserId,
      "MEMBER",
    );

    expect(result).toEqual({
      success: true,
      member: updatedMember,
    });

    expect(mocks.updateSet).toHaveBeenCalledWith({
      role: "MEMBER",
    });
  });

  it("returns an error when the conditional update affects no membership", async () => {
    mockAuthorizedActor();

    mocks.updateReturning.mockResolvedValueOnce([]);

    const result = await updateWorkspaceMemberRoleAction(
      workspaceId,
      targetUserId,
      "ADMIN",
    );

    expect(result).toEqual({
      success: false,
      message: "This workspace membership could not be updated.",
    });
  });

  it("returns a generic error when the transaction fails", async () => {
    mocks.transaction.mockRejectedValueOnce(
      new Error("Sensitive database error"),
    );

    const result = await updateWorkspaceMemberRoleAction(
      workspaceId,
      targetUserId,
      "ADMIN",
    );

    expect(result).toEqual({
      success: false,
      message:
        "We couldn't update this workspace member's role. Please try again.",
    });
  });
});
