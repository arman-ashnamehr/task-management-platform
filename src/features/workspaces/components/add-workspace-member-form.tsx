"use client";

import { useActionState, useEffect } from "react";
import { useRouter } from "next/navigation";

import {
  addWorkspaceMemberAction,
  type AddWorkspaceMemberResult,
} from "@/features/workspaces/actions/add-workspace-member";

type AddWorkspaceMemberFormProps = {
  workspaceId: string;
  canAssignAdmin: boolean;
};

const initialState: AddWorkspaceMemberResult = {
  success: false,
  message: "",
};

export function AddWorkspaceMemberForm({
  workspaceId,
  canAssignAdmin,
}: AddWorkspaceMemberFormProps) {
  const router = useRouter();

  const [state, formAction, isPending] = useActionState(
    async (
      _previousState: AddWorkspaceMemberResult,
      formData: FormData,
    ): Promise<AddWorkspaceMemberResult> => {
      return addWorkspaceMemberAction(formData, workspaceId);
    },
    initialState,
  );

  useEffect(() => {
    if (state.success) {
      router.refresh();
    }
  }, [state, router]);

  return (
    <form action={formAction} className="space-y-4">
      <div className="space-y-2">
        <label
          htmlFor="workspace-member-email"
          className="block text-sm font-medium text-slate-200"
        >
          Email address
        </label>

        <input
          id="workspace-member-email"
          name="email"
          type="email"
          placeholder="colleague@example.com"
          autoComplete="email"
          required
          disabled={isPending}
          className="w-full rounded-lg border border-slate-700 bg-slate-900 px-4 py-3 text-sm text-white outline-none transition placeholder:text-slate-500 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 disabled:opacity-50"
        />

        {state.success === false && state.fieldErrors?.email && (
          <ul className="space-y-1 text-sm text-red-400">
            {state.fieldErrors.email.map((error, index) => (
              <li key={`${error}-${index}`}>{error}</li>
            ))}
          </ul>
        )}
      </div>

      <div className="space-y-2">
        <label
          htmlFor="workspace-member-role"
          className="block text-sm font-medium text-slate-200"
        >
          Workspace role
        </label>

        {canAssignAdmin ?
          <select
            id="workspace-member-role"
            name="role"
            defaultValue="MEMBER"
            disabled={isPending}
            className="w-full rounded-lg border border-slate-700 bg-slate-900 px-4 py-3 text-sm text-white outline-none transition focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 disabled:opacity-50"
          >
            <option value="MEMBER">Member</option>
            <option value="ADMIN">Admin</option>
          </select>
        : <>
            <input type="hidden" name="role" value="MEMBER" />
            <p className="rounded-lg border border-slate-700 bg-slate-900 px-4 py-3 text-sm text-slate-300">
              Member
            </p>
          </>
        }

        {state.success === false && state.fieldErrors?.role && (
          <ul className="space-y-1 text-sm text-red-400">
            {state.fieldErrors.role.map((error, index) => (
              <li key={`${error}-${index}`}>{error}</li>
            ))}
          </ul>
        )}
      </div>

      {state.success === false && state.message && (
        <p role="alert" className="text-sm text-red-400">
          {state.message}
        </p>
      )}

      {state.success && (
        <p role="status" className="text-sm text-emerald-400">
          Workspace member added successfully.
        </p>
      )}

      <button
        type="submit"
        disabled={isPending}
        className="inline-flex items-center justify-center rounded-lg bg-indigo-600 px-4 py-3 text-sm font-medium text-white transition hover:bg-indigo-500 disabled:cursor-not-allowed disabled:opacity-50"
      >
        {isPending ? "Adding member..." : "Add member"}
      </button>
    </form>
  );
}
