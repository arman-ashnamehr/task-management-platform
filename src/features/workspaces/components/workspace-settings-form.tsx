"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

import { updateWorkspaceAction } from "@/features/workspaces/actions/update-workspace";

type WorkspaceSettingsFormProps = {
  workspaceId: string;
  initialName: string;
};

export function WorkspaceSettingsForm({
  workspaceId,
  initialName,
}: WorkspaceSettingsFormProps) {
  const router = useRouter();

  const [name, setName] = useState(initialName);
  const [message, setMessage] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<string[]>([]);

  //useTransition keeps the interface responsive while the Server Action runs.
  const [isPending, startTransition] = useTransition();

  function handleSubmit(event: React.SubmitEvent<HTMLFormElement>) {
    event.preventDefault();

    const formData = new FormData(event.currentTarget);

    setMessage(null);
    setFieldErrors([]);

    startTransition(async () => {
      const result = await updateWorkspaceAction(workspaceId, formData);

      if (!result.success) {
        setMessage(result.message);
        setFieldErrors(result.fieldErrors?.name ?? []);
        return;
      }

      setName(result.workspace.name);
      setMessage("Workspace settings updated successfully.");

      // Refresh Server Components that display workspace information.
      router.refresh();
    });
  }

  return (
    <form onSubmit={handleSubmit} className="max-w-lg space-y-5">
      <div className="space-y-2">
        <label
          htmlFor="workspace-name"
          className="block text-sm font-medium text-slate-200"
        >
          Workspace name
        </label>

        <input
          id="workspace-name"
          name="name"
          type="text"
          value={name}
          onChange={(event) => setName(event.target.value)}
          disabled={isPending}
          required
          minLength={2}
          maxLength={50}
          className="w-full rounded-md border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white outline-none focus:border-indigo-500 disabled:opacity-60"
        />

        {fieldErrors.map((error) => (
          <p key={error} className="text-sm text-red-400">
            {error}
          </p>
        ))}
      </div>

      {message && (
        <p
          role="status"
          className={`text-sm ${
            fieldErrors.length > 0 ? "text-red-400" : "text-emerald-400"
          }`}
        >
          {message}
        </p>
      )}

      <button
        type="submit"
        disabled={isPending || name.trim().length < 2}
        className="rounded-md bg-indigo-600 px-4 py-2 text-sm font-medium text-white transition hover:bg-indigo-500 disabled:cursor-not-allowed disabled:opacity-50"
      >
        {isPending ? "Saving..." : "Save changes"}
      </button>
    </form>
  );
}
