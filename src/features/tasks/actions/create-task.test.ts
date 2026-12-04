import { beforeEach, describe, expect, it, vi } from "vitest";

import { createTaskAction } from "./create-task";

import { projectMember, task } from "@/lib/db/schema";

// Keep the mock functions available to the vi.mock factories.
const {
  mockGetSession,
  mockGetUserProject,
  mockTransaction,
  mockSelect,
  mockFrom,
  mockWhere,
  mockLimit,
  mockInsert,
  mockProjectMemberValues,
  mockProjectMemberOnConflictDoNothing,
  mockTaskValues,
  mockTaskReturning,
} = vi.hoisted(() => ({
  mockGetSession: vi.fn(),
  mockGetUserProject: vi.fn(),
  mockTransaction: vi.fn(),
  mockSelect: vi.fn(),
  mockFrom: vi.fn(),
  mockWhere: vi.fn(),
  mockLimit: vi.fn(),
  mockInsert: vi.fn(),
  mockProjectMemberValues: vi.fn(),
  mockProjectMemberOnConflictDoNothing: vi.fn(),
  mockTaskValues: vi.fn(),
  mockTaskReturning: vi.fn(),
}));

vi.mock("@/lib/auth/session", () => ({
  getSession: mockGetSession,
}));

vi.mock("@/features/projects/queries/get-user-project", () => ({
  getUserProject: mockGetUserProject,
}));

vi.mock("@/lib/db", () => ({
  db: {
    transaction: mockTransaction,
  },
}));

const PROJECT_ID = "11111111-1111-4111-8111-111111111111";
const WORKSPACE_ID = "22222222-2222-4222-8222-222222222222";
const USER_ID = "33333333-3333-4333-8333-333333333333";
const ASSIGNEE_ID = "44444444-4444-4444-8444-444444444444";

const session = {
  user: {
    id: USER_ID,
  },
};

const currentProject = {
  workspaceId: WORKSPACE_ID,
};

const createdTask = {
  id: "55555555-5555-4555-8555-555555555555",
  projectId: PROJECT_ID,
  title: "Implement task creation",
  description: null,
  status: "TODO" as const,
  priority: "MEDIUM" as const,
  assigneeId: null,
  dueDate: null,
};

// Drizzle query-builder mocks.
const selectBuilder = {
  from: mockFrom,
  where: mockWhere,
  limit: mockLimit,
};

const projectMemberInsertBuilder = {
  values: mockProjectMemberValues,
  onConflictDoNothing: mockProjectMemberOnConflictDoNothing,
};

const taskInsertBuilder = {
  values: mockTaskValues,
  returning: mockTaskReturning,
};

const transaction = {
  select: mockSelect,
  insert: mockInsert,
};

function createFormData(overrides?: Record<string, string>) {
  const formData = new FormData();

  formData.set("title", "Implement task creation");

  for (const [key, value] of Object.entries(overrides ?? {})) {
    formData.set(key, value);
  }

  return formData;
}

