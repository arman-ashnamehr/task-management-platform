"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

import { deleteWorkspaceAction } from "@/features/workspaces/actions/delete-workspace";

type DeleteWorkspaceControlProps = {
  workspaceId: string;
  workspaceName: string;
};

export function DeleteWorkspaceControl({
  workspaceId,
  workspaceName,
}: DeleteWorkspaceControlProps) {
  const router = useRouter();

  const [confirmation, setConfirmation] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  const canDelete = confirmation === workspaceName && !isPending;

  function handleDelete() {
    if (!canDelete) {
      return;
    }

    setMessage(null);

    startTransition(async () => {
      try {
        const result = await deleteWorkspaceAction(workspaceId);

        if (!result.success) {
          setMessage(result.message);
          return;
        }

        // The workspace no longer exists, so return to the dashboard.
        router.replace("/dashboard");
        router.refresh();
      } catch {
        setMessage("Something went wrong. Please try again.");
      }
    });
  }

  return (
    <div className="max-w-lg space-y-5">
      <div className="space-y-2">
        <label
          htmlFor="delete-workspace-confirmation"
          className="block text-sm font-medium text-slate-200"
        >
          Type <span className="font-semibold">{workspaceName}</span> to confirm
        </label>

        <input
          id="delete-workspace-confirmation"
          type="text"
          value={confirmation}
          onChange={(event) => setConfirmation(event.target.value)}
          disabled={isPending}
          autoComplete="off"
          spellCheck={false}
          placeholder="Enter workspace name"
          className="w-full rounded-md border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white outline-none focus:border-red-500 disabled:opacity-60"
        />
      </div>

      {message && (
        <p role="alert" className="text-sm text-red-400">
          {message}
        </p>
      )}

      <button
        type="button"
        onClick={handleDelete}
        disabled={!canDelete}
        className="rounded-md bg-red-600 px-4 py-2 text-sm font-medium text-white transition hover:bg-red-500 disabled:cursor-not-allowed disabled:opacity-40"
      >
        {isPending ? "Deleting workspace..." : "Delete workspace permanently"}
      </button>
    </div>
  );
}
