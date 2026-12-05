import { beforeEach, describe, expect, it, vi } from "vitest";

const {
  getUserWorkspaceMock,
  selectMock,
  fromMock,
  innerJoinMock,
  whereMock,
  orderByMock,
} = vi.hoisted(() => ({
  getUserWorkspaceMock: vi.fn(),
  selectMock: vi.fn(),
  fromMock: vi.fn(),
  innerJoinMock: vi.fn(),
  whereMock: vi.fn(),
  orderByMock: vi.fn(),
}));

vi.mock("@/lib/db", () => ({
  db: {
    select: selectMock,
  },
}));

vi.mock("./get-user-workspace", () => ({
  getUserWorkspace: getUserWorkspaceMock,
}));

import { getWorkspaceMembers } from "./get-workspace-members";

describe("getWorkspaceMembers", () => {
  const workspaceId = "123e4567-e89b-12d3-a456-426614174000";
  const userId = "user-123";

  beforeEach(() => {
    vi.clearAllMocks();

    // Reconstruct the mocked Drizzle query-builder chain.
    selectMock.mockReturnValue({
      from: fromMock,
    });

    fromMock.mockReturnValue({
      innerJoin: innerJoinMock,
    });

    innerJoinMock.mockReturnValue({
      where: whereMock,
    });

    whereMock.mockReturnValue({
      orderBy: orderByMock,
    });
  });

  it("returns null when the user does not have access to the workspace", async () => {
    getUserWorkspaceMock.mockResolvedValue(null);

    const result = await getWorkspaceMembers({
      workspaceId,
      userId,
    });

    expect(result).toBeNull();

    // Member data must not be queried when access is denied.
    expect(selectMock).not.toHaveBeenCalled();
  });

  it("returns workspace members when the user has access", async () => {
    const joinedAt = new Date("2026-12-01T10:00:00.000Z");

    const members = [
      {
        id: "membership-1",
        userId: "user-123",
        name: "Arman",
        email: "arman@example.com",
        image: null,
        role: "OWNER",
        joinedAt,
      },
      {
        id: "membership-2",
        userId: "user-456",
        name: "Alex",
        email: "alex@example.com",
        image: "https://example.com/alex.png",
        role: "MEMBER",
        joinedAt: new Date("2026-12-02T10:00:00.000Z"),
      },
    ];

    getUserWorkspaceMock.mockResolvedValue({
      id: workspaceId,
      name: "TaskFlow",
      slug: "taskflow",
      role: "OWNER",
      joinedAt,
    });

    orderByMock.mockResolvedValue(members);

    const result = await getWorkspaceMembers({
      workspaceId,
      userId,
    });

    expect(result).toEqual(members);

    expect(getUserWorkspaceMock).toHaveBeenCalledWith({
      workspaceId,
      userId,
    });

    expect(selectMock).toHaveBeenCalledOnce();
    expect(fromMock).toHaveBeenCalledOnce();
    expect(innerJoinMock).toHaveBeenCalledOnce();
    expect(whereMock).toHaveBeenCalledOnce();
    expect(orderByMock).toHaveBeenCalledOnce();
  });

  it("returns an empty array when the workspace has no members", async () => {
    getUserWorkspaceMock.mockResolvedValue({
      id: workspaceId,
      name: "TaskFlow",
      slug: "taskflow",
      role: "OWNER",
      joinedAt: new Date("2026-12-01T10:00:00.000Z"),
    });

    orderByMock.mockResolvedValue([]);

    const result = await getWorkspaceMembers({
      workspaceId,
      userId,
    });

    expect(result).toEqual([]);
    expect(selectMock).toHaveBeenCalledOnce();
  });

  it("propagates database errors", async () => {
    const databaseError = new Error("Database connection failed");

    getUserWorkspaceMock.mockResolvedValue({
      id: workspaceId,
      name: "TaskFlow",
      slug: "taskflow",
      role: "OWNER",
      joinedAt: new Date("2026-12-01T10:00:00.000Z"),
    });

    orderByMock.mockRejectedValue(databaseError);

    await expect(
      getWorkspaceMembers({
        workspaceId,
        userId,
      }),
    ).rejects.toThrow("Database connection failed");
  });
});
