"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { zodResolver } from "@hookform/resolvers/zod";
import { useForm, type SubmitHandler } from "react-hook-form";
import type { z } from "zod";

import { updateTaskAction } from "@/features/tasks/actions/update-task";
import { updateTaskSchema, type UpdateTaskInput } from "@/lib/validations/task";

type TaskAssigneeOption = {
  userId: string;
  name: string;
  email: string;
};

type EditableTask = {
  id: string;
  title: string;
  description: string | null;
  status: "TODO" | "IN_PROGRESS" | "IN_REVIEW" | "DONE";
  priority: "LOW" | "MEDIUM" | "HIGH" | "URGENT";
  assigneeId: string | null;
  dueDate: Date | null;
};

type EditTaskFormProps = {
  workspaceId: string;
  projectId: string;
  task: EditableTask;
  assignees: TaskAssigneeOption[];
};

const statusOptions = [
  { value: "TODO", label: "To do" },
  { value: "IN_PROGRESS", label: "In progress" },
  { value: "IN_REVIEW", label: "In review" },
  { value: "DONE", label: "Done" },
] as const;

const priorityOptions = [
  { value: "LOW", label: "Low" },
  { value: "MEDIUM", label: "Medium" },
  { value: "HIGH", label: "High" },
  { value: "URGENT", label: "Urgent" },
] as const;

export function EditTaskForm({
  workspaceId,
  projectId,
  task,
  assignees,
}: EditTaskFormProps) {
  const router = useRouter();
  const [isEditing, setIsEditing] = useState(false);

  const {
    register,
    handleSubmit,
    reset,
    setError,
    clearErrors,
    formState: { errors, isSubmitting },
  } = useForm<z.input<typeof updateTaskSchema>, unknown, UpdateTaskInput>({
    resolver: zodResolver(updateTaskSchema),
    mode: "onBlur",
    //initializes the form from the existing task. We don't need an effect to synchronize it.
    defaultValues: {
      title: task.title,
      description: task.description ?? "",
      status: task.status,
      priority: task.priority,
      assigneeId: task.assigneeId ?? "",
      dueDate: task.dueDate?.toISOString().slice(0, 10) ?? "",
    },
  });

  const onSubmit: SubmitHandler<UpdateTaskInput> = async (values) => {
    clearErrors();

    const formData = new FormData();

    formData.set("title", values.title);
    formData.set("description", values.description ?? "");
    formData.set("status", values.status);
    formData.set("priority", values.priority);
    formData.set("assigneeId", values.assigneeId ?? "");
    formData.set("dueDate", values.dueDate?.toISOString().slice(0, 10) ?? "");

    try {
      const result = await updateTaskAction(
        workspaceId,
        projectId,
        task.id,
        formData,
      );

      if (!result.success) {
        setError("root.server", {
          type: "server",
          message: result.error,
        });
        return;
      }

      setIsEditing(false);
      router.refresh();
    } catch {
      setError("root.server", {
        type: "server",
        message: "We couldn't update the task. Please try again.",
      });
    }
  };

  function handleCancel() {
    reset();
    clearErrors();
    setIsEditing(false);
  }

  if (!isEditing) {
    return (
      <button
        type="button"
        onClick={() => setIsEditing(true)}
        className="rounded-md border border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-300 transition hover:bg-slate-800 hover:text-white"
      >
        Edit task
      </button>
    );
  }

  return (
    <form
      onSubmit={handleSubmit(onSubmit)}
      className="mt-4 space-y-4 rounded-lg border border-slate-700 bg-slate-950/60 p-4"
      noValidate
    >
      <div className="space-y-2">
        <label className="block text-sm font-medium text-slate-200">
          Task title
        </label>
        <input
          type="text"
          maxLength={120}
          disabled={isSubmitting}
          aria-invalid={Boolean(errors.title)}
          className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white outline-none focus:border-indigo-500 disabled:opacity-50"
          {...register("title")}
        />
        {errors.title?.message && (
          <p className="text-sm text-red-400">{errors.title.message}</p>
        )}
      </div>

      <div className="space-y-2">
        <label className="block text-sm font-medium text-slate-200">
          Description
        </label>
        <textarea
          rows={3}
          maxLength={2000}
          disabled={isSubmitting}
          aria-invalid={Boolean(errors.description)}
          className="w-full resize-y rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white outline-none focus:border-indigo-500 disabled:opacity-50"
          {...register("description")}
        />
        {errors.description?.message && (
          <p className="text-sm text-red-400">{errors.description.message}</p>
        )}
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-2">
          <label className="block text-sm font-medium text-slate-200">
            Status
          </label>
          <select
            disabled={isSubmitting}
            className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white outline-none focus:border-indigo-500 disabled:opacity-50"
            {...register("status")}
          >
            {statusOptions.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
          {errors.status?.message && (
            <p className="text-sm text-red-400">{errors.status.message}</p>
          )}
        </div>

        <div className="space-y-2">
          <label className="block text-sm font-medium text-slate-200">
            Priority
          </label>
          <select
            disabled={isSubmitting}
            className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white 
            outline-none focus:border-indigo-500 disabled:opacity-50"
            {...register("priority")}
          >
            {priorityOptions.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
          {errors.priority?.message && (
            <p className="text-sm text-red-400">{errors.priority.message}</p>
          )}
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-2">
          <label className="block text-sm font-medium text-slate-200">
            Assignee
          </label>
          <select
            disabled={isSubmitting}
            className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white outline-none focus:border-indigo-500 disabled:opacity-50"
            {...register("assigneeId")}
          >
            <option value="">Unassigned</option>
            {assignees.map((assignee) => (
              <option key={assignee.userId} value={assignee.userId}>
                {assignee.name} ({assignee.email})
              </option>
            ))}
          </select>
          {errors.assigneeId?.message && (
            <p className="text-sm text-red-400">{errors.assigneeId.message}</p>
          )}
        </div>

        <div className="space-y-2">
          <label className="block text-sm font-medium text-slate-200">
            Due date
          </label>
          <input
            type="date"
            disabled={isSubmitting}
            className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white outline-none focus:border-indigo-500 disabled:opacity-50"
            {...register("dueDate")}
          />
          {errors.dueDate?.message && (
            <p className="text-sm text-red-400">{errors.dueDate.message}</p>
          )}
        </div>
      </div>

      {errors.root?.server?.message && (
        <p role="alert" className="text-sm text-red-400">
          {errors.root.server.message}
        </p>
      )}

      <div className="flex flex-wrap gap-2">
        <button
          type="submit"
          disabled={isSubmitting}
          className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white transition hover:bg-indigo-500 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {isSubmitting ? "Saving..." : "Save changes"}
        </button>

        <button
          type="button"
          disabled={isSubmitting}
          onClick={handleCancel}
          className="rounded-lg border border-slate-700 px-4 py-2 text-sm font-medium text-slate-300 transition hover:bg-slate-800 disabled:opacity-50"
        >
          Cancel
        </button>
      </div>
    </form>
  );
}
