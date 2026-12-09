import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useRouter } from "next/navigation";

import { removeWorkspaceMemberAction } from "@/features/workspaces/actions/remove-workspace-member";
import { RemoveWorkspaceMemberControl } from "./remove-workspace-member-control";

vi.mock("next/navigation", () => ({
  useRouter: vi.fn(),
}));

vi.mock("@/features/workspaces/actions/remove-workspace-member", () => ({
  removeWorkspaceMemberAction: vi.fn(),
}));

const mockedAction = vi.mocked(removeWorkspaceMemberAction);
const mockedUseRouter = vi.mocked(useRouter);

const refresh = vi.fn();

describe("RemoveWorkspaceMemberControl", () => {
  beforeEach(() => {
    vi.clearAllMocks();

    mockedUseRouter.mockReturnValue({
      refresh,
    } as unknown as ReturnType<typeof useRouter>);
  });

  it("shows a confirmation before removing a member", async () => {
    const user = userEvent.setup();

    render(
      <RemoveWorkspaceMemberControl
        workspaceId="workspace-1"
        targetUserId="user-2"
        memberName="Alex"
      />,
    );

    await user.click(
      screen.getByRole("button", {
        name: "Remove Alex from workspace",
      }),
    );

    expect(
      screen.getByText(/Remove Alex from this workspace\?/),
    ).toBeInTheDocument();

    expect(
      screen.getByText(/tasks assigned to them.*unassigned/i),
    ).toBeInTheDocument();

    expect(
      screen.getByRole("button", { name: "Confirm removal" }),
    ).toBeInTheDocument();

    expect(mockedAction).not.toHaveBeenCalled();
  });

  it("cancels the confirmation without calling the action", async () => {
    const user = userEvent.setup();

    render(
      <RemoveWorkspaceMemberControl
        workspaceId="workspace-1"
        targetUserId="user-2"
        memberName="Alex"
      />,
    );

    await user.click(
      screen.getByRole("button", {
        name: "Remove Alex from workspace",
      }),
    );

    await user.click(screen.getByRole("button", { name: "Cancel" }));

    expect(
      screen.getByRole("button", {
        name: "Remove Alex from workspace",
      }),
    ).toBeInTheDocument();

    expect(mockedAction).not.toHaveBeenCalled();
  });

  it("removes the member and refreshes after success", async () => {
    const user = userEvent.setup();

    mockedAction.mockResolvedValue({
      success: true,
      member: {
        id: "membership-1",
        userId: "user-2",
        role: "MEMBER",
      },
    });

    render(
      <RemoveWorkspaceMemberControl
        workspaceId="workspace-1"
        targetUserId="user-2"
        memberName="Alex"
      />,
    );

    await user.click(
      screen.getByRole("button", {
        name: "Remove Alex from workspace",
      }),
    );

    await user.click(screen.getByRole("button", { name: "Confirm removal" }));

    await waitFor(() => {
      expect(mockedAction).toHaveBeenCalledWith("workspace-1", "user-2");
    });

    await waitFor(() => {
      expect(refresh).toHaveBeenCalledOnce();
    });
  });

  it("displays the action error without refreshing", async () => {
    const user = userEvent.setup();

    mockedAction.mockResolvedValue({
      success: false,
      message: "The last workspace owner cannot be removed.",
    });

    render(
      <RemoveWorkspaceMemberControl
        workspaceId="workspace-1"
        targetUserId="user-2"
        memberName="Alex"
      />,
    );

    await user.click(
      screen.getByRole("button", {
        name: "Remove Alex from workspace",
      }),
    );

    await user.click(screen.getByRole("button", { name: "Confirm removal" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "The last workspace owner cannot be removed.",
    );

    expect(refresh).not.toHaveBeenCalled();
  });

  it("displays a generic error if the action throws", async () => {
    const user = userEvent.setup();

    mockedAction.mockRejectedValue(new Error("Database error"));

    render(
      <RemoveWorkspaceMemberControl
        workspaceId="workspace-1"
        targetUserId="user-2"
        memberName="Alex"
      />,
    );

    await user.click(
      screen.getByRole("button", {
        name: "Remove Alex from workspace",
      }),
    );

    await user.click(screen.getByRole("button", { name: "Confirm removal" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Something went wrong. Please try again.",
    );

    expect(refresh).not.toHaveBeenCalled();
  });
});
