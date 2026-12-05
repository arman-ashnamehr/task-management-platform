"use server";

import { and, eq, sql } from "drizzle-orm";

import { getSession } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { user, workspace, workspaceMember } from "@/lib/db/schema";
import { addWorkspaceMemberSchema } from "@/lib/validations/workspace-member";

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type WorkspaceRole = typeof workspaceMember.$inferSelect.role;

export type AddWorkspaceMemberResult =
  | {
      success: true;
      member: {
        id: string;
        userId: string;
        role: WorkspaceRole;
        joinedAt: Date;
      };
    }
  | {
      success: false;
      message: string;
      fieldErrors?: {
        email?: string[];
        role?: string[];
      };
    };

export async function addWorkspaceMemberAction(
  formData: FormData,
  workspaceId: string,
): Promise<AddWorkspaceMemberResult> {
  // 1. Authenticate the actor.
  const session = await getSession();

  if (!session) {
    return {
      success: false,
      message: "You must be signed in to add a workspace member.",
    };
  }

  // 2. Validate the workspace ID.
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

  // 3. Validate the submitted form data.
  const validationResult = addWorkspaceMemberSchema.safeParse({
    email: formData.get("email"),
    role: formData.get("role"),
  });

  if (!validationResult.success) {
    return {
      success: false,
      message: "Please correct the submitted information.",
      fieldErrors: {
        email: validationResult.error.issues
          .filter((issue) => issue.path[0] === "email")
          .map((issue) => issue.message),

        role: validationResult.error.issues
          .filter((issue) => issue.path[0] === "role")
          .map((issue) => issue.message),
      },
    };
  }

  const { email, role } = validationResult.data;

  try {
    // 4. Perform the membership operation atomically.
    const result = await db.transaction(async (tx) => {
      // Lock the workspace row so membership mutations for this
      // workspace can coordinate with one another.
      //.for("update"); PostgreSQL holds that row lock until the transaction ends.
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

      // 5. Read the actor's current workspace role.
      // We deliberately read this from the database rather than
      // trusting a role supplied by the client or stored in the UI.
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

      const isOwner = actorMembership.role === "OWNER";
      const isAdmin = actorMembership.role === "ADMIN";

      // 6. Only workspace OWNER and ADMIN can add members.
      if (!isOwner && !isAdmin) {
        return {
          success: false as const,
          message: "You don't have permission to add workspace members.",
        };
      }

      // 7. Only an OWNER can assign the ADMIN role.
      if (role === "ADMIN" && !isOwner) {
        return {
          success: false as const,
          message: "Only workspace owners can assign the ADMIN role.",
        };
      }

      // 8. Find the existing registered user.
      // The lookup is case-insensitive, and the normalized email
      // comes from the validated input.
      const [targetUser] = await tx
        .select({
          id: user.id,
        })
        .from(user)
        .where(sql`lower(${user.email}) = ${email}`)
        .limit(1);

      if (!targetUser) {
        return {
          success: false as const,
          message: "No registered user was found with this email address.",
        };
      }

      // 9. Insert the workspace membership.
      // The unique constraint handles duplicate requests safely.
      const [insertedMember] = await tx
        .insert(workspaceMember)
        .values({
          workspaceId,
          userId: targetUser.id,
          role,
        })
        .onConflictDoNothing({
          target: [workspaceMember.workspaceId, workspaceMember.userId],
        })
        .returning({
          id: workspaceMember.id,
          userId: workspaceMember.userId,
          role: workspaceMember.role,
          joinedAt: workspaceMember.joinedAt,
        });

      if (!insertedMember) {
        return {
          success: false as const,
          message: "This user is already a member of the workspace.",
        };
      }

      return {
        success: true as const,
        member: insertedMember,
      };
    });

    return result;
  } catch {
    return {
      success: false,
      message: "We couldn't add this workspace member. Please try again.",
    };
  }
}
