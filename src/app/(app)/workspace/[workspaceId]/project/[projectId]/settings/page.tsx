import Link from "next/link";
import { notFound, redirect } from "next/navigation";

import { ProjectSettingsForm } from "@/features/projects/components/project-settings-form";
import { getUserProject } from "@/features/projects/queries/get-user-project";
import { getSession } from "@/lib/auth/session";
import { DeleteProjectControl } from "@/features/projects/components/delete-project-control";

type ProjectSettingsPageProps = {
  params: Promise<{
    workspaceId: string;
    projectId: string;
  }>;
};

export default async function ProjectSettingsPage({
  params,
}: ProjectSettingsPageProps) {
  const session = await getSession();

  if (!session?.user) {
    redirect("/login");
  }

  const { workspaceId, projectId } = await params;

  const currentProject = await getUserProject({
    projectId,
    userId: session.user.id,
  });

  if (!currentProject || currentProject.workspaceId !== workspaceId) {
    notFound();
  }
  const canDelete =
    currentProject.workspaceRole === "OWNER" ||
    currentProject.workspaceRole === "ADMIN";

  const canEdit =
    currentProject.workspaceRole === "OWNER" ||
    currentProject.workspaceRole === "ADMIN" ||
    currentProject.projectRole === "MANAGER";

  return (
    <div className="mx-auto w-full max-w-3xl space-y-8">
      <div>
        <Link
          href={`/workspace/${workspaceId}/project/${projectId}`}
          className="text-sm text-slate-400 transition-colors hover:text-white"
        >
          ← Back to project
        </Link>

        <div className="mt-6">
          <h1 className="text-2xl font-semibold text-white">
            Project settings
          </h1>

          <p className="mt-2 text-sm text-slate-400">
            Manage your project name and description.
          </p>
        </div>
      </div>

      <section className="rounded-xl border border-slate-800 bg-slate-900/50 p-6">
        {canEdit ?
          <ProjectSettingsForm
            workspaceId={workspaceId}
            projectId={projectId}
            initialName={currentProject.name}
            initialDescription={currentProject.description}
          />
        : <div className="space-y-5">
            <div>
              <h2 className="text-sm font-medium text-slate-300">
                Project name
              </h2>
              <p className="mt-2 text-white">{currentProject.name}</p>
            </div>

            <div>
              <h2 className="text-sm font-medium text-slate-300">
                Description
              </h2>
              <p className="mt-2 whitespace-pre-wrap text-slate-300">
                {currentProject.description || "No description provided."}
              </p>
            </div>

            <p className="border-t border-slate-800 pt-4 text-sm text-slate-400">
              Only workspace owners, workspace admins, and project managers can
              edit project settings.
            </p>
          </div>
        }
      </section>
      {canDelete && (
        <DeleteProjectControl
          workspaceId={workspaceId}
          projectId={projectId}
          projectName={currentProject.name}
        />
      )}
    </div>
  );
}
