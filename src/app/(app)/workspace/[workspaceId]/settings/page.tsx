import Link from "next/link";
import { notFound, redirect } from "next/navigation";

import { WorkspaceSettingsForm } from "@/features/workspaces/components/workspace-settings-form";
import { getSession } from "@/lib/auth/session";
import { getUserWorkspace } from "@/features/workspaces/queries/get-user-workspace";
import { DeleteWorkspaceControl } from "@/features/workspaces/components/delete-workspace-control";

type WorkspaceSettingsPageProps = {
  params: Promise<{
    workspaceId: string;
  }>;
};

export default async function WorkspaceSettingsPage({
  params,
}: WorkspaceSettingsPageProps) {
  const { workspaceId } = await params;

  const session = await getSession();

  if (!session) {
    redirect("/login");
  }

  const currentWorkspace = await getUserWorkspace({
    workspaceId,
    userId: session.user.id,
  });

  if (!currentWorkspace) {
    notFound();
  }

  const canEdit =
    currentWorkspace.role === "OWNER" || currentWorkspace.role === "ADMIN";

  return (
    <main className="mx-auto w-full max-w-4xl space-y-8 p-6">
      <div className="space-y-2">
        <Link
          href={`/workspace/${workspaceId}`}
          className="text-sm text-slate-400 transition hover:text-white"
        >
          ← Back to workspace
        </Link>

        <div>
          <h1 className="text-2xl font-semibold text-white">
            Workspace settings
          </h1>
          <p className="mt-1 text-sm text-slate-400">
            Manage your workspace information.
          </p>
        </div>
      </div>

      <section className="space-y-6 rounded-lg border border-slate-800 bg-slate-900/40 p-6">
        <div>
          <h2 className="text-lg font-medium text-white">
            General information
          </h2>
          <p className="mt-1 text-sm text-slate-400">
            View and manage your workspace details.
          </p>
        </div>

        <div className="space-y-2">
          <p className="text-sm font-medium text-slate-300">Workspace slug</p>
          <p className="text-sm text-slate-400">{currentWorkspace.slug}</p>
          <p className="text-xs text-slate-500">
            The slug is permanent and cannot be changed.
          </p>
        </div>

        {canEdit ?
          <WorkspaceSettingsForm
            workspaceId={workspaceId}
            initialName={currentWorkspace.name}
          />
        : <div className="space-y-2">
            <p className="text-sm font-medium text-slate-300">Workspace name</p>
            <p className="text-sm text-white">{currentWorkspace.name}</p>
            <p className="text-xs text-slate-500">
              Only workspace owners and administrators can change settings.
            </p>
          </div>
        }
      </section>
      {currentWorkspace.role === "OWNER" && (
        <section className="space-y-6 rounded-lg border border-red-900/60 bg-red-950/10 p-6">
          <div>
            <h2 className="text-lg font-medium text-red-400">Danger zone</h2>

            <p className="mt-1 text-sm text-slate-400">
              Permanently delete this workspace and all of its associated data.
            </p>
          </div>

          <div className="space-y-2">
            <p className="text-sm font-medium text-white">
              Delete this workspace
            </p>

            <p className="text-sm text-slate-400">
              This action permanently deletes the workspace, its projects,
              tasks, and memberships. This cannot be undone. Other users&apos;
              accounts will not be deleted.
            </p>
          </div>

          <DeleteWorkspaceControl
            workspaceId={workspaceId}
            workspaceName={currentWorkspace.name}
          />
        </section>
      )}
    </main>
  );
}
