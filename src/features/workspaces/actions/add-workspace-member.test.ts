import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getSession: vi.fn(),
  transaction: vi.fn(),

  select: vi.fn(),
  selectFrom: vi.fn(),
  selectWhere: vi.fn(),
  selectFor: vi.fn(),
  selectLimit: vi.fn(),

  insert: vi.fn(),
  insertValues: vi.fn(),
  insertOnConflictDoNothing: vi.fn(),
  insertReturning: vi.fn(),
}));

vi.mock("@/lib/auth/session", () => ({
  getSession: mocks.getSession,
}));

vi.mock("@/lib/db", () => ({
  db: {
    transaction: mocks.transaction,
  },
}));

import { addWorkspaceMemberAction } from "./add-workspace-member";

// -----------------------------------------------------------------------------
// Test data
// -----------------------------------------------------------------------------

const workspaceId = "123e4567-e89b-12d3-a456-426614174000";

const actorId = "actor-user-id";
const targetUserId = "target-user-id";

const insertedMember = {
  id: "membership-id",
  userId: targetUserId,
  role: "MEMBER" as const,
  joinedAt: new Date("2026-12-01T10:00:00.000Z"),
};

// -----------------------------------------------------------------------------
// Helpers
// -----------------------------------------------------------------------------

function createFormData(email = "target@example.com", role = "MEMBER") {
  const formData = new FormData();

  formData.set("email", email);
  formData.set("role", role);

  return formData;
}

/**
 * Configures the sequential SELECT results:
 * 1. Locked workspace.
 * 2. Actor's workspace membership.
 * 3. Target user lookup.
 */
function mockSelectResults(results: unknown[][]) {
  const queue = [...results];

  mocks.selectLimit.mockImplementation(async () => {
    return queue.shift() ?? [];
  });
}

function mockAuthorizedActor({
  actorRole,
  targetExists = true,
}: {
  actorRole: "OWNER" | "ADMIN" | "MEMBER";
  targetExists?: boolean;
}) {
  mockSelectResults([
    [{ id: workspaceId }],
    [{ role: actorRole }],
    targetExists ? [{ id: targetUserId }] : [],
  ]);
}

// -----------------------------------------------------------------------------
// Tests
// -----------------------------------------------------------------------------

