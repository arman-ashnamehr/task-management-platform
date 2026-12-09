"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";

import { removeWorkspaceMemberAction } from "@/features/workspaces/actions/remove-workspace-member";

type RemoveWorkspaceMemberControlProps = {
  workspaceId: string;
  targetUserId: string;
  memberName: string;
};

export function RemoveWorkspaceMemberControl({
  workspaceId,
  targetUserId,
  memberName,
}: RemoveWorkspaceMemberControlProps) {
  const router = useRouter();

  const [isConfirming, setIsConfirming] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [isPending, startTransition] = useTransition();

  function handleCancel() {
    setIsConfirming(false);
    setError(null);
  }

  function handleRemove() {
    if (isPending) return;

    setError(null);

    startTransition(async () => {
      try {
        const result = await removeWorkspaceMemberAction(
          workspaceId,
          targetUserId,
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
      {!isConfirming ?
        <button
          type="button"
          onClick={() => {
            setError(null);
            setIsConfirming(true);
          }}
          disabled={isPending}
          aria-label={`Remove ${memberName} from workspace`}
          className="rounded-md border border-red-500/30 px-3 py-2 text-sm font-medium text-red-400 transition hover:bg-red-500/10 disabled:cursor-not-allowed disabled:opacity-50"
        >
          Remove
        </button>
      : <div className="flex flex-col items-end gap-2">
          <p className="max-w-xs text-right text-sm text-slate-300">
            Remove {memberName} from this workspace? Any tasks assigned to them
            in this workspace will become unassigned.
          </p>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleCancel}
              disabled={isPending}
              className="rounded-md border border-slate-700 px-3 py-2 text-sm text-slate-300 transition hover:bg-slate-800 disabled:opacity-50"
            >
              Cancel
            </button>

            <button
              type="button"
              onClick={handleRemove}
              disabled={isPending}
              className="rounded-md bg-red-600 px-3 py-2 text-sm font-medium text-white transition hover:bg-red-500 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {isPending ? "Removing..." : "Confirm removal"}
            </button>
          </div>
        </div>
      }

      {error && (
        <p role="alert" className="max-w-xs text-right text-sm text-red-400">
          {error}
        </p>
      )}
    </div>
  );
}