describe("createTaskAction", () => {
  beforeEach(() => {
    vi.clearAllMocks();

    mockGetSession.mockResolvedValue(session);
    mockGetUserProject.mockResolvedValue(currentProject);

    mockTransaction.mockImplementation(
      async (callback: (tx: typeof transaction) => Promise<unknown>) =>
        callback(transaction),
    );

    mockSelect.mockReturnValue(selectBuilder);
    mockFrom.mockReturnValue(selectBuilder);
    mockWhere.mockReturnValue(selectBuilder);

    mockInsert.mockImplementation((tableName) => {
      if (tableName === projectMember) {
        return projectMemberInsertBuilder;
      }

      return taskInsertBuilder;
    });

    mockProjectMemberValues.mockReturnValue(projectMemberInsertBuilder);
    mockProjectMemberOnConflictDoNothing.mockResolvedValue(undefined);

    mockTaskValues.mockReturnValue(taskInsertBuilder);
    mockTaskReturning.mockResolvedValue([createdTask]);
  });

  describe("authentication and input validation", () => {
    it("returns an error when the user is not authenticated", async () => {
      mockGetSession.mockResolvedValue(null);

      const result = await createTaskAction(createFormData(), PROJECT_ID);

      expect(result).toEqual({
        success: false,
        message: "You must be signed in to create a task.",
      });

      expect(mockGetUserProject).not.toHaveBeenCalled();
      expect(mockTransaction).not.toHaveBeenCalled();
    });

    it("rejects an invalid project ID", async () => {
      const result = await createTaskAction(
        createFormData(),
        "invalid-project-id",
      );

      expect(result).toEqual({
        success: false,
        message: "Invalid project.",
      });

      expect(mockGetUserProject).not.toHaveBeenCalled();
      expect(mockTransaction).not.toHaveBeenCalled();
    });

    it("returns validation errors when the task title is invalid", async () => {
      const formData = new FormData();
      formData.set("title", " ");

      const result = await createTaskAction(formData, PROJECT_ID);

      expect(result.success).toBe(false);

      if (!result.success) {
        expect(result.message).toBe("Please correct the task details.");
        expect(result.fieldErrors?.title).toBeDefined();
        expect(result.fieldErrors?.title?.length).toBeGreaterThan(0);
      }

      expect(mockGetUserProject).not.toHaveBeenCalled();
      expect(mockTransaction).not.toHaveBeenCalled();
    });
  });

  describe("project access", () => {
    it("returns an error when the user cannot access the project", async () => {
      mockGetUserProject.mockResolvedValue(null);

      const result = await createTaskAction(createFormData(), PROJECT_ID);

      expect(result).toEqual({
        success: false,
        message: "Project not found.",
      });

      expect(mockGetUserProject).toHaveBeenCalledWith({
        projectId: PROJECT_ID,
        userId: USER_ID,
      });

      expect(mockTransaction).not.toHaveBeenCalled();
    });
  });

  describe("task creation", () => {
    it("creates a task without an assignee", async () => {
      const result = await createTaskAction(createFormData(), PROJECT_ID);

      expect(result).toEqual({
        success: true,
        task: createdTask,
      });

      expect(mockTransaction).toHaveBeenCalledOnce();
      expect(mockSelect).not.toHaveBeenCalled();

      expect(mockInsert).toHaveBeenCalledWith(task);

      expect(mockTaskValues).toHaveBeenCalledWith(
        expect.objectContaining({
          projectId: PROJECT_ID,
          title: "Implement task creation",
          description: null,
          status: "TODO",
          priority: "MEDIUM",
          assigneeId: null,
          createdById: USER_ID,
          dueDate: null,
        }),
      );
    });

    it("creates a task assigned to an existing project member", async () => {
      const assignedTask = {
        ...createdTask,
        assigneeId: ASSIGNEE_ID,
      };

      mockLimit
        .mockResolvedValueOnce([{ role: "MEMBER" }])
        .mockResolvedValueOnce([{ id: "project-member-id" }]);

      mockTaskReturning.mockResolvedValue([assignedTask]);

      const result = await createTaskAction(
        createFormData({ assigneeId: ASSIGNEE_ID }),
        PROJECT_ID,
      );

      expect(result).toEqual({
        success: true,
        task: assignedTask,
      });

      expect(mockSelect).toHaveBeenCalledTimes(2);
      expect(mockInsert).toHaveBeenCalledWith(task);
      expect(mockProjectMemberValues).not.toHaveBeenCalled();

      expect(mockTaskValues).toHaveBeenCalledWith(
        expect.objectContaining({
          assigneeId: ASSIGNEE_ID,
        }),
      );
    });

    it("rejects an assignee who is not a workspace member", async () => {
      mockLimit.mockResolvedValueOnce([]);

      const result = await createTaskAction(
        createFormData({ assigneeId: ASSIGNEE_ID }),
        PROJECT_ID,
      );

      expect(result).toEqual({
        success: false,
        message: "The selected assignee is not a workspace member.",
      });

      expect(mockTaskValues).not.toHaveBeenCalled();
      expect(mockInsert).not.toHaveBeenCalled();
    });

    it("rejects a regular workspace member who is not a project member", async () => {
      mockLimit
        .mockResolvedValueOnce([{ role: "MEMBER" }])
        .mockResolvedValueOnce([]);

      const result = await createTaskAction(
        createFormData({ assigneeId: ASSIGNEE_ID }),
        PROJECT_ID,
      );

      expect(result).toEqual({
        success: false,
        message: "The selected assignee is not a member of this project.",
      });

      expect(mockTaskValues).not.toHaveBeenCalled();
      expect(mockInsert).not.toHaveBeenCalled();
    });

    it.each(["OWNER", "ADMIN"] as const)(
      "creates an explicit project membership when assigning a workspace %s",
      async (workspaceRole) => {
        mockLimit.mockResolvedValueOnce([{ role: workspaceRole }]);

        const assignedTask = {
          ...createdTask,
          assigneeId: ASSIGNEE_ID,
        };

        mockTaskReturning.mockResolvedValue([assignedTask]);

        const result = await createTaskAction(
          createFormData({ assigneeId: ASSIGNEE_ID }),
          PROJECT_ID,
        );

        expect(result).toEqual({
          success: true,
          task: assignedTask,
        });

        expect(mockInsert).toHaveBeenNthCalledWith(1, projectMember);

        expect(mockProjectMemberValues).toHaveBeenCalledWith({
          projectId: PROJECT_ID,
          workspaceId: WORKSPACE_ID,
          userId: ASSIGNEE_ID,
          role: "MEMBER",
        });

        expect(mockProjectMemberOnConflictDoNothing).toHaveBeenCalledWith({
          target: [projectMember.projectId, projectMember.userId],
        });

        expect(mockInsert).toHaveBeenNthCalledWith(2, task);
      },
    );

    it("returns a generic error when task insertion returns no record", async () => {
      mockTaskReturning.mockResolvedValue([]);

      const result = await createTaskAction(createFormData(), PROJECT_ID);

      expect(result).toEqual({
        success: false,
        message: "We couldn't create the task. Please try again.",
      });
    });

    it("returns a generic error when the transaction throws", async () => {
      mockTransaction.mockRejectedValue(new Error("Database error"));

      const result = await createTaskAction(createFormData(), PROJECT_ID);

      expect(result).toEqual({
        success: false,
        message: "We couldn't create the task. Please try again.",
      });
    });
  });

  it("uses the authenticated user's ID as the task creator", async () => {
    await createTaskAction(createFormData(), PROJECT_ID);

    expect(mockTaskValues).toHaveBeenCalledWith(
      expect.objectContaining({
        createdById: USER_ID,
      }),
    );
  });
});
