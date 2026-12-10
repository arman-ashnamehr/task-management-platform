"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";

import { leaveWorkspaceAction } from "@/features/workspaces/actions/leave-workspace";

type LeaveWorkspaceControlProps = {
  workspaceId: string;
  currentRole: "OWNER" | "ADMIN" | "MEMBER";
  ownerCount: number;
};

export function LeaveWorkspaceControl({
  workspaceId,
  currentRole,
  ownerCount,
}: LeaveWorkspaceControlProps) {
  const router = useRouter();

  const [isConfirming, setIsConfirming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  const isLastOwner = currentRole === "OWNER" && ownerCount <= 1;

  function handleCancel() {
    setIsConfirming(false);
    setError(null);
  }

  function handleLeave() {
    if (isPending) return;

    setError(null);

    startTransition(async () => {
      try {
        const result = await leaveWorkspaceAction(workspaceId);

        if (!result.success) {
          setError(result.message);
          return;
        }

        router.replace("/dashboard");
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
          className="rounded-md border border-red-500/30 px-3 py-2 text-sm font-medium text-red-400 transition hover:bg-red-500/10 disabled:cursor-not-allowed disabled:opacity-50"
        >
          Leave workspace
        </button>
      : <div className="max-w-sm space-y-3 rounded-lg border border-slate-700 bg-slate-900 p-4">
          <p className="text-sm text-slate-200">
            Are you sure you want to leave this workspace?
          </p>

          <p className="text-sm text-slate-400">
            Your project memberships will be removed, and tasks assigned to you
            in this workspace will become unassigned.
          </p>

          {isLastOwner && (
            <p className="text-sm text-amber-400">
              You are the only workspace owner. Transfer ownership before
              leaving.
            </p>
          )}

          <div className="flex justify-end gap-2">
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
              onClick={handleLeave}
              disabled={isPending || isLastOwner}
              className="rounded-md bg-red-600 px-3 py-2 text-sm font-medium text-white transition hover:bg-red-500 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {isPending ? "Leaving..." : "Confirm"}
            </button>
          </div>
        </div>
      }

      {error && (
        <p role="alert" className="max-w-sm text-right text-sm text-red-400">
          {error}
        </p>
      )}
    </div>
  );
}
