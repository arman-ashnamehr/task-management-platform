"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";

import { deleteProjectAction } from "@/features/projects/actions/delete-project";

type DeleteProjectControlProps = {
  workspaceId: string;
  projectId: string;
  projectName: string;
};

export function DeleteProjectControl({
  workspaceId,
  projectId,
  projectName,
}: DeleteProjectControlProps) {
  const router = useRouter();

  const [confirmationName, setConfirmationName] = useState("");
  const [error, setError] = useState<string | null>(null);

  //useTransition prevents repeated submissions while the Server Action is running.
  const [isPending, startTransition] = useTransition();

  const canDelete = confirmationName === projectName && !isPending;

  function handleDelete() {
    if (!canDelete) {
      return;
    }

    setError(null);

    startTransition(async () => {
      const result = await deleteProjectAction(workspaceId, projectId);

      if (!result.success) {
        setError(result.message);
        return;
      }
      //takes the user back to the workspace and prevents the deleted project's page from remaining as the previous browser-history entry.
      router.replace(`/workspace/${workspaceId}`);
    });
  }

  return (
    <section className="rounded-lg border border-red-900/60 p-6">
      <div className="space-y-2">
        <h2 className="text-lg font-semibold text-red-400">Danger Zone</h2>

        <p className="text-sm text-slate-400">
          Permanently delete this project and all its tasks and project
          memberships. This action cannot be undone. Workspace members and their
          accounts will not be deleted.
        </p>
      </div>

      <div className="mt-6 space-y-3">
        <label
          htmlFor="project-name-confirmation"
          className="block text-sm font-medium text-slate-200"
        >
          Type <span className="font-semibold">{projectName}</span> to confirm
          deletion.
        </label>

        <input
          id="project-name-confirmation"
          type="text"
          value={confirmationName}
          onChange={(event) => setConfirmationName(event.target.value)}
          autoComplete="off"
          spellCheck={false}
          disabled={isPending}
          className="w-full rounded-md border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 outline-none focus:border-red-500 focus:ring-1 focus:ring-red-500 disabled:opacity-50"
        />

        {error && (
          <p role="alert" className="text-sm text-red-400">
            {error}
          </p>
        )}

        <button
          type="button"
          onClick={handleDelete}
          disabled={!canDelete}
          className="rounded-md bg-red-600 px-4 py-2 text-sm font-medium text-white transition hover:bg-red-700 disabled:cursor-not-allowed disabled:opacity-40"
        >
          {isPending ? "Deleting project..." : "Delete project"}
        </button>
      </div>
    </section>
  );
}
