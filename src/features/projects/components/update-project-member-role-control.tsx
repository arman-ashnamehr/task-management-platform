"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";

import { updateProjectMemberRoleAction } from "@/features/projects/actions/update-project-member-role";

type ProjectRole = "MANAGER" | "MEMBER";

type UpdateProjectMemberRoleControlProps = {
  projectId: string;
  userId: string;
  memberName: string;
  currentRole: ProjectRole;
};

export function UpdateProjectMemberRoleControl({
  projectId,
  userId,
  memberName,
  currentRole,
}: UpdateProjectMemberRoleControlProps) {
  const router = useRouter();

  const [requestedRole, setRequestedRole] = useState<ProjectRole>(currentRole);

  const [error, setError] = useState<string | null>(null);

  const [isPending, startTransition] = useTransition();

  const hasRoleChanged = requestedRole !== currentRole;

  function handleUpdateRole() {
    if (!hasRoleChanged) return;

    setError(null);

    startTransition(async () => {
      try {
        const result = await updateProjectMemberRoleAction(
          projectId,
          userId,
          requestedRole,
        );

        if (!result.success) {
          setError(result.message);
          return;
        }

        router.refresh();
      } catch {
        setError("Something went wrong. Please try again.");
      }
    });
  }

  return (
    <div className="flex flex-col items-end gap-2">
      <div className="flex items-center gap-2">
        <select
          aria-label={`Change role for ${memberName}`}
          value={requestedRole}
          onChange={(event) =>
            setRequestedRole(event.target.value as ProjectRole)
          }
          disabled={isPending}
          className="rounded-md border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-slate-200"
        >
          <option value="MEMBER">Member</option>
          <option value="MANAGER">Manager</option>
        </select>

        <button
          type="button"
          onClick={handleUpdateRole}
          disabled={!hasRoleChanged || isPending}
          className="rounded-md bg-indigo-600 px-3 py-2 text-sm font-medium text-white transition hover:bg-indigo-500 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {isPending ? "Updating..." : "Update"}
        </button>
      </div>

      {error && (
        <p role="alert" className="text-sm text-red-400">
          {error}
        </p>
      )}
    </div>
  );
}
