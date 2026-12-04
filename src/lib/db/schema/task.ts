import {
  foreignKey,
  index,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";

import { user } from "./auth";
import { project } from "./project";
import { projectMember } from "./project-member";

export const taskStatusEnum = pgEnum("task_status", [
  "TODO",
  "IN_PROGRESS",
  "IN_REVIEW",
  "DONE",
]);

export const taskPriorityEnum = pgEnum("task_priority", [
  "LOW",
  "MEDIUM",
  "HIGH",
  "URGENT",
]);

export const task = pgTable(
  "task",
  {
    id: uuid("id").defaultRandom().primaryKey(),

    projectId: uuid("project_id")
      .notNull()
      .references(() => project.id, { onDelete: "cascade" }),

    title: text("title").notNull(),

    description: text("description"),

    status: taskStatusEnum("status").notNull().default("TODO"),

    priority: taskPriorityEnum("priority").notNull().default("MEDIUM"),

    assigneeId: text("assignee_id"),

    createdById: text("created_by_id")
      .notNull()
      .references(() => user.id, { onDelete: "restrict" }),

    dueDate: timestamp("due_date", {
      withTimezone: true,
      mode: "date",
    }),

    createdAt: timestamp("created_at").defaultNow().notNull(),

    updatedAt: timestamp("updated_at")
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (table) => [
    foreignKey({
      columns: [table.projectId, table.assigneeId],
      foreignColumns: [projectMember.projectId, projectMember.userId],
      name: "task_project_assignee_fk",
    }),

    index("task_project_created_at_idx").on(table.projectId, table.createdAt),

    index("task_project_status_idx").on(table.projectId, table.status),

    index("task_assignee_id_idx").on(table.assigneeId),
  ],
);
