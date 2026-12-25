import "server-only";

import { createRemoteJWKSet, jwtVerify, type JWTPayload } from "jose";

/**
 * These are the only scopes currently exposed by the TaskFlow MCP API.
 * Keeping this list explicit prevents arbitrary scope strings from
 * accidentally becoming accepted permissions.
 */
export type TaskFlowMcpScope =
  | "workspaces:read"
  | "projects:read"
  | "tasks:read";

type AuthenticatedTaskFlowUser = {
  userId: string;
  clientId: string;
  scopes: ReadonlySet<string>;
};

type OAuthAccessTokenConfig = {
  issuer: string;
  jwksUrl: URL;
  audience: string;
  allowedClientId: string;
};

export class OAuthAccessTokenError extends Error {
  constructor(
    message: string,
    public readonly statusCode: 401 | 403,
  ) {
    super(message);
    this.name = "OAuthAccessTokenError";
  }
}

/**
 * Read configuration when authentication is requested, rather than
 * during module initialization. This avoids failing Next.js builds
 * merely because runtime secrets are unavailable during compilation.
 */
function getOAuthConfig(): OAuthAccessTokenConfig {
  const issuer = process.env.TASKFLOW_OAUTH_ISSUER;
  const jwksUrl = process.env.TASKFLOW_OAUTH_JWKS_URL;
  const audience = process.env.TASKFLOW_MCP_RESOURCE;
  const allowedClientId = process.env.TASKFLOW_MCP_ALLOWED_CLIENT_ID;

  if (!issuer || !jwksUrl || !audience || !allowedClientId) {
    throw new Error(
      "TaskFlow OAuth resource-server configuration is incomplete",
    );
  }

  const parsedIssuer = new URL(issuer);
  const parsedJwksUrl = new URL(jwksUrl);
  const parsedAudience = new URL(audience);

  // Local HTTP is allowed during development only.
  if (process.env.NODE_ENV === "production") {
    if (
      parsedIssuer.protocol !== "https:" ||
      parsedJwksUrl.protocol !== "https:" ||
      parsedAudience.protocol !== "https:"
    ) {
      throw new Error("TaskFlow OAuth URLs must use HTTPS in production");
    }
  }

  return {
    issuer: parsedIssuer.toString().replace(/\/$/, ""),
    jwksUrl: parsedJwksUrl,
    audience: parsedAudience.toString(),
    allowedClientId,
  };
}

/**
 * jose caches remote signing keys. Reuse the JWKS resolver across
 * requests instead of fetching the signing keys for every MCP call.
 */
let cachedJwksUrl: string | undefined;
let cachedRemoteJwks: ReturnType<typeof createRemoteJWKSet> | undefined;

function getRemoteJwks(jwksUrl: URL) {
  if (!cachedRemoteJwks || cachedJwksUrl !== jwksUrl.href) {
    cachedRemoteJwks = createRemoteJWKSet(jwksUrl);
    cachedJwksUrl = jwksUrl.href;
  }

  return cachedRemoteJwks;
}

function extractBearerToken(request: Request): string {
  const authorization = request.headers.get("authorization");

  const match = authorization?.match(/^Bearer\s+(\S+)$/i);

  if (!match) {
    throw new OAuthAccessTokenError(
      "A valid Bearer access token is required",
      401,
    );
  }

  return match[1];
}

function extractScopes(payload: JWTPayload): Set<string> {
  // OAuth scope is represented as a space-delimited string.
  if (typeof payload.scope !== "string") {
    return new Set();
  }

  return new Set(payload.scope.split(/\s+/).filter(Boolean));
}

/**
 * Authenticate a TaskFlow MCP request.
 *
 * Security responsibilities:
 * 1. Verify the JWT signature using TaskFlow's published JWKS.
 * 2. Validate issuer, audience, and token time claims.
 * 3. Ensure the token belongs to our registered Nexus client.
 * 4. Derive the TaskFlow user ID from the verified `sub` claim.
 * 5. Enforce the scope required by the requested operation.
 */
export async function authenticateTaskFlowRequest(
  request: Request,
  requiredScope?: TaskFlowMcpScope,
): Promise<AuthenticatedTaskFlowUser> {
  const config = getOAuthConfig();
  const token = extractBearerToken(request);

  let payload: JWTPayload;

  try {
    const result = await jwtVerify(token, getRemoteJwks(config.jwksUrl), {
      issuer: config.issuer,
      audience: config.audience,
    });

    payload = result.payload;
  } catch {
    // Do not expose cryptographic or token-validation details to callers.
    throw new OAuthAccessTokenError(
      "The access token is invalid or expired",
      401,
    );
  }

  /**
   * Better Auth 1.7 uses `azp` to identify OAuth access tokens.
   * Checking the exact client ID also prevents accepting tokens issued
   * to unrelated OAuth clients.
   */
  if (
    typeof payload.azp !== "string" ||
    payload.azp !== config.allowedClientId
  ) {
    throw new OAuthAccessTokenError(
      "The access token was not issued to the authorized client",
      401,
    );
  }

  if (typeof payload.sub !== "string" || !payload.sub) {
    throw new OAuthAccessTokenError(
      "The access token does not identify a user",
      401,
    );
  }

  const scopes = extractScopes(payload);

  // Our integration requests OpenID so the access token identifies its user.
  if (!scopes.has("openid")) {
    throw new OAuthAccessTokenError(
      "The access token is missing the openid scope",
      403,
    );
  }

  if (requiredScope && !scopes.has(requiredScope)) {
    throw new OAuthAccessTokenError(
      `The access token is missing the ${requiredScope} permission`,
      403,
    );
  }

  return {
    userId: payload.sub,
    clientId: payload.azp,
    scopes,
  };
}
