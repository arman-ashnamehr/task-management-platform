"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";

import { deleteTaskAction } from "@/features/tasks/actions/delete-task";

type DeleteTaskControlProps = {
  workspaceId: string;
  projectId: string;
  taskId: string;
  taskTitle: string;
};

export function DeleteTaskControl({
  workspaceId,
  projectId,
  taskId,
  taskTitle,
}: DeleteTaskControlProps) {
  const router = useRouter();

  const [isConfirming, setIsConfirming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  function handleDelete() {
    setError(null);

    startTransition(async () => {
      try {
        const result = await deleteTaskAction(workspaceId, projectId, taskId);

        if (!result.success) {
          setError(result.error);
          return;
        }

        setIsConfirming(false);

        // Refresh the Server Component data.
        router.refresh();
      } catch {
        setError("We couldn't delete the task. Please try again.");
      }
    });
  }

  function handleCancel() {
    setIsConfirming(false);
    setError(null);
  }

  if (!isConfirming) {
    return (
      <button
        type="button"
        onClick={() => setIsConfirming(true)}
        className="rounded-md border border-red-900/70 px-3 py-1.5 text-xs font-medium text-red-400 transition hover:bg-red-950/50 hover:text-red-300"
      >
        Delete
      </button>
    );
  }

  return (
    <div className="space-y-2 rounded-lg border border-red-900/70 bg-red-950/20 p-3">
      <p className="text-sm text-slate-200">
        Delete <span className="font-semibold">{taskTitle}</span>?
      </p>

      <p className="text-xs text-slate-400">
        This action is permanent and cannot be undone.
      </p>

      {error && (
        <p role="alert" className="text-sm text-red-400">
          {error}
        </p>
      )}

      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={handleDelete}
          disabled={isPending}
          className="rounded-md bg-red-600 px-3 py-1.5 text-xs font-medium text-white transition hover:bg-red-500 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {isPending ? "Deleting..." : "Confirm delete"}
        </button>

        <button
          type="button"
          onClick={handleCancel}
          disabled={isPending}
          className="rounded-md border border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-300 transition hover:bg-slate-800 disabled:opacity-50"
        >
          Cancel
        </button>
      </div>
    </div>
  );
}
