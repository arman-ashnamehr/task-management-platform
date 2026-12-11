import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";

import { AddProjectMemberForm } from "@/features/projects/components/add-project-member-form";
import { ProjectMembersList } from "@/features/projects/components/project-members-list";
import { getAvailableProjectMembers } from "@/features/projects/queries/get-available-project-members";
import { getProjectMembers } from "@/features/projects/queries/get-project-members";
import { getUserProject } from "@/features/projects/queries/get-user-project";

import { CreateTaskForm } from "@/features/tasks/components/create-task-form";
import { ProjectTasksList } from "@/features/tasks/components/project-tasks-list";
import { getProjectTaskAssignees } from "@/features/tasks/queries/get-project-task-assignees";
import { getProjectTasks } from "@/features/tasks/queries/get-project-tasks";

import { getSession } from "@/lib/auth/session";

export const metadata: Metadata = {
  title: "Project",
};

type ProjectPageProps = {
  params: Promise<{
    workspaceId: string;
    projectId: string;
  }>;
};

export default async function ProjectPage({ params }: ProjectPageProps) {
  const session = await getSession();

  if (!session) {
    redirect("/login");
  }

  const { workspaceId, projectId } = await params;

  // These queries are independent, so start them concurrently.
  const [currentProject, members, availableMembers, tasks, taskAssignees] =
    await Promise.all([
      getUserProject({
        projectId,
        userId: session.user.id,
      }),
      getProjectMembers({
        projectId,
        userId: session.user.id,
      }),
      getAvailableProjectMembers({
        projectId,
        userId: session.user.id,
      }),
      getProjectTasks({
        projectId,
        userId: session.user.id,
      }),
      getProjectTaskAssignees({
        projectId,
        userId: session.user.id,
      }),
    ]);

  if (!currentProject || tasks === null) {
    notFound();
  }

  // Prevent a valid project from being accessed through the wrong workspace URL.
  if (currentProject.workspaceId !== workspaceId) {
    notFound();
  }
  const canEditProject =
    currentProject.workspaceRole === "OWNER" ||
    currentProject.workspaceRole === "ADMIN" ||
    currentProject.projectRole === "MANAGER";
  const isWorkspaceAdmin =
    currentProject.workspaceRole === "OWNER" ||
    currentProject.workspaceRole === "ADMIN";

  const canManageMembers =
    isWorkspaceAdmin || currentProject.projectRole === "MANAGER";

  const accessRole =
    isWorkspaceAdmin ?
      `Workspace ${currentProject.workspaceRole}`
    : `Project ${currentProject.projectRole}`;
  const canEditAnyTask =
    isWorkspaceAdmin || currentProject.projectRole === "MANAGER";
  return (
    <section className="space-y-8">
      <div className="">
        <Link
          href={`/workspace/${workspaceId}`}
          className="text-sm text-slate-400 transition hover:text-white"
        >
          ← Back to workspace
        </Link>

        <div className="flex justify-between items-center mt-5">
          <div>
            <p className="text-sm text-slate-400">Project</p>

            <h1 className="mt-2 text-3xl font-bold text-white">
              {currentProject.name}
            </h1>

            <p className="mt-2 text-sm text-slate-400">
              {currentProject.description || "No description provided."}
            </p>
          </div>
          {canEditProject && (
            <Link
              href={`/workspace/${workspaceId}/project/${projectId}/settings`}
              className="rounded-md border border-slate-700 px-4 py-2 text-sm font-medium text-slate-200 transition-colors hover:bg-slate-800"
            >
              Project settings
            </Link>
          )}
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="rounded-xl border border-slate-800 bg-slate-900/50 p-5">
          <p className="text-sm text-slate-400">Your access</p>
          <p className="mt-2 font-semibold text-white">{accessRole}</p>
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-900/50 p-5">
          <p className="text-sm text-slate-400">Created</p>
          <p className="mt-2 font-semibold text-white">
            {currentProject.createdAt.toLocaleDateString("en-US", {
              year: "numeric",
              month: "short",
              day: "numeric",
            })}
          </p>
        </div>
      </div>

      {/* Task management */}
      <section className="space-y-6">
        <div>
          <h2 className="text-xl font-semibold text-white">Tasks</h2>

          <p className="mt-1 text-sm text-slate-400">
            Create tasks and track the work in this project.
          </p>
        </div>

        <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(20rem,0.8fr)]">
          <div className="rounded-xl border border-slate-800 bg-slate-900/50 p-6">
            <h3 className="mb-2 font-semibold text-white">Project tasks</h3>

            <ProjectTasksList
              tasks={tasks}
              workspaceId={workspaceId}
              projectId={projectId}
              assignees={taskAssignees.map(({ userId, name, email }) => ({
                userId,
                name,
                email,
              }))}
              canEditAnyTask={canEditAnyTask}
              currentUserId={session.user.id}
            />
          </div>

          <div className="rounded-xl border border-slate-800 bg-slate-900/50 p-6">
            <h3 className="mb-2 font-semibold text-white">Create a task</h3>

            <p className="mb-5 text-sm text-slate-400">
              Add a task and optionally assign it to a project member.
            </p>

            <CreateTaskForm
              projectId={projectId}
              assignees={taskAssignees.map(({ userId, name, email }) => ({
                userId,
                name,
                email,
              }))}
            />
          </div>
        </div>
      </section>

      {/* Project membership management */}
      <section className="space-y-6">
        <div>
          <h2 className="text-xl font-semibold text-white">Project Members</h2>

          <p className="mt-1 text-sm text-slate-400">
            Manage the people who can access this project.
          </p>
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-900/50 p-6">
          <h3 className="mb-4 font-medium text-white">Current Members</h3>

          <ProjectMembersList
            projectId={projectId}
            members={members}
            canManageMembers={canManageMembers}
            canRemoveManagers={isWorkspaceAdmin}
            canChangeRoles={isWorkspaceAdmin}
          />
        </div>

        {canManageMembers && (
          <div className="rounded-xl border border-slate-800 bg-slate-900/50 p-6">
            <h3 className="mb-4 font-medium text-white">Add a Member</h3>

            <AddProjectMemberForm
              projectId={projectId}
              availableMembers={availableMembers.map(
                ({ userId, name, email }) => ({
                  userId,
                  name,
                  email,
                }),
              )}
              canAssignManager={isWorkspaceAdmin}
            />
          </div>
        )}
      </section>
    </section>
  );
}
