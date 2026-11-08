/**
 * @file SignIn.tsx
 * @description Organizer sign-in of the `/manage` screen: an email, then the
 * one-time code the project emails back. Off the staff app's own address it says the
 * session lasts only while the page is open. Export-safe.
 */
import { useState, type SyntheticEvent } from "react";
import type { OrganizerApi } from "@/lib/public/organizer-api";
import { ErrorNotice } from "./ErrorNotice";
import { ghostButton, inputClass, primaryButton, useManageText } from "./manage-ui";

export function SignIn({ api, staysSignedIn = false }: { api: OrganizerApi; staysSignedIn?: boolean }) {
  const text = useManageText();
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [step, setStep] = useState<"email" | "code">("email");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);

  const requestCode = async (event: SyntheticEvent<HTMLFormElement>) => {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await api.requestCode(email);
      setStep("code");
    } catch (err) {
      setError(err);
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
      setError(err);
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
      <h2 className="text-lg font-semibold">{text("signInTitle")}</h2>
      {step === "email" ? (
        <>
          <p className="mt-1 text-sm text-muted-foreground">{text("signInIntro")}</p>
          {!staysSignedIn && (
            <p className="mt-1 text-xs text-muted-foreground" data-testid="sign-in-memory-note">
              {text("signInMemoryNote")}
            </p>
          )}
          <label className="mt-4 block text-sm font-medium" htmlFor="manage-email">
            {text("email")}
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
          <p className="mt-1 text-sm text-muted-foreground">{text("codeSentTo", { email: email.trim().toLowerCase() })}</p>
          <p className="mt-1 text-xs text-muted-foreground" data-testid="link-instead-of-code">
            {text("linkInsteadOfCode")}
          </p>
          <label className="mt-4 block text-sm font-medium" htmlFor="manage-code">
            {text("code")}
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
      {error !== null && <ErrorNotice error={error} className="mt-3 text-sm text-red-600" />}
      <div className="mt-4 flex items-center gap-3">
        <button type="submit" disabled={busy} className={primaryButton}>
          {step === "email" ? text("sendCode") : text("signIn")}
        </button>
        {step === "code" && (
          <button
            type="button"
            onClick={() => {
              setStep("email");
            }}
            className={ghostButton}
          >
            {text("changeEmail")}
          </button>
        )}
      </div>
    </form>
  );
}
