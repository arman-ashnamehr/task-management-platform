import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import { useRouter } from "next/navigation";

import { updateProjectMemberRoleAction } from "@/features/projects/actions/update-project-member-role";
import { UpdateProjectMemberRoleControl } from "./update-project-member-role-control";

vi.mock("next/navigation", () => ({
  useRouter: vi.fn(),
}));

vi.mock("@/features/projects/actions/update-project-member-role", () => ({
  updateProjectMemberRoleAction: vi.fn(),
}));

const mockedAction = vi.mocked(updateProjectMemberRoleAction);
const mockedUseRouter = vi.mocked(useRouter);

const refresh = vi.fn();

const defaultProps = {
  projectId: "project-1",
  userId: "user-1",
  memberName: "Alex",
  currentRole: "MEMBER" as const,
};

describe("UpdateProjectMemberRoleControl", () => {
  beforeEach(() => {
    vi.clearAllMocks();

    mockedUseRouter.mockReturnValue({
      refresh,
    } as unknown as ReturnType<typeof useRouter>);
  });

  it("disables the Update button when the role has not changed", () => {
    render(<UpdateProjectMemberRoleControl {...defaultProps} />);

    expect(screen.getByRole("button", { name: "Update" })).toBeDisabled();
  });

  it("enables the Update button when a different role is selected", async () => {
    const user = userEvent.setup();

    render(<UpdateProjectMemberRoleControl {...defaultProps} />);

    await user.selectOptions(
      screen.getByRole("combobox", { name: "Change role for Alex" }),
      "MANAGER",
    );

    expect(screen.getByRole("button", { name: "Update" })).toBeEnabled();
  });

  it("updates the role and refreshes the page after success", async () => {
    const user = userEvent.setup();

    mockedAction.mockResolvedValue({
      success: true,
      member: {
        id: "membership-1",
        userId: "user-1",
        role: "MANAGER",
      },
    });

    render(<UpdateProjectMemberRoleControl {...defaultProps} />);

    await user.selectOptions(
      screen.getByRole("combobox", { name: "Change role for Alex" }),
      "MANAGER",
    );

    await user.click(screen.getByRole("button", { name: "Update" }));

    await waitFor(() => {
      expect(mockedAction).toHaveBeenCalledWith(
        "project-1",
        "user-1",
        "MANAGER",
      );
    });

    await waitFor(() => {
      expect(refresh).toHaveBeenCalledOnce();
    });
  });

  it("displays the error returned by the Server Action", async () => {
    const user = userEvent.setup();

    mockedAction.mockResolvedValue({
      success: false,
      message: "You are not allowed to change this role.",
    });

    render(<UpdateProjectMemberRoleControl {...defaultProps} />);

    await user.selectOptions(
      screen.getByRole("combobox", { name: "Change role for Alex" }),
      "MANAGER",
    );

    await user.click(screen.getByRole("button", { name: "Update" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "You are not allowed to change this role.",
    );

    expect(refresh).not.toHaveBeenCalled();
  });

  it("displays a generic error when the Server Action throws", async () => {
    const user = userEvent.setup();

    mockedAction.mockRejectedValue(new Error("Database connection failed"));

    render(<UpdateProjectMemberRoleControl {...defaultProps} />);

    await user.selectOptions(
      screen.getByRole("combobox", { name: "Change role for Alex" }),
      "MANAGER",
    );

    await user.click(screen.getByRole("button", { name: "Update" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Something went wrong. Please try again.",
    );

    expect(refresh).not.toHaveBeenCalled();
  });
});
