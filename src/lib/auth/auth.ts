/**Calling betterAuth() creates our configured authentication instance.
 * This instance is what other parts of our application will use to communicate with the authentication system. */
import { betterAuth } from "better-auth";
import { jwt } from "better-auth/plugins";
import { oauthProvider } from "@better-auth/oauth-provider";

/**This is the bridge between Better Auth and Drizzle. */
import { drizzleAdapter } from "@better-auth/drizzle-adapter";
import { db } from "@/lib/db";

/** db = our configured drizzle instance. provider = the database dialect used by the adapter. */
export const auth = betterAuth({
  database: drizzleAdapter(db, {
    provider: "pg",
  }),
  //This activates email/password authentication.
  emailAndPassword: {
    enabled: true,
  },

  // Prevent session JWTs from being exposed as OAuth access tokens.
  disabledPaths: ["/token"],

  plugins: [
    //jwt() enables JWT signing for OAuth access tokens.
    jwt({
      disableSettingJwtHeader: true,
    }),
    //activates the OAuth authorization server.
    oauthProvider({
      loginPage: "/login",
      consentPage: "/oauth/consent",
      allowInsecureRedirectUri: (url) =>
        process.env.NODE_ENV !== "production" &&
        url.origin === "http://localhost:3001",
      resources: [
        {
          //Identifies the TaskFlow MCP resource
          identifier: "http://localhost:3000/api/mcp",
          // Human-readable resource name
          name: "TaskFlow MCP API",
          // Restricts permissions available for this resource
          allowedScopes: [
            "openid",
            "offline_access",
            "workspaces:read",
            "projects:read",
            "tasks:read",
          ],

          // Access tokens expire after five minutes.
          accessTokenTtl: 300,
        },
      ],
      scopes: [
        "openid",
        //allows refresh-token requests.
        "offline_access",
        "workspaces:read",
        "projects:read",
        "tasks:read",
      ],
    }),
  ],
});
//This is our initial authentication configuration

// We will use the Better Auth CLI rather than manually writing authentication tables.
// This is important because fields, indexes, and constraints must match the installed Better Auth version.
// The CLI supports generating Drizzle schema without requiring the database connection for the generation step.
// Then we should run this commands to generate Auth tables:
// npx auth@latest generate --adapter drizzle --dialect postgresql --output src/lib/db/schema/auth.ts --config src/lib/auth/auth.ts
