"use client";

import { useActionState, useEffect } from "react";
import { useRouter } from "next/navigation";

import {
  addProjectMemberAction,
  type AddProjectMemberResult,
} from "@/features/projects/actions/add-project-member";

type AvailableMember = {
  userId: string;
  name: string;
  email: string;
};

type AddProjectMemberFormProps = {
  projectId: string;
  availableMembers: AvailableMember[];
  canAssignManager: boolean;
};

const initialState: AddProjectMemberResult = {
  success: false,
  message: "",
};

export function AddProjectMemberForm({
  projectId,
  availableMembers,
  canAssignManager,
}: AddProjectMemberFormProps) {
  const router = useRouter();

  const action = async (
    _previousState: AddProjectMemberResult,
    formData: FormData,
  ): Promise<AddProjectMemberResult> => {
    return addProjectMemberAction(formData, projectId);
  };

  const [state, formAction, isPending] = useActionState(action, initialState);

  useEffect(() => {
    if (state.success) {
      router.refresh();
    }
  }, [state, router]);

  if (availableMembers.length === 0) {
    return (
      <p className="text-sm text-slate-400">
        There are no available workspace members to add.
      </p>
    );
  }

  return (
    <form action={formAction} className="space-y-4">
      <div className="space-y-2">
        <label
          htmlFor="userId"
          className="block text-sm font-medium text-slate-200"
        >
          Workspace member
        </label>

        <select
          id="userId"
          name="userId"
          required
          disabled={isPending}
          defaultValue=""
          className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white"
        >
          <option value="" disabled>
            Select a member
          </option>

          {availableMembers.map((member) => (
            <option key={member.userId} value={member.userId}>
              {member.name} ({member.email})
            </option>
          ))}
        </select>

        {state.success === false &&
          state.fieldErrors?.userId?.map((error) => (
            <p key={error} className="text-sm text-red-400">
              {error}
            </p>
          ))}
      </div>

      <div className="space-y-2">
        <label
          htmlFor="role"
          className="block text-sm font-medium text-slate-200"
        >
          Project role
        </label>

        <select
          id="role"
          name="role"
          required
          disabled={isPending}
          defaultValue="MEMBER"
          className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white"
        >
          <option value="MEMBER">Member</option>

          {canAssignManager && <option value="MANAGER">Manager</option>}
        </select>

        {state.success === false &&
          state.fieldErrors?.role?.map((error) => (
            <p key={error} className="text-sm text-red-400">
              {error}
            </p>
          ))}
      </div>

      {!state.success && state.message && (
        <p role="alert" className="text-sm text-red-400">
          {state.message}
        </p>
      )}

      <button
        type="submit"
        disabled={isPending}
        className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white transition hover:bg-blue-500 disabled:cursor-not-allowed disabled:opacity-50"
      >
        {isPending ? "Adding member..." : "Add member"}
      </button>
    </form>
  );
}
