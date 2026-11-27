/**
 * @file AccountSheet.tsx
 * @description The Accounts plugin's sheet (a modal dialog in the app's own look:
 * page background, heading colour, hairline border, 16px text). Signed out: email
 * → "check your email" (the code, or the link on this device) → for a new account,
 * the display name. A code already emailed from this app (the pending request, last hour)
 * reopens the sheet on the code step, not the email box. Signed in: the account home (AccountHome: the person, their team
 * as a festival card with their own points and an encouraging line, the pass and wristband, the public profile
 * switch), "Edit profile" (ProfileEditor: preview + name + Instagram), the pass QR (PassQrView),
 * the friends' tickets (FriendTicketsView, schema 18), and sign out (confirmed: it also removes this
 * phone's saved schedule). Opened by a sign-in link (`linkToken`), it ASKS first and
 * verifies only on a tap: "Sign in as <email>?" when this app requested
 * that code (the pending request, which `verifyLink` also holds the link to), a
 * warning when it did not (another phone, someone else's link, an organizer screen),
 * and — when an account is already signed in here — a switch: the link is verified
 * first and only a sign-in that is adopted signs the current account out (the
 * device's schedule is removed); a refused link leaves it signed in. A
 * link for the account already signed in just shows it. A code or link that was
 * spent but could not be checked asks for a new code (`check_failed`, focus on
 * "Send a new code"); `initialError` opens it with the reason the device was signed
 * out (`organizer_signed_out`). In iPhone Safari it then reminds that the home-screen app keeps
 * its own sign-in. It is an AppDialog (focus trapped and restored, page behind inert); Escape, the close button and a tap outside close it. Export-safe.
 */
import { useEffect, useId, useRef, useState, type ReactNode, type SyntheticEvent } from "react";
import { X } from "lucide-react";
import { AppDialog } from "@/components/public/AppDialog";
import { APP_TITLE_CLASS, APP_TITLE_STYLE } from "@/lib/public/festival-style";
import type { PublicScheduleTeam } from "@/lib/public/schedule";
import { AccountHome, passLabel } from "./AccountHome";
import { FriendTicketsView } from "./FriendTicketsView";
import { PassQrView } from "./PassQrView";
import { ProfileEditor } from "./ProfileEditor";
import { useFestivalPass, useFriendTickets } from "./use-festival-pass";
import { FIELD_CLASS, FIELD_STYLE, LINK_CLASS, PRIMARY_CLASS, SECONDARY_CLASS } from "./account-ui";
import { usePublicLanguageCode } from "@/components/public/PublicLanguageContext";
import { isIosNonStandalone } from "@/hooks/public/use-push-notifications";
import { AccountApiError, DISPLAY_NAME_MAX, type AccountApi, type AccountErrorReason, type AttendeeAccount } from "@/lib/public/attendee-account";
import { t, tf, type UiStringKey } from "@/lib/public/ui-strings";

type Step =
  | { kind: "email" }
  | { kind: "code"; email: string }
  | { kind: "name"; editing: boolean }
  | { kind: "account" }
  | { kind: "profile" }
  | { kind: "pass" }
  | { kind: "friends" }
  | { kind: "sign_out" }
  | { kind: "link" };

const ERROR_KEY: Record<AccountErrorReason, UiStringKey> = {
  bad_email: "accountErrBadEmail",
  code_wrong: "accountErrCode",
  link_expired: "accountErrLink",
  link_other_account: "accountErrLinkOther",
  organizer_email: "accountErrOrganizer",
  organizer_signed_out: "accountErrOrganizerSignedOut",
  check_failed: "accountErrCheckFailed",
  rate_limited: "accountErrRate",
  network: "accountErrNetwork",
  bad_name: "accountErrName",
  failed: "accountErrFailed",
};


function reasonOf(error: unknown): AccountErrorReason {
  return error instanceof AccountApiError ? error.reason : "failed";
}

interface AccountSheetProps {
  api: AccountApi;
  account: AttendeeAccount | null;
  /** The token of the sign-in link the page was opened with, verified once. */
  linkToken?: string | null;
  /** Shown when the sheet opens (the device was signed out as an organizer: `organizer_signed_out`). */
  initialError?: AccountErrorReason | null;
  /** The festival's teams (Teams & scores), for the team card's name, colour and artwork; empty without. */
  teams?: readonly PublicScheduleTeam[];
  onClose: () => void;
}

