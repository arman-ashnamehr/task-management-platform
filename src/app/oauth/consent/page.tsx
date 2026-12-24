/**- Verifies the signed OAuth query.
- Retrieves the OAuth client's public information.
- Extracts the requested scopes.
- Displays the destination to which authorization will be returned. */

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { verifyOAuthQueryParams } from "@better-auth/oauth-provider";

import { auth } from "@/lib/auth/auth";
import { ConsentActions } from "./consent-actions";

interface ConsentPageProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

function createSearchParams(
  values: Record<string, string | string[] | undefined>,
): URLSearchParams {
  const params = new URLSearchParams();

  for (const [key, value] of Object.entries(values)) {
    if (Array.isArray(value)) {
      value.forEach((item) => params.append(key, item));
    } else if (value !== undefined) {
      params.append(key, value);
    }
  }

  return params;
}

export default async function ConsentPage({ searchParams }: ConsentPageProps) {
  const values = await searchParams;
  const params = createSearchParams(values);

  // Keep only parameters covered by Better Auth's signature.
  const signedKeys = new Set(["sig", "ba_param", ...params.getAll("ba_param")]);

  const signedQuery = new URLSearchParams(
    [...params].filter(([key]) => signedKeys.has(key)),
  ).toString();

  const { secret } = await auth.$context;

  const isValid = await verifyOAuthQueryParams(signedQuery, secret);

  if (!isValid) {
    return (
      <main className="mx-auto max-w-lg p-8">
        <h1 className="text-xl font-semibold">Invalid authorization request</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          This authorization request is invalid or has expired. Please restart
          the connection from Nexus.
        </p>
      </main>
    );
  }

  const clientId = params.get("client_id");
  const requestedScope = params.get("scope");
  const redirectUri = params.get("redirect_uri");

  if (!clientId || !requestedScope || !redirectUri) {
    return (
      <main className="mx-auto max-w-lg p-8">
        <h1 className="text-xl font-semibold">Invalid authorization request</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Required authorization parameters are missing.
        </p>
      </main>
    );
  }

  const requestHeaders = await headers();

  let client;

  try {
    client = await auth.api.getOAuthClientPublic({
      query: { client_id: clientId },
      headers: requestHeaders,
    });
  } catch {
    return (
      <main className="mx-auto max-w-lg p-8">
        <h1 className="text-xl font-semibold">Unknown application</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          The application requesting access could not be verified.
        </p>
      </main>
    );
  }

  let redirectDestination = redirectUri;

  try {
    redirectDestination = new URL(redirectUri).host;
  } catch {
    // For redirect URIs without a hostname, display the complete URI.
  }

  const scopes = requestedScope.split(/\s+/).filter(Boolean);

  return (
    <main className="flex min-h-screen items-center justify-center px-4 py-12">
      <section className="w-full max-w-lg rounded-xl border p-8 shadow-sm">
        <h1 className="text-2xl font-semibold">Authorize application</h1>

        <p className="mt-3 text-sm text-muted-foreground">
          <strong>{client.client_name}</strong> is requesting permission to
          access your TaskFlow account.
        </p>

        <div className="mt-6 space-y-4">
          <div>
            <h2 className="text-sm font-medium">Requested permissions</h2>

            <ul className="mt-3 space-y-3">
              {scopes.map((scope) => (
                <li key={scope} className="rounded-lg bg-muted p-3 text-sm">
                  <span className="font-medium">{scope}</span>
                </li>
              ))}
            </ul>
          </div>

          <div className="rounded-lg border p-3">
            <p className="text-xs text-muted-foreground">
              Authorization will be returned to
            </p>
            <p className="mt-1 break-all text-sm font-medium">
              {redirectDestination}
            </p>
          </div>
        </div>

        <ConsentActions />
      </section>
    </main>
  );
}