describe("addWorkspaceMemberAction", () => {
  beforeEach(() => {
    vi.clearAllMocks();

    const tx = {
      select: mocks.select,
      insert: mocks.insert,
    };

    mocks.getSession.mockResolvedValue({
      user: {
        id: actorId,
      },
    });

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

    // INSERT query chain.
    mocks.insert.mockReturnValue({
      values: mocks.insertValues,
    });

    mocks.insertValues.mockReturnValue({
      onConflictDoNothing: mocks.insertOnConflictDoNothing,
    });

    mocks.insertOnConflictDoNothing.mockReturnValue({
      returning: mocks.insertReturning,
    });

    mocks.insertReturning.mockResolvedValue([insertedMember]);

    // Default scenario: OWNER adds an existing user as MEMBER.
    mockAuthorizedActor({
      actorRole: "OWNER",
    });
  });

  it("rejects an unauthenticated user", async () => {
    mocks.getSession.mockResolvedValue(null);

    const result = await addWorkspaceMemberAction(
      createFormData(),
      workspaceId,
    );

    expect(result).toEqual({
      success: false,
      message: "You must be signed in to add a workspace member.",
    });

    expect(mocks.transaction).not.toHaveBeenCalled();
  });

  it("rejects an invalid workspace ID", async () => {
    const result = await addWorkspaceMemberAction(
      createFormData(),
      "invalid-id",
    );

    expect(result).toEqual({
      success: false,
      message: "Invalid workspace or form data.",
    });

    expect(mocks.transaction).not.toHaveBeenCalled();
  });

  it("rejects invalid form data", async () => {
    const result = await addWorkspaceMemberAction(
      createFormData("invalid-email", "INVALID"),
      workspaceId,
    );

    expect(result.success).toBe(false);

    if (!result.success) {
      expect(result.message).toBe("Please correct the submitted information.");
      expect(result.fieldErrors?.email).toBeDefined();
      expect(result.fieldErrors?.role).toBeDefined();
    }

    expect(mocks.transaction).not.toHaveBeenCalled();
  });

  it("rejects a workspace that does not exist", async () => {
    mockSelectResults([]);

    const result = await addWorkspaceMemberAction(
      createFormData(),
      workspaceId,
    );

    expect(result).toEqual({
      success: false,
      message: "Workspace not found.",
    });

    expect(mocks.insert).not.toHaveBeenCalled();
  });

  it("rejects an actor without workspace membership", async () => {
    mockSelectResults([[{ id: workspaceId }], []]);

    const result = await addWorkspaceMemberAction(
      createFormData(),
      workspaceId,
    );

    expect(result).toEqual({
      success: false,
      message: "Workspace not found.",
    });

    expect(mocks.insert).not.toHaveBeenCalled();
  });

  it("rejects a workspace MEMBER trying to add another member", async () => {
    mockAuthorizedActor({
      actorRole: "MEMBER",
    });

    const result = await addWorkspaceMemberAction(
      createFormData(),
      workspaceId,
    );

    expect(result).toEqual({
      success: false,
      message: "You don't have permission to add workspace members.",
    });

    expect(mocks.insert).not.toHaveBeenCalled();
  });

  it("prevents an ADMIN from assigning the ADMIN role", async () => {
    mockAuthorizedActor({
      actorRole: "ADMIN",
    });

    const result = await addWorkspaceMemberAction(
      createFormData("target@example.com", "ADMIN"),
      workspaceId,
    );

    expect(result).toEqual({
      success: false,
      message: "Only workspace owners can assign the ADMIN role.",
    });

    expect(mocks.insert).not.toHaveBeenCalled();
  });

  it("returns an error when the target user does not exist", async () => {
    mockAuthorizedActor({
      actorRole: "OWNER",
      targetExists: false,
    });

    const result = await addWorkspaceMemberAction(
      createFormData(),
      workspaceId,
    );

    expect(result).toEqual({
      success: false,
      message: "No registered user was found with this email address.",
    });

    expect(mocks.insert).not.toHaveBeenCalled();
  });

  it("allows an OWNER to add a MEMBER", async () => {
    mockAuthorizedActor({
      actorRole: "OWNER",
    });

    const result = await addWorkspaceMemberAction(
      createFormData("target@example.com", "MEMBER"),
      workspaceId,
    );

    expect(result).toEqual({
      success: true,
      member: insertedMember,
    });

    expect(mocks.insert).toHaveBeenCalledOnce();

    expect(mocks.insertValues).toHaveBeenCalledWith({
      workspaceId,
      userId: targetUserId,
      role: "MEMBER",
    });
  });

  it("allows an OWNER to add an ADMIN", async () => {
    const adminMember = {
      ...insertedMember,
      role: "ADMIN" as const,
    };

    mockAuthorizedActor({
      actorRole: "OWNER",
    });

    mocks.insertReturning.mockResolvedValue([adminMember]);

    const result = await addWorkspaceMemberAction(
      createFormData("target@example.com", "ADMIN"),
      workspaceId,
    );

    expect(result).toEqual({
      success: true,
      member: adminMember,
    });

    expect(mocks.insertValues).toHaveBeenCalledWith({
      workspaceId,
      userId: targetUserId,
      role: "ADMIN",
    });
  });

  it("allows an ADMIN to add a MEMBER", async () => {
    mockAuthorizedActor({
      actorRole: "ADMIN",
    });

    const result = await addWorkspaceMemberAction(
      createFormData(),
      workspaceId,
    );

    expect(result.success).toBe(true);
    expect(mocks.insert).toHaveBeenCalledOnce();
  });

  it("handles an existing workspace membership", async () => {
    mocks.insertReturning.mockResolvedValue([]);

    const result = await addWorkspaceMemberAction(
      createFormData(),
      workspaceId,
    );

    expect(result).toEqual({
      success: false,
      message: "This user is already a member of the workspace.",
    });
  });

  it("returns a generic error when the database operation fails", async () => {
    mocks.transaction.mockRejectedValue(
      new Error("Sensitive database details"),
    );

    const result = await addWorkspaceMemberAction(
      createFormData(),
      workspaceId,
    );

    expect(result).toEqual({
      success: false,
      message: "We couldn't add this workspace member. Please try again.",
    });

    expect(JSON.stringify(result)).not.toContain("Sensitive database details");
  });
});
