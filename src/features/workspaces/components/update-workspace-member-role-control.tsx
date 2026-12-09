"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";

import { updateWorkspaceMemberRoleAction } from "@/features/workspaces/actions/update-workspace-member-role";

type WorkspaceNonOwnerRole = "ADMIN" | "MEMBER";

type UpdateWorkspaceMemberRoleControlProps = {
  workspaceId: string;
  targetUserId: string;
  memberName: string;
  currentRole: WorkspaceNonOwnerRole;
};

export function UpdateWorkspaceMemberRoleControl({
  workspaceId,
  targetUserId,
  memberName,
  currentRole,
}: UpdateWorkspaceMemberRoleControlProps) {
  const router = useRouter();

  const [requestedRole, setRequestedRole] =
    useState<WorkspaceNonOwnerRole>(currentRole);

  const [error, setError] = useState<string | null>(null);

  const [isPending, startTransition] = useTransition();

  const hasRoleChanged = requestedRole !== currentRole;

  // Keep the local selection synchronized with refreshed server data.
  useEffect(() => {
    setRequestedRole(currentRole);
  }, [currentRole]);

  function handleUpdateRole() {
    if (!hasRoleChanged || isPending) return;

    setError(null);

    startTransition(async () => {
      try {
        const result = await updateWorkspaceMemberRoleAction(
          workspaceId,
          targetUserId,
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
          onChange={(event) => {
            setRequestedRole(event.target.value as WorkspaceNonOwnerRole);
            setError(null);
          }}
          disabled={isPending}
          className="rounded-md border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-slate-200 disabled:opacity-50"
        >
          <option value="MEMBER">Member</option>
          <option value="ADMIN">Admin</option>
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
