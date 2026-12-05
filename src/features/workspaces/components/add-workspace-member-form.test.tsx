import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useRouter } from "next/navigation";

import { addWorkspaceMemberAction } from "@/features/workspaces/actions/add-workspace-member";
import { AddWorkspaceMemberForm } from "./add-workspace-member-form";

vi.mock("next/navigation", () => ({
  useRouter: vi.fn(),
}));

vi.mock("@/features/workspaces/actions/add-workspace-member", () => ({
  addWorkspaceMemberAction: vi.fn(),
}));

const mockedAction = vi.mocked(addWorkspaceMemberAction);
const mockedUseRouter = vi.mocked(useRouter);

const refresh = vi.fn();

describe("AddWorkspaceMemberForm", () => {
  beforeEach(() => {
    vi.clearAllMocks();

    mockedUseRouter.mockReturnValue({
      refresh,
    } as unknown as ReturnType<typeof useRouter>);
  });

  it("renders the email field and MEMBER role for an admin", () => {
    render(
      <AddWorkspaceMemberForm
        workspaceId="workspace-1"
        canAssignAdmin={false}
      />,
    );

    expect(
      screen.getByRole("textbox", { name: "Email address" }),
    ).toBeInTheDocument();

    expect(screen.getByText("Member", { selector: "p" })).toBeInTheDocument();

    expect(screen.queryByRole("combobox")).not.toBeInTheDocument();
  });

  it("allows an owner to select ADMIN or MEMBER", () => {
    render(<AddWorkspaceMemberForm workspaceId="workspace-1" canAssignAdmin />);

    const roleSelect = screen.getByRole("combobox", {
      name: "Workspace role",
    });

    expect(roleSelect).toHaveValue("MEMBER");
    expect(screen.getByRole("option", { name: "Admin" })).toBeInTheDocument();
  });

  it("submits the form and refreshes after success", async () => {
    const user = userEvent.setup();

    mockedAction.mockResolvedValue({
      success: true,
      member: {
        id: "membership-1",
        userId: "user-2",
        role: "MEMBER",
        joinedAt: new Date(),
      },
    });

    render(<AddWorkspaceMemberForm workspaceId="workspace-1" canAssignAdmin />);

    await user.type(
      screen.getByRole("textbox", { name: "Email address" }),
      "alex@example.com",
    );

    await user.click(screen.getByRole("button", { name: "Add member" }));

    await waitFor(() => {
      expect(mockedAction).toHaveBeenCalledOnce();
    });

    const [formData, workspaceId] = mockedAction.mock.calls[0];

    expect(workspaceId).toBe("workspace-1");
    expect(formData.get("email")).toBe("alex@example.com");
    expect(formData.get("role")).toBe("MEMBER");

    expect(await screen.findByRole("status")).toHaveTextContent(
      "Workspace member added successfully.",
    );

    await waitFor(() => {
      expect(refresh).toHaveBeenCalledOnce();
    });
  });

  it("submits ADMIN when the owner selects that role", async () => {
    const user = userEvent.setup();

    mockedAction.mockResolvedValue({
      success: true,
      member: {
        id: "membership-2",
        userId: "user-3",
        role: "ADMIN",
        joinedAt: new Date(),
      },
    });

    render(<AddWorkspaceMemberForm workspaceId="workspace-1" canAssignAdmin />);

    await user.type(
      screen.getByRole("textbox", { name: "Email address" }),
      "admin@example.com",
    );

    await user.selectOptions(
      screen.getByRole("combobox", { name: "Workspace role" }),
      "ADMIN",
    );

    await user.click(screen.getByRole("button", { name: "Add member" }));

    await waitFor(() => {
      expect(mockedAction).toHaveBeenCalledOnce();
    });

    const [formData] = mockedAction.mock.calls[0];

    expect(formData.get("role")).toBe("ADMIN");
  });

  it("displays the Server Action error without refreshing", async () => {
    const user = userEvent.setup();

    mockedAction.mockResolvedValue({
      success: false,
      message: "No registered user was found with this email address.",
    });

    render(
      <AddWorkspaceMemberForm
        workspaceId="workspace-1"
        canAssignAdmin={false}
      />,
    );

    await user.type(
      screen.getByRole("textbox", { name: "Email address" }),
      "unknown@example.com",
    );

    await user.click(screen.getByRole("button", { name: "Add member" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "No registered user was found with this email address.",
    );

    expect(refresh).not.toHaveBeenCalled();
  });

  it("displays field validation errors", async () => {
    const user = userEvent.setup();

    mockedAction.mockResolvedValue({
      success: false,
      message: "Please correct the submitted information.",
      fieldErrors: {
        email: ["Please enter a valid email address."],
      },
    });

    render(
      <AddWorkspaceMemberForm
        workspaceId="workspace-1"
        canAssignAdmin={false}
      />,
    );

    await user.type(
      screen.getByRole("textbox", { name: "Email address" }),
      "invalid@example.com",
    );

    await user.click(screen.getByRole("button", { name: "Add member" }));

    expect(
      await screen.findByText("Please enter a valid email address."),
    ).toBeInTheDocument();
  });
});
