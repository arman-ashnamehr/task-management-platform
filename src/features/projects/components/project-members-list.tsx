import type { getProjectMembers } from "@/features/projects/queries/get-project-members";
import { RemoveProjectMemberButton } from "./remove-project-member-button";
import { UpdateProjectMemberRoleControl } from "./update-project-member-role-control";

type ProjectMembers = Awaited<ReturnType<typeof getProjectMembers>>;

type ProjectMembersListProps = {
  projectId: string;
  members: ProjectMembers;
  canManageMembers: boolean;
  canRemoveManagers: boolean;
  canChangeRoles: boolean;
};

export function ProjectMembersList({
  projectId,
  members,
  canManageMembers,
  canRemoveManagers,
  canChangeRoles,
}: ProjectMembersListProps) {
  if (members.length === 0) {
    return (
      <div className="rounded-lg border border-dashed border-slate-700 p-8 text-center">
        <p className="font-medium text-white">No project members yet</p>

        <p className="mt-2 text-sm text-slate-400">
          Add workspace members to collaborate on this project.
        </p>
      </div>
    );
  }

  return (
    <div className="divide-y divide-slate-800">
      {members.map((member) => {
        const canRemoveMember =
          canManageMembers && (canRemoveManagers || member.role === "MEMBER");

        return (
          <div
            key={member.id}
            className="flex items-center justify-between gap-4 py-4"
          >
            <div className="min-w-0">
              <p className="truncate font-medium text-white">{member.name}</p>

              <p className="truncate text-sm text-slate-400">{member.email}</p>
            </div>

            <div className="flex shrink-0 items-center gap-3">
              <span
                className={
                  member.role === "MANAGER" ?
                    "rounded-full bg-blue-500/10 px-3 py-1 text-xs font-medium text-blue-400"
                  : "rounded-full bg-slate-700 px-3 py-1 text-xs font-medium text-slate-300"
                }
              >
                {member.role}
              </span>

              {canRemoveMember && (
                <RemoveProjectMemberButton
                  projectId={projectId}
                  userId={member.userId}
                  memberName={member.name}
                />
              )}
              {canChangeRoles && (
                <UpdateProjectMemberRoleControl
                  key={`${member.id}-${member.role}`}
                  projectId={projectId}
                  userId={member.userId}
                  memberName={member.name}
                  currentRole={member.role}
                />
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}
