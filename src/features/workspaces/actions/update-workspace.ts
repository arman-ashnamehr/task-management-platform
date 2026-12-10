"use server";

import { and, eq } from "drizzle-orm";

import { getSession } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { workspace, workspaceMember } from "@/lib/db/schema";
import { updateWorkspaceSchema } from "@/lib/validations/workspace";

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type UpdateWorkspaceResult =
  | {
      success: true;
      workspace: {
        id: string;
        name: string;
        slug: string;
      };
    }
  | {
      success: false;
      message: string;
      fieldErrors?: {
        name?: string[];
      };
    };

export async function updateWorkspaceAction(
  workspaceId: string,
  formData: FormData,
): Promise<UpdateWorkspaceResult> {
  // 1. Authenticate the user.
  const session = await getSession();

  if (!session) {
    return {
      success: false,
      message: "You must be signed in to update workspace settings.",
    };
  }

  // 2. Validate untrusted input.
  if (
    typeof workspaceId !== "string" ||
    !UUID_PATTERN.test(workspaceId) ||
    !(formData instanceof FormData)
  ) {
    return {
      success: false,
      message: "Invalid workspace or form data.",
    };
  }

  const validationResult = updateWorkspaceSchema.safeParse({
    name: formData.get("name"),
  });

  if (!validationResult.success) {
    return {
      success: false,
      message: "Please correct the workspace name.",
      fieldErrors: {
        name: validationResult.error.issues
          .filter((issue) => issue.path[0] === "name")
          .map((issue) => issue.message),
      },
    };
  }

  const { name } = validationResult.data;

  try {
    // 3. Update the workspace atomically.
    return await db.transaction(async (tx) => {
      // Serialize settings updates with workspace membership mutations.
      const [lockedWorkspace] = await tx
        .select({
          id: workspace.id,
        })
        .from(workspace)
        .where(eq(workspace.id, workspaceId))
        .for("update")
        .limit(1);

      if (!lockedWorkspace) {
        return {
          success: false as const,
          message: "Workspace not found.",
        };
      }

      // 4. Read the actor's current role from the database.
      const [actorMembership] = await tx
        .select({
          role: workspaceMember.role,
        })
        .from(workspaceMember)
        .where(
          and(
            eq(workspaceMember.workspaceId, workspaceId),
            eq(workspaceMember.userId, session.user.id),
          ),
        )
        .limit(1);

      if (!actorMembership) {
        return {
          success: false as const,
          message: "Workspace not found.",
        };
      }

      // 5. Only OWNER and ADMIN can update workspace settings.
      if (
        actorMembership.role !== "OWNER" &&
        actorMembership.role !== "ADMIN"
      ) {
        return {
          success: false as const,
          message: "You don't have permission to update workspace settings.",
        };
      }

      // 6. Persist the validated workspace name.
      const [updatedWorkspace] = await tx
        .update(workspace)
        .set({ name })
        .where(eq(workspace.id, workspaceId))
        .returning({
          id: workspace.id,
          name: workspace.name,
          slug: workspace.slug,
        });

      if (!updatedWorkspace) {
        return {
          success: false as const,
          message: "The workspace could not be updated.",
        };
      }

      return {
        success: true as const,
        workspace: updatedWorkspace,
      };
    });
  } catch {
    return {
      success: false,
      message: "We couldn't update workspace settings. Please try again.",
    };
  }
}
