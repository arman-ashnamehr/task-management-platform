"use client";
//This component handles approval and rejection.
import { useState } from "react";

import { authClient } from "@/lib/auth/auth-client";

export function ConsentActions() {
  const [isPending, setIsPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleConsent(accept: boolean) {
    setIsPending(true);
    setError(null);

    try {
      const { error } = await authClient.oauth2.consent({ accept });

      if (error) {
        setError(error.message || "Unable to process your decision.");
        setIsPending(false);
      }
    } catch {
      setError("Something went wrong. Please try again.");
      setIsPending(false);
    }
  }

  return (
    <div className="mt-8 space-y-3">
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}

      <button
        type="button"
        disabled={isPending}
        onClick={() => handleConsent(true)}
        className="w-full rounded-lg bg-primary px-4 py-3 text-sm font-medium text-primary-foreground disabled:opacity-50"
      >
        {isPending ? "Processing..." : "Authorize"}
      </button>

      <button
        type="button"
        disabled={isPending}
        onClick={() => handleConsent(false)}
        className="w-full rounded-lg border px-4 py-3 text-sm font-medium disabled:opacity-50"
      >
        Deny
      </button>
    </div>
  );
}
