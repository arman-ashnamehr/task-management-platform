"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";

import {
  removeProjectMemberAction,
  type RemoveProjectMemberResult,
} from "@/features/projects/actions/remove-project-member";

type RemoveProjectMemberButtonProps = {
  projectId: string;
  userId: string;
  memberName: string;
};

export function RemoveProjectMemberButton({
  projectId,
  userId,
  memberName,
}: RemoveProjectMemberButtonProps) {
  const router = useRouter();

  const [result, setResult] = useState<RemoveProjectMemberResult | null>(null);

  const [isPending, startTransition] = useTransition();

  function handleRemove() {
    const confirmed = window.confirm(
      `Are you sure you want to remove ${memberName} from this project?`,
    );

    if (!confirmed) {
      return;
    }

    setResult(null);

    startTransition(async () => {
      try {
        const actionResult = await removeProjectMemberAction(projectId, userId);

        setResult(actionResult);

        if (actionResult.success) {
          router.refresh();
        }
      } catch {
        setResult({
          success: false,
          message: "Something went wrong. Please try again.",
        });
      }
    });
  }

  return (
    <div className="flex flex-col items-end gap-2">
      <button
        type="button"
        onClick={handleRemove}
        disabled={isPending}
        className="rounded-lg border border-red-500/30 px-3 py-1.5 text-sm font-medium text-red-400 transition hover:bg-red-500/10 disabled:cursor-not-allowed disabled:opacity-50"
      >
        {isPending ? "Removing..." : "Removde"}
      </button>
      {result?.success === false && (
        <p role="alert" className="max-w-58 text-right text-xs text-red-400">
          {result.message}
        </p>
      )}
    </div>
  );
}
