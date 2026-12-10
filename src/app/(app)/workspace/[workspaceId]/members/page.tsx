import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";

import { getWorkspaceMembers } from "@/features/workspaces/queries/get-workspace-members";
import { getUserWorkspace } from "@/features/workspaces/queries/get-user-workspace";
import { getSession } from "@/lib/auth/session";
import { AddWorkspaceMemberForm } from "@/features/workspaces/components/add-workspace-member-form";
import { UpdateWorkspaceMemberRoleControl } from "@/features/workspaces/components/update-workspace-member-role-control";
import { RemoveWorkspaceMemberControl } from "@/features/workspaces/components/remove-workspace-member-control";
import { LeaveWorkspaceControl } from "@/features/workspaces/components/leave-workspace-control";

export const metadata: Metadata = {
  title: "Workspace Members",
};

type WorkspaceMembersPageProps = {
  params: Promise<{
    workspaceId: string;
  }>;
};

export default async function WorkspaceMembersPage({
  params,
}: WorkspaceMembersPageProps) {
  const session = await getSession();

  if (!session) {
    redirect("/login");
  }

  const { workspaceId } = await params;

  // Both queries independently verify workspace access.
  const [currentWorkspace, members] = await Promise.all([
    getUserWorkspace({
      workspaceId,
      userId: session.user.id,
    }),
    getWorkspaceMembers({
      workspaceId,
      userId: session.user.id,
    }),
  ]);

  if (!currentWorkspace || !members) {
    notFound();
  }
  const ownerCount = members.filter((member) => member.role === "OWNER").length;
  return (
    <section className="space-y-6">
      <div>
        <Link
          href={`/workspace/${workspaceId}`}
          className="text-sm text-slate-400 transition hover:text-white"
        >
          ← Back to workspace
        </Link>

        <div className="mt-5">
          <p className="text-sm text-slate-400">{currentWorkspace.name}</p>

          <h1 className="mt-2 text-3xl font-bold text-white">
            Workspace Members
          </h1>
          <div className="flex justify-end">
            <LeaveWorkspaceControl
              workspaceId={workspaceId}
              currentRole={currentWorkspace.role}
              ownerCount={ownerCount}
            />
          </div>
          <p className="mt-2 text-sm text-slate-400">
            Manage the people who have access to this workspace.
          </p>
        </div>
      </div>
      {(currentWorkspace.role === "OWNER" ||
        currentWorkspace.role === "ADMIN") && (
        <div className="rounded-xl border border-slate-800 bg-slate-900/50 p-6">
          <div className="mb-5">
            <h2 className="font-semibold text-white">Add a workspace member</h2>

            <p className="mt-1 text-sm text-slate-400">
              Add someone who already has a TaskFlow account using their email
              address.
            </p>
          </div>

          <AddWorkspaceMemberForm
            workspaceId={workspaceId}
            canAssignAdmin={currentWorkspace.role === "OWNER"}
          />
        </div>
      )}
      <div className="rounded-xl border border-slate-800 bg-slate-900/50 p-6">
        <div className="mb-5 flex items-center justify-between">
          <h2 className="font-semibold text-white">Members</h2>

          <span className="text-sm text-slate-400">
            {members.length} {members.length === 1 ? "member" : "members"}
          </span>
        </div>

        {members.length === 0 ?
          <div className="rounded-lg border border-dashed border-slate-700 p-8 text-center">
            <p className="font-medium text-white">No workspace members found</p>
          </div>
        : <div className="divide-y divide-slate-800">
            {members.map((member) => (
              <div
                key={member.id}
                className="flex items-center justify-between gap-4 py-4"
              >
                <div className="min-w-0">
                  <p className="truncate font-medium text-white">
                    {member.name}
                    {member.userId === session.user.id && (
                      <span className="ml-2 text-xs text-slate-400">(You)</span>
                    )}
                  </p>

                  <p className="truncate text-sm text-slate-400">
                    {member.email}
                  </p>

                  <p className="mt-1 text-xs text-slate-500">
                    Joined{" "}
                    {member.joinedAt.toLocaleDateString("en-US", {
                      year: "numeric",
                      month: "short",
                      day: "numeric",
                    })}
                  </p>
                </div>

                {(
                  currentWorkspace.role === "OWNER" &&
                  member.userId !== session.user.id &&
                  member.role !== "OWNER"
                ) ?
                  <UpdateWorkspaceMemberRoleControl
                    key={`${member.userId}-${member.role}`}
                    workspaceId={workspaceId}
                    targetUserId={member.userId}
                    memberName={member.name}
                    currentRole={member.role}
                  />
                : <span
                    className={
                      member.role === "OWNER" ?
                        "rounded-full bg-amber-500/10 px-3 py-1 text-xs font-medium text-amber-400"
                      : member.role === "ADMIN" ?
                        "rounded-full bg-blue-500/10 px-3 py-1 text-xs font-medium text-blue-400"
                      : "rounded-full bg-slate-700 px-3 py-1 text-xs font-medium text-slate-300"

                    }
                  >
                    {member.role}
                  </span>
                }
                {member.userId !== session.user.id &&
                  ((currentWorkspace.role === "OWNER" &&
                    (member.role !== "OWNER" || ownerCount > 1)) ||
                    (currentWorkspace.role === "ADMIN" &&
                      member.role === "MEMBER")) && (
                    <RemoveWorkspaceMemberControl
                      workspaceId={workspaceId}
                      targetUserId={member.userId}
                      memberName={member.name}
                    />
                  )}
              </div>
            ))}
          </div>
        }
      </div>
    </section>
  );
}