const NO_TEAMS: readonly PublicScheduleTeam[] = [];

export function AccountSheet({ api, account, linkToken = null, initialError = null, teams = NO_TEAMS, onClose }: AccountSheetProps) {
  const lang = usePublicLanguageCode();
  const titleId = useId();
  // The code request this app made for the link's sign-in, if any (read once, when the sheet opens).
  const [pendingLink] = useState(() => (linkToken ? api.pendingSignIn() : null));
  const [step, setStep] = useState<Step>(() => {
    // A link for the account already signed in here: nothing to switch, nothing to spend.
    if (linkToken && !(account && pendingLink?.email === account.email.toLowerCase())) return { kind: "link" };
    if (account) return { kind: "account" };
    // A code was already emailed from this app (in the last hour): reopening goes back to where it is typed.
    const pending = api.pendingSignIn();
    return pending ? { kind: "code", email: pending.email } : { kind: "email" };
  });
  const [email, setEmail] = useState(() => (account || linkToken ? "" : api.pendingSignIn()?.email ?? ""));
  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<AccountErrorReason | null>(initialError);
  const [notice, setNotice] = useState<UiStringKey | null>(null);
  const [fromLink, setFromLink] = useState(false);
  const usedLink = useRef<string | null>(null);
  const resendRef = useRef<HTMLButtonElement>(null);

  // The code was accepted, so spent, but the sign-in could not be checked: the way on is a new code.
  useEffect(() => {
    if (error === "check_failed" && step.kind === "code") resendRef.current?.focus();
  }, [error, step.kind]);

  const go = (next: Step) => {
    setError(null);
    setNotice(null);
    setStep(next);
  };
  const signedIn = (result: AttendeeAccount) => {
    if (result.displayName) go({ kind: "account" });
    else {
      setName("");
      go({ kind: "name", editing: false });
    }
  };

  // A sign-in link is verified only on the attendee's tap, and only once.
  const confirmLink = () => {
    const token = linkToken;
    if (!token || usedLink.current === token) return;
    void run(async () => {
      usedLink.current = token;
      const expectedEmail = pendingLink?.email ?? null;
      try {
        // Already signed in to an account: a switch. The link is verified first, and only a sign-in that
        // is adopted signs the current account out (the device's schedule goes); a refused link leaves
        // the device signed in, with its schedule.
        const result = await api.verifyLink(token, api.account ? { expectedEmail, switchAccount: true } : { expectedEmail });
        setFromLink(true);
        signedIn(result);
      } catch (err) {
        go(api.account ? { kind: "account" } : { kind: "email" });
        throw err;
      }
    });
  };

  // Signed out elsewhere (another tab, a refused refresh) while the sheet shows the account.
  // (Read live from the client: the prop may trail a sign-in by one render.)
  useEffect(() => {
    if (!api.account && (step.kind === "account" || step.kind === "profile" || step.kind === "pass" || step.kind === "friends" || step.kind === "sign_out" || (step.kind === "name" && step.editing))) go({ kind: "email" });
  }, [api, account, step]);

  const passHook = useFestivalPass(api.pass, account?.userId ?? null);
  const friends = useFriendTickets(api.pass, passHook.state?.pass?.attendee_id ?? null);

  const run = async (task: () => Promise<void>) => {
    if (busy) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await task();
    } catch (err) {
      setError(reasonOf(err));
    } finally {
      setBusy(false);
    }
  };

  const sendCode = (event: SyntheticEvent<HTMLFormElement>) => {
    event.preventDefault();
    void run(async () => {
      await api.requestCode(email);
      setCode("");
      go({ kind: "code", email: email.trim().toLowerCase() });
    });
  };
  const resend = (address: string) => {
    void run(async () => {
      await api.requestCode(address);
      setNotice("accountResent");
    });
  };
  const verifyCode = (event: SyntheticEvent<HTMLFormElement>, address: string) => {
    event.preventDefault();
    void run(async () => {
      signedIn(await api.verifyCode(address, code));
    });
  };
  const saveName = (event: SyntheticEvent<HTMLFormElement>) => {
    event.preventDefault();
    void run(async () => {
      await api.setDisplayName(name);
      go({ kind: "account" });
    });
  };
  const signOut = () => {
    void run(async () => {
      await api.signOut();
      setEmail("");
      go({ kind: "email" });
    });
  };

  const iosBrowser = typeof navigator !== "undefined" && typeof window !== "undefined" && typeof window.matchMedia === "function"
    && isIosNonStandalone(navigator as Navigator & { standalone?: boolean }, window.matchMedia("(display-mode: standalone)").matches);

  let title: UiStringKey = "accountSignInTitle";
  // The account screens draw their own header (the person): the dialog title stays for screen readers.
  let quietTitle = false;
  let body: ReactNode = null;
  switch (step.kind) {
    case "link":
      body = (
        <div className="space-y-4" data-account-link-confirm>
          {account ? (
            <p className="text-base leading-relaxed">{tf("accountLinkSwitch", lang, { email: account.email })}</p>
          ) : pendingLink ? (
            <p className="text-base leading-relaxed">{tf("accountLinkConfirm", lang, { email: pendingLink.email })}</p>
          ) : null}
          {!pendingLink && <p className="text-base leading-relaxed" data-account-link-unrequested>{t("accountLinkUnrequested", lang)}</p>}
          <button type="button" className={PRIMARY_CLASS} disabled={busy} onClick={confirmLink}>
            {busy ? t("accountVerifying", lang) : t(account ? "accountLinkSwitchButton" : "accountVerify", lang)}
          </button>
          <button type="button" className={SECONDARY_CLASS} style={FIELD_STYLE} disabled={busy} onClick={onClose}>
            {t("accountCancel", lang)}
          </button>
        </div>
      );
      break;
    case "email":
      body = (
        <form onSubmit={sendCode} className="space-y-4" noValidate>
          <label className="block space-y-2">
            <span className="block text-base font-semibold">{t("accountEmailLabel", lang)}</span>
            <input
              type="email"
              inputMode="email"
              autoComplete="email"
              autoCapitalize="none"
              spellCheck={false}
              required
              autoFocus
              placeholder="example@example.com"
              value={email}
              onChange={(e) => { setEmail(e.target.value); }}
              className={FIELD_CLASS}
              style={FIELD_STYLE}
            />
          </label>
          <button type="submit" className={PRIMARY_CLASS} disabled={busy || !email.trim()}>
            {busy ? t("accountSending", lang) : t("accountSendCode", lang)}
          </button>
        </form>
      );
      break;
    case "code": {
      const address = step.email;
      title = "accountCodeTitle";
      body = (
        <form onSubmit={(e) => { verifyCode(e, address); }} className="space-y-4" noValidate>
          <p className="text-base leading-relaxed">{tf("accountCodeBody", lang, { email: address })}</p>
          <label className="block space-y-2">
            <span className="block text-base font-semibold">{t("accountCodeLabel", lang)}</span>
            <input
              type="text"
              inputMode="numeric"
              autoComplete="one-time-code"
              pattern="[0-9]*"
              maxLength={12}
              required
              autoFocus
              value={code}
              onChange={(e) => { setCode(e.target.value); }}
              className={`${FIELD_CLASS} tracking-[0.3em]`}
              style={FIELD_STYLE}
            />
          </label>
          <button type="submit" className={PRIMARY_CLASS} disabled={busy || !code.trim()}>
            {busy ? t("accountVerifying", lang) : t("accountVerify", lang)}
          </button>
          <div className="flex flex-wrap justify-between gap-3">
            <button ref={resendRef} type="button" className={LINK_CLASS} disabled={busy} onClick={() => { resend(address); }}>{t("accountResend", lang)}</button>
            <button type="button" className={LINK_CLASS} disabled={busy} onClick={() => { go({ kind: "email" }); }}>{t("accountOtherEmail", lang)}</button>
          </div>
        </form>
      );
      break;
    }
    case "name":
      title = "accountNameTitle";
      body = (
        <form onSubmit={saveName} className="space-y-4" noValidate>
          {!step.editing && <p className="text-base leading-relaxed">{t("accountNameBody", lang)}</p>}
          <label className="block space-y-2">
            <span className="block text-base font-semibold">{t("accountNameLabel", lang)}</span>
            <input
              type="text"
              autoComplete="name"
              maxLength={DISPLAY_NAME_MAX}
              required
              autoFocus
              value={name}
              onChange={(e) => { setName(e.target.value); }}
              className={FIELD_CLASS}
              style={FIELD_STYLE}
            />
          </label>
          <button type="submit" className={PRIMARY_CLASS} disabled={busy || !name.trim()}>
            {busy ? t("accountSaving", lang) : t("accountSave", lang)}
          </button>
          {step.editing && (
            <button type="button" className={SECONDARY_CLASS} style={FIELD_STYLE} disabled={busy} onClick={() => { go({ kind: "account" }); }}>
              {t("accountCancel", lang)}
            </button>
          )}
        </form>
      );
      break;
    case "account":
      title = "accountTitle";
      quietTitle = true;
      body = account && (
        <AccountHome
          api={api.pass}
          account={account}
          teams={teams}
          pass={passHook}
          onEditProfile={() => { go({ kind: "profile" }); }}
          onShowPass={() => { go({ kind: "pass" }); }}
          friendTickets={friends.list.length}
          onFriendTickets={() => { go({ kind: "friends" }); }}
          onEditName={() => { setName(account.displayName); go({ kind: "name", editing: true }); }}
          onSignOut={() => { go({ kind: "sign_out" }); }}
        />
      );
      if (fromLink && iosBrowser) body = <>{body}<p className="mt-4 text-base leading-relaxed" data-account-installed-hint>{t("accountInstalledHint", lang)}</p></>;
      break;
    case "pass":
      title = "accountTitle";
      quietTitle = true;
      body = passHook.state?.pass ? (
        <PassQrView
          name={passHook.state.pass.public_name || passHook.state.pass.name}
          passLabel={passLabel(passHook.state.pass)}
          code={passHook.state.pass.ref}
          onBack={() => { go({ kind: "account" }); }}
        />
      ) : null;
      break;
    case "friends":
      title = "accountTitle";
      quietTitle = true;
      body = <FriendTicketsView friends={friends} onBack={() => { go({ kind: "account" }); }} />;
      break;
    case "profile":
      title = "accountTitle";
      quietTitle = true;
      body = passHook.state?.pass ? (
        <ProfileEditor api={api} pass={passHook.state.pass} teams={teams} passHook={passHook} onDone={() => { go({ kind: "account" }); }} />
      ) : null;
      break;
    case "sign_out":
      title = "accountSignOutTitle";
      body = (
        <div className="space-y-4">
          <p className="text-base leading-relaxed">{t("accountSignOutBody", lang)}</p>
          <button type="button" className={PRIMARY_CLASS} disabled={busy} onClick={signOut}>{t("accountSignOut", lang)}</button>
          <button type="button" className={SECONDARY_CLASS} style={FIELD_STYLE} disabled={busy} onClick={() => { go({ kind: "account" }); }}>
            {t("accountCancel", lang)}
          </button>
        </div>
      );
      break;
  }

  return (
    <AppDialog onClose={onClose} labelledBy={titleId} placement="sheet" data={{ "data-account-sheet": "" }} className="max-h-[90dvh] overflow-y-auto rounded-2xl p-6">
      <button type="button" onClick={onClose} aria-label={t("accountClose", lang)} className="absolute right-3 top-3 p-1 opacity-80 hover:opacity-100">
        <X className="h-5 w-5" aria-hidden />
      </button>
      <h2 id={titleId} className={quietTitle ? "sr-only" : `mb-4 pr-8 text-2xl ${APP_TITLE_CLASS}`} style={APP_TITLE_STYLE}>{t(title, lang)}</h2>
      {error && <p role="alert" className="mb-4 text-base font-semibold">{t(ERROR_KEY[error], lang)}</p>}
      {notice && <p role="status" className="mb-4 text-base">{t(notice, lang)}</p>}
      {body}
    </AppDialog>
  );
}
