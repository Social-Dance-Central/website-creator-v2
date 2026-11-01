/**
 * @file SignIn.tsx
 * @description Organizer sign-in of the `/manage` screen: an email, then the
 * one-time code the project emails back. Export-safe.
 */
import { useState, type SyntheticEvent } from "react";
import type { OrganizerApi } from "@/lib/public/organizer-api";
import { describe, ghostButton, inputClass, primaryButton } from "./manage-ui";

export function SignIn({ api }: { api: OrganizerApi }) {
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [step, setStep] = useState<"email" | "code">("email");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const requestCode = async (event: SyntheticEvent<HTMLFormElement>) => {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await api.requestCode(email);
      setStep("code");
    } catch (err) {
      setError(describe(err));
    } finally {
      setBusy(false);
    }
  };

  const verify = async (event: SyntheticEvent<HTMLFormElement>) => {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await api.verifyCode(email, code);
    } catch (err) {
      setError(describe(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <form
      onSubmit={(event) => {
        void (step === "email" ? requestCode(event) : verify(event));
      }}
      className="rounded-2xl border border-border bg-card p-4 text-card-foreground"
    >
      <h2 className="text-lg font-semibold">Organizer sign-in</h2>
      {step === "email" ? (
        <>
          <p className="mt-1 text-sm text-muted-foreground">We will email you a one-time code.</p>
          <label className="mt-4 block text-sm font-medium" htmlFor="manage-email">
            Email
          </label>
          <input
            id="manage-email"
            type="email"
            inputMode="email"
            autoComplete="email"
            required
            value={email}
            onChange={(e) => {
              setEmail(e.target.value);
            }}
            className={`${inputClass} mt-1`}
          />
        </>
      ) : (
        <>
          <p className="mt-1 text-sm text-muted-foreground">Enter the code we sent to {email.trim().toLowerCase()}.</p>
          <p className="mt-1 text-xs text-muted-foreground" data-testid="link-instead-of-code">
            Got a link instead of a code? Ask a Social Dance Central admin to update the festival's Magic Link and Confirm signup email templates. The link won't sign you in here.
          </p>
          <label className="mt-4 block text-sm font-medium" htmlFor="manage-code">
            Code
          </label>
          <input
            id="manage-code"
            inputMode="numeric"
            autoComplete="one-time-code"
            required
            value={code}
            onChange={(e) => {
              setCode(e.target.value);
            }}
            className={`${inputClass} mt-1 tracking-[0.3em]`}
          />
        </>
      )}
      {error && (
        <p className="mt-3 text-sm text-red-600" role="alert">
          {error}
        </p>
      )}
      <div className="mt-4 flex items-center gap-3">
        <button type="submit" disabled={busy} className={primaryButton}>
          {step === "email" ? "Send code" : "Sign in"}
        </button>
        {step === "code" && (
          <button
            type="button"
            onClick={() => {
              setStep("email");
            }}
            className={ghostButton}
          >
            Change email
          </button>
        )}
      </div>
    </form>
  );
}
