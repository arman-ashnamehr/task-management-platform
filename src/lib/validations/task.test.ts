import { describe, expect, it } from "vitest";

import { createTaskSchema } from "./task";

describe("createTaskSchema", () => {
  it("accepts a valid task with only a title", () => {
    const result = createTaskSchema.safeParse({
      title: "Implement dashboard",
    });

    expect(result.success).toBe(true);

    if (result.success) {
      expect(result.data.status).toBe("TODO");
      expect(result.data.priority).toBe("MEDIUM");
    }
  });

  it("trims the task title", () => {
    const result = createTaskSchema.safeParse({
      title: "  Implement dashboard  ",
    });

    expect(result.success).toBe(true);

    if (result.success) {
      expect(result.data.title).toBe("Implement dashboard");
    }
  });

  it("rejects a title shorter than two characters", () => {
    const result = createTaskSchema.safeParse({
      title: "A",
    });

    expect(result.success).toBe(false);
  });

  it("rejects a title longer than 120 characters", () => {
    const result = createTaskSchema.safeParse({
      title: "A".repeat(121),
    });

    expect(result.success).toBe(false);
  });

  it("normalizes an empty description to undefined", () => {
    const result = createTaskSchema.safeParse({
      title: "Implement dashboard",
      description: "   ",
    });

    expect(result.success).toBe(true);

    if (result.success) {
      expect(result.data.description).toBeUndefined();
    }
  });

  it("rejects a description longer than 2000 characters", () => {
    const result = createTaskSchema.safeParse({
      title: "Implement dashboard",
      description: "A".repeat(2001),
    });

    expect(result.success).toBe(false);
  });

  it("rejects an unsupported task status", () => {
    const result = createTaskSchema.safeParse({
      title: "Implement dashboard",
      status: "CANCELLED",
    });

    expect(result.success).toBe(false);
  });

  it("rejects an unsupported task priority", () => {
    const result = createTaskSchema.safeParse({
      title: "Implement dashboard",
      priority: "CRITICAL",
    });

    expect(result.success).toBe(false);
  });

  it("normalizes an empty assignee to undefined", () => {
    const result = createTaskSchema.safeParse({
      title: "Implement dashboard",
      assigneeId: "",
    });

    expect(result.success).toBe(true);

    if (result.success) {
      expect(result.data.assigneeId).toBeUndefined();
    }
  });

  it("converts a valid due date string to a Date", () => {
    const result = createTaskSchema.safeParse({
      title: "Implement dashboard",
      dueDate: "2026-12-04",
    });

    expect(result.success).toBe(true);

    if (result.success) {
      expect(result.data.dueDate).toBeInstanceOf(Date);
      expect(result.data.dueDate?.toISOString()).toBe(
        "2026-12-04T00:00:00.000Z",
      );
    }
  });

  it("rejects an impossible calendar date", () => {
    const result = createTaskSchema.safeParse({
      title: "Implement dashboard",
      dueDate: "2026-02-31",
    });

    expect(result.success).toBe(false);
  });

  it("normalizes an empty due date to undefined", () => {
    const result = createTaskSchema.safeParse({
      title: "Implement dashboard",
      dueDate: "",
    });

    expect(result.success).toBe(true);

    if (result.success) {
      expect(result.data.dueDate).toBeUndefined();
    }
  });
});
