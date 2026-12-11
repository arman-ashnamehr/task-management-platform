import { getProjectTasks } from "@/features/tasks/queries/get-project-tasks";
import { TaskListItem } from "./task-list-item";

type ProjectTasks = NonNullable<Awaited<ReturnType<typeof getProjectTasks>>>;

type TaskAssigneeOption = {
  userId: string;
  name: string;
  email: string;
};

type ProjectTasksListProps = {
  tasks: ProjectTasks;
  workspaceId: string;
  projectId: string;
  assignees: TaskAssigneeOption[];
  canEditAnyTask: boolean;
  currentUserId: string;
};

export function ProjectTasksList({
  tasks,
  workspaceId,
  projectId,
  assignees,
  canEditAnyTask,
  currentUserId,
}: ProjectTasksListProps) {
  if (tasks.length === 0) {
    return (
      <div className="rounded-lg border border-dashed border-slate-700 p-8 text-center">
        <p className="font-medium text-white">No tasks yet</p>

        <p className="mt-2 text-sm text-slate-400">
          Create the first task to start organizing this project.
        </p>
      </div>
    );
  }

  return (
    <div className="divide-y divide-slate-800">
      {tasks.map((task) => (
        <TaskListItem
          key={task.id}
          task={task}
          workspaceId={workspaceId}
          projectId={projectId}
          assignees={assignees}
          canEditAnyTask={canEditAnyTask}
          currentUserId={currentUserId}
        />
      ))}
    </div>
  );
}
