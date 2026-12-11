import { z } from "zod";

export const taskStatusSchema = z.enum([
  "TODO",
  "IN_PROGRESS",
  "IN_REVIEW",
  "DONE",
]);

export const taskPrioritySchema = z.enum(["LOW", "MEDIUM", "HIGH", "URGENT"]);

//Our preprocessing function normalizes the input before Zod validates it.
const optionalDescriptionSchema = z.preprocess((value) => {
  if (typeof value === "string" && value.trim() === "") {
    return undefined;
  }

  return value;
}, z.string().trim().max(2000, "Description cannot exceed 2000 characters.").optional());

const optionalAssigneeSchema = z.preprocess((value) => {
  if (typeof value === "string" && value.trim() === "") {
    return undefined;
  }

  return value;
}, z.string().trim().min(1, "Invalid assignee.").max(255, "Assignee ID cannot exceed 255 characters.").optional());

const optionalDueDateSchema = z.preprocess(
  (value) => {
    if (value === "" || value === null || value === undefined) {
      return undefined;
    }

    if (typeof value !== "string") {
      return value;
    }

    if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
      return value;
    }

    const date = new Date(`${value}T00:00:00.000Z`);

    // Reject impossible calendar dates such as February 31.
    if (
      Number.isNaN(date.getTime()) ||
      date.toISOString().slice(0, 10) !== value
    ) {
      return value;
    }

    return date;
  },
  z
    .date({
      error: "Please enter a valid due date.",
    })
    .optional(),
);

export const createTaskSchema = z.object({
  title: z
    .string()
    .trim()
    .min(2, "Task title must be at least 2 characters.")
    .max(120, "Task title cannot exceed 120 characters."),

  description: optionalDescriptionSchema,

  status: taskStatusSchema.default("TODO"),

  priority: taskPrioritySchema.default("MEDIUM"),

  assigneeId: optionalAssigneeSchema,

  dueDate: optionalDueDateSchema,
});

export type CreateTaskInput = z.infer<typeof createTaskSchema>;

// Task updates use the same validation rules as task creation.
// Keeping one source of truth prevents the two workflows
// from accepting different task data.
export const updateTaskSchema = createTaskSchema;

export type UpdateTaskInput = z.infer<typeof updateTaskSchema>;
