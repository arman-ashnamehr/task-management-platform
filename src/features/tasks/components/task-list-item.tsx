import { getProjectTasks } from "@/features/tasks/queries/get-project-tasks";

type ProjectTask = NonNullable<
  Awaited<ReturnType<typeof getProjectTasks>>
>[number];

type TaskListItemProps = {
  task: ProjectTask;
};

const statusLabels: Record<ProjectTask["status"], string> = {
  TODO: "To do",
  IN_PROGRESS: "In progress",
  IN_REVIEW: "In review",
  DONE: "Done",
};

const priorityStyles: Record<ProjectTask["priority"], string> = {
  LOW: "bg-slate-700 text-slate-300",
  MEDIUM: "bg-blue-500/10 text-blue-400",
  HIGH: "bg-amber-500/10 text-amber-400",
  URGENT: "bg-red-500/10 text-red-400",
};

export function TaskListItem({ task }: TaskListItemProps) {
  return (
    <article className="space-y-3 py-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="font-medium text-white">{task.title}</h3>

          {task.description && (
            <p className="mt-1 whitespace-pre-wrap text-sm text-slate-400">
              {task.description}
            </p>
          )}
        </div>

        <div className="flex shrink-0 flex-wrap items-center gap-2">
          <span className="rounded-full bg-slate-700 px-3 py-1 text-xs font-medium text-slate-300">
            {statusLabels[task.status]}
          </span>

          <span
            className={`rounded-full px-3 py-1 text-xs font-medium ${priorityStyles[task.priority]}`}
          >
            {task.priority}
          </span>
        </div>
      </div>

      <div className="flex flex-wrap gap-x-5 gap-y-2 text-xs text-slate-400">
        <p>
          Assignee:{" "}
          <span className="text-slate-300">
            {task.assigneeName ?? "Unassigned"}
          </span>
        </p>

        <p>
          Due date:{" "}
          {task.dueDate ?
            <time dateTime={task.dueDate.toISOString()}>
              {new Intl.DateTimeFormat("en-US", {
                dateStyle: "medium",
                timeZone: "UTC",
              }).format(task.dueDate)}
            </time>
          : <span className="text-slate-300">Not set</span>}
        </p>
      </div>
    </article>
  );
}
