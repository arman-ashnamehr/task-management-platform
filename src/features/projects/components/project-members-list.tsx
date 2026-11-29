import type { getProjectMembers } from "@/features/projects/queries/get-project-members";

type ProjectMembers = Awaited<ReturnType<typeof getProjectMembers>>;

type ProjectMembersListProps = {
  members: ProjectMembers;
};

export function ProjectMembersList({ members }: ProjectMembersListProps) {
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
      {members.map((member) => (
        <div
          key={member.id}
          className="flex items-center justify-between gap-4 py-4"
        >
          <div className="min-w-0">
            <p className="truncate font-medium text-white">{member.name}</p>

            <p className="truncate text-sm text-slate-400">{member.email}</p>
          </div>

          <span
            className={
              member.role === "MANAGER" ?
                "rounded-full bg-blue-500/10 px-3 py-1 text-xs font-medium text-blue-400"
              : "rounded-full bg-slate-700 px-3 py-1 text-xs font-medium text-slate-300"
            }
          >
            {member.role}
          </span>
        </div>
      ))}
    </div>
  );
}
