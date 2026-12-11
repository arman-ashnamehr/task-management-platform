"use server";

import { and, eq } from "drizzle-orm";
import { z } from "zod";

import { db } from "@/lib/db";
import {
  project,
  projectMember,
  workspace,
  workspaceMember,
} from "@/lib/db/schema";
import { getSession } from "@/lib/auth/session";
import { updateProjectSchema } from "@/lib/validations/project";

export async function updateProjectAction(
  workspaceId: string,
  projectId: string,
  formData: FormData,
) {
  const session = await getSession();

  if (!session?.user) {
    return {
      success: false as const,
      message: "You must be logged in to update a project.",
    };
  }

  const uuidSchema = z.string().uuid();

  if (
    !uuidSchema.safeParse(workspaceId).success ||
    !uuidSchema.safeParse(projectId).success ||
    !(formData instanceof FormData)
  ) {
    return {
      success: false as const,
      message: "Invalid request.",
    };
  }

  const validationResult = updateProjectSchema.safeParse({
    name: formData.get("name"),
    description: formData.get("description") ?? undefined,
  });

  if (!validationResult.success) {
    return {
      success: false as const,
      message: "Please correct the form errors.",
      errors: validationResult.error.issues,
    };
  }

  const { name, description } = validationResult.data;

  return db.transaction(async (tx) => {
    // Serialize this operation with workspace membership changes.
    const [workspaceRow] = await tx
      .select({ id: workspace.id })
      .from(workspace)
      .where(eq(workspace.id, workspaceId))
      .for("update");

    if (!workspaceRow) {
      return {
        success: false as const,
        message: "Workspace not found.",
      };
    }

    // Ensure the project belongs to the supplied workspace.
    const [projectRow] = await tx
      .select({ id: project.id })
      .from(project)
      .where(
        and(eq(project.id, projectId), eq(project.workspaceId, workspaceId)),
      )
      .for("update");

    if (!projectRow) {
      return {
        success: false as const,
        message: "Project not found.",
      };
    }

    // Workspace membership is the source of truth for workspace roles.
    const [workspaceMembership] = await tx
      .select({ role: workspaceMember.role })
      .from(workspaceMember)
      .where(
        and(
          eq(workspaceMember.workspaceId, workspaceId),
          eq(workspaceMember.userId, session.user.id),
        ),
      );

    if (!workspaceMembership) {
      return {
        success: false as const,
        message: "You don't have access to this project.",
      };
    }

    const isWorkspaceAdmin =
      workspaceMembership.role === "OWNER" ||
      workspaceMembership.role === "ADMIN";

    let isProjectManager = false;

    if (!isWorkspaceAdmin) {
      const [projectMembership] = await tx
        .select({ role: projectMember.role })
        .from(projectMember)
        .where(
          and(
            eq(projectMember.projectId, projectId),
            eq(projectMember.userId, session.user.id),
          ),
        );

      isProjectManager = projectMembership?.role === "MANAGER";
    }

    if (!isWorkspaceAdmin && !isProjectManager) {
      return {
        success: false as const,
        message: "You don't have permission to update this project.",
      };
    }

    const [updatedProject] = await tx
      .update(project)
      .set({
        name,
        description: description || null,
        updatedAt: new Date(),
      })
      .where(eq(project.id, projectId))
      .returning({
        id: project.id,
        workspaceId: project.workspaceId,
        name: project.name,
        description: project.description,
      });

    return {
      success: true as const,
      project: updatedProject,
    };
  });
}
