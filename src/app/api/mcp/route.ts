import "server-only";

import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { z } from "zod";

import { getUserWorkspaces } from "@/features/workspaces/queries/get-user-workspaces";
import { getWorkspaceProjects } from "@/features/projects/queries/get-workspace-projects";
import { getProjectTasks } from "@/features/tasks/queries/get-project-tasks";
import {
  authenticateTaskFlowRequest,
  OAuthAccessTokenError,
  type TaskFlowMcpScope,
} from "@/lib/auth/oauth-access-token";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const SERVER_INFO = {
  name: "taskflow-mcp",
  version: "1.0.0",
} as const;

/**
 * Build a fresh server for one authenticated HTTP request.
 *
 * User identity and scopes are captured in this request-local closure.
 * They are never accepted from MCP tool arguments.
 */
function createTaskFlowMcpServer(userId: string, scopes: ReadonlySet<string>) {
  const server = new McpServer(SERVER_INFO);

  function hasScope(scope: TaskFlowMcpScope) {
    return scopes.has(scope);
  }

  server.registerTool(
    "list_workspaces",
    {
      description:
        "List the workspaces accessible to the authenticated TaskFlow user.",
      inputSchema: z.object({}),
    },
    async () => {
      if (!hasScope("workspaces:read")) {
        return {
          isError: true,
          content: [
            {
              type: "text",
              text: "Missing required permission: workspaces:read",
            },
          ],
        };
      }

      const workspaces = await getUserWorkspaces(userId);

      return {
        content: [
          {
            type: "text",
            text: JSON.stringify(workspaces),
          },
        ],
      };
    },
  );

  server.registerTool(
    "list_projects",
    {
      description:
        "List projects in a workspace that the authenticated user is allowed to access.",
      inputSchema: z.object({
        workspaceId: z.uuid().describe("The workspace UUID"),
      }),
    },
    async ({ workspaceId }) => {
      if (!hasScope("projects:read")) {
        return {
          isError: true,
          content: [
            {
              type: "text",
              text: "Missing required permission: projects:read",
            },
          ],
        };
      }

      const projects = await getWorkspaceProjects({
        workspaceId,
        userId,
      });

      return {
        content: [
          {
            type: "text",
            text: JSON.stringify(projects),
          },
        ],
      };
    },
  );

  server.registerTool(
    "list_project_tasks",
    {
      description:
        "List tasks in a project accessible to the authenticated TaskFlow user.",
      inputSchema: z.object({
        projectId: z.uuid().describe("The project UUID"),
      }),
    },
    async ({ projectId }) => {
      if (!hasScope("tasks:read")) {
        return {
          isError: true,
          content: [
            {
              type: "text",
              text: "Missing required permission: tasks:read",
            },
          ],
        };
      }

      const tasks = await getProjectTasks({
        projectId,
        userId,
      });

      if (tasks === null) {
        return {
          isError: true,
          content: [
            {
              type: "text",
              text: "Project not found or access denied.",
            },
          ],
        };
      }

      return {
        content: [
          {
            type: "text",
            text: JSON.stringify(tasks),
          },
        ],
      };
    },
  );

  return server;
}

function jsonError(message: string, status: number) {
  return Response.json(
    { error: message },
    {
      status,
      headers: {
        "Cache-Control": "no-store",
      },
    },
  );
}

export async function POST(request: Request) {
  // This endpoint is designed for server-to-server MCP communication.
  // Reject browser-originated requests rather than exposing a browser API.
  if (request.headers.has("origin")) {
    return jsonError("Browser-originated requests are not supported.", 403);
  }

  let identity;

  try {
    identity = await authenticateTaskFlowRequest(request);
  } catch (error) {
    if (error instanceof OAuthAccessTokenError) {
      return jsonError(error.message, error.statusCode);
    }

    console.error("TaskFlow MCP authentication failed:", error);

    return jsonError("Authentication service unavailable.", 503);
  }

  const server = createTaskFlowMcpServer(identity.userId, identity.scopes);

  const transport = new WebStandardStreamableHTTPServerTransport({
    // No persistent MCP session: each HTTP request gets a fresh pair.
    sessionIdGenerator: undefined,
    enableJsonResponse: true,
  });

  try {
    await server.connect(transport);
    return await transport.handleRequest(request);
  } catch (error) {
    console.error("TaskFlow MCP request failed:", error);
    return jsonError("Unable to process MCP request.", 500);
  } finally {
    await transport.close();
    await server.close();
  }
}
