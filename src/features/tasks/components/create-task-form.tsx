"use client";

/**
     * Why this form is structured this way
        - z.input<typeof createTaskSchema> describes the raw values coming from the HTML controls; CreateTaskInput describes the validated, 
        transformed output.
        - zodResolver runs the same schema in the browser, but the Server Action still validates again. Client validation improves feedback; 
        it is not a security boundary.
        - The form converts the validated values back into FormData because the existing action accepts FormData.
        - formState.isSubmitting tracks the awaited submission. On success, we reset the form and call router.refresh() so the Server
         Component task list can fetch the newly created task.
        - The client only needs each assignee's userId, name, and email. Keep the form's TaskAssigneeOption limited to those three fields;
         don't serialize the query's extra role and image fields unnecessarily.
        */
import { useState } from "react";
import { useRouter } from "next/navigation";
import { zodResolver } from "@hookform/resolvers/zod";
import { useForm, type SubmitHandler } from "react-hook-form";
import type { z } from "zod";

import {
  createTaskAction,
  type CreateTaskResult,
} from "@/features/tasks/actions/create-task";
import { createTaskSchema, type CreateTaskInput } from "@/lib/validations/task";

type TaskAssigneeOption = {
  userId: string;
  name: string;
  email: string;
};

type CreateTaskFormProps = {
  projectId: string;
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

export function CreateTaskForm({ projectId, assignees }: CreateTaskFormProps) {
  const router = useRouter();
  const [successMessage, setSuccessMessage] = useState("");

  const {
    register,
    handleSubmit,
    reset,
    setError,
    clearErrors,
    formState: { errors, isSubmitting },
  } = useForm<z.input<typeof createTaskSchema>, unknown, CreateTaskInput>({
    resolver: zodResolver(createTaskSchema),
    mode: "onBlur",
    defaultValues: {
      title: "",
      description: "",
      status: "TODO",
      priority: "MEDIUM",
      assigneeId: "",
      dueDate: "",
    },
  });

  const onSubmit: SubmitHandler<CreateTaskInput> = async (values) => {
    clearErrors();
    setSuccessMessage("");

    const formData = new FormData();

    formData.set("title", values.title);
    formData.set("description", values.description ?? "");
    formData.set("status", values.status);
    formData.set("priority", values.priority);
    formData.set("assigneeId", values.assigneeId ?? "");
    formData.set("dueDate", values.dueDate?.toISOString().slice(0, 10) ?? "");

    try {
      const result: CreateTaskResult = await createTaskAction(
        formData,
        projectId,
      );

      if (!result.success) {
        const fieldErrors = result.fieldErrors;

        if (fieldErrors?.title?.[0]) {
          setError("title", {
            type: "server",
            message: fieldErrors.title[0],
          });
        }

        if (fieldErrors?.description?.[0]) {
          setError("description", {
            type: "server",
            message: fieldErrors.description[0],
          });
        }

        if (fieldErrors?.status?.[0]) {
          setError("status", {
            type: "server",
            message: fieldErrors.status[0],
          });
        }

        if (fieldErrors?.priority?.[0]) {
          setError("priority", {
            type: "server",
            message: fieldErrors.priority[0],
          });
        }

        if (fieldErrors?.assigneeId?.[0]) {
          setError("assigneeId", {
            type: "server",
            message: fieldErrors.assigneeId[0],
          });
        }

        if (fieldErrors?.dueDate?.[0]) {
          setError("dueDate", {
            type: "server",
            message: fieldErrors.dueDate[0],
          });
        }

        const hasFieldErrors = Object.values(fieldErrors ?? {}).some(
          (messages) => messages && messages.length > 0,
        );

        if (!hasFieldErrors) {
          setError("root.server", {
            type: "server",
            message: result.message,
          });
        }

        return;
      }

      reset();
      setSuccessMessage("Task created successfully.");
      router.refresh();
    } catch {
      setError("root.server", {
        type: "server",
        message: "We couldn't create the task. Please try again.",
      });
    }
  };

  return (
    <form onSubmit={handleSubmit(onSubmit)} className="space-y-5" noValidate>
      <div className="space-y-2">
        <label
          htmlFor="task-title"
          className="block text-sm font-medium text-slate-200"
        >
          Task title
        </label>

        <input
          id="task-title"
          type="text"
          maxLength={120}
          placeholder="e.g. Implement user authentication"
          disabled={isSubmitting}
          aria-invalid={Boolean(errors.title)}
          aria-describedby={errors.title ? "task-title-error" : undefined}
          className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white outline-none
          transition placeholder:text-slate-500 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 disabled:opacity-50"
          {...register("title")}
        />

        {errors.title?.message && (
          <p id="task-title-error" className="text-sm text-red-400">
            {errors.title.message}
          </p>
        )}
      </div>

      <div className="space-y-2">
        <label
          htmlFor="task-description"
          className="block text-sm font-medium text-slate-200"
        >
          Description
          <span className="ml-1 font-normal text-slate-500">(optional)</span>
        </label>

        <textarea
          id="task-description"
          rows={3}
          maxLength={2000}
          placeholder="Add more details about this task..."
          disabled={isSubmitting}
          aria-invalid={Boolean(errors.description)}
          aria-describedby={
            errors.description ? "task-description-error" : undefined
          }
          className="w-full resize-y rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white outline-none transition placeholder:text-slate-500 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 disabled:opacity-50"
          {...register("description")}
        />

        {errors.description?.message && (
          <p id="task-description-error" className="text-sm text-red-400">
            {errors.description.message}
          </p>
        )}
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-2">
          <label
            htmlFor="task-status"
            className="block text-sm font-medium text-slate-200"
          >
            Status
          </label>

          <select
            id="task-status"
            disabled={isSubmitting}
            aria-invalid={Boolean(errors.status)}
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
          <label
            htmlFor="task-priority"
            className="block text-sm font-medium text-slate-200"
          >
            Priority
          </label>

          <select
            id="task-priority"
            disabled={isSubmitting}
            aria-invalid={Boolean(errors.priority)}
            className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white outline-none focus:border-indigo-500 disabled:opacity-50"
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
          <label
            htmlFor="task-assignee"
            className="block text-sm font-medium text-slate-200"
          >
            Assignee
            <span className="ml-1 font-normal text-slate-500">(optional)</span>
          </label>

          <select
            id="task-assignee"
            disabled={isSubmitting}
            aria-invalid={Boolean(errors.assigneeId)}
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
          <label
            htmlFor="task-due-date"
            className="block text-sm font-medium text-slate-200"
          >
            Due date
            <span className="ml-1 font-normal text-slate-500">(optional)</span>
          </label>

          <input
            id="task-due-date"
            type="date"
            disabled={isSubmitting}
            aria-invalid={Boolean(errors.dueDate)}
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

      {successMessage && (
        <p role="status" className="text-sm text-emerald-400">
          {successMessage}
        </p>
      )}

      <button
        type="submit"
        disabled={isSubmitting}
        className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white transition hover:bg-indigo-500 disabled:cursor-not-allowed disabled:opacity-50"
      >
        {isSubmitting ? "Creating task..." : "Create task"}
      </button>
    </form>
  );
}
