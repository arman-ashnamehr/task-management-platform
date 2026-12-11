"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";

import { updateProjectAction } from "@/features/projects/actions/update-project";

type ProjectSettingsFormProps = {
  workspaceId: string;
  projectId: string;
  initialName: string;
  initialDescription: string | null;
};

export function ProjectSettingsForm({
  workspaceId,
  projectId,
  initialName,
  initialDescription,
}: ProjectSettingsFormProps) {
  const router = useRouter();

  const [isPending, startTransition] = useTransition();
  const [message, setMessage] = useState("");
  const [nameError, setNameError] = useState("");
  const [descriptionError, setDescriptionError] = useState("");

  function handleSubmit(event: React.SubmitEvent<HTMLFormElement>) {
    event.preventDefault();

    const formData = new FormData(event.currentTarget);

    setMessage("");
    setNameError("");
    setDescriptionError("");

    startTransition(async () => {
      try {
        const result = await updateProjectAction(
          workspaceId,
          projectId,
          formData,
        );

        if (!result.success) {
          if ("errors" in result) {
            setNameError(
              result.errors?.find((error) => error.path[0] === "name")
                ?.message ?? "",
            );

            setDescriptionError(
              result.errors?.find((error) => error.path[0] === "description")
                ?.message ?? "",
            );
          }

          setMessage(result.message);
          return;
        }

        setMessage("Project settings updated successfully.");
        router.refresh();
      } catch {
        setMessage("Something went wrong. Please try again.");
      }
    });
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-6">
      <div className="space-y-2">
        <label
          htmlFor="project-name"
          className="block text-sm font-medium text-slate-200"
        >
          Project name
        </label>

        <input
          id="project-name"
          name="name"
          type="text"
          required
          minLength={2}
          maxLength={100}
          defaultValue={initialName}
          disabled={isPending}
          aria-invalid={Boolean(nameError)}
          aria-describedby={nameError ? "project-name-error" : undefined}
          className="w-full rounded-md border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white outline-none focus:border-indigo-500 disabled:opacity-50"
        />

        {nameError && (
          <p id="project-name-error" className="text-sm text-red-400">
            {nameError}
          </p>
        )}

        <p className="text-xs text-slate-400">Between 2 and 100 characters.</p>
      </div>

      <div className="space-y-2">
        <label
          htmlFor="project-description"
          className="block text-sm font-medium text-slate-200"
        >
          Description
        </label>

        <textarea
          id="project-description"
          name="description"
          rows={4}
          maxLength={500}
          defaultValue={initialDescription ?? ""}
          disabled={isPending}
          aria-invalid={Boolean(descriptionError)}
          aria-describedby={
            descriptionError ? "project-description-error" : undefined
          }
          className="w-full resize-y rounded-md border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white outline-none focus:border-indigo-500 disabled:opacity-50"
          placeholder="Describe what this project is about..."
        />

        {descriptionError && (
          <p id="project-description-error" className="text-sm text-red-400">
            {descriptionError}
          </p>
        )}

        <p className="text-xs text-slate-400">
          Optional. Maximum 500 characters.
        </p>
      </div>

      {message && (
        <p
          role="status"
          aria-live="polite"
          className={`text-sm ${
            message.includes("successfully") ? "text-emerald-400" : (
              "text-red-400"
            )
          }`}
        >
          {message}
        </p>
      )}

      <button
        type="submit"
        disabled={isPending}
        className="rounded-md bg-indigo-600 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-indigo-500 disabled:cursor-not-allowed disabled:opacity-50"
      >
        {isPending ? "Saving..." : "Save changes"}
      </button>
    </form>
  );
}
