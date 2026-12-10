/**
 * @file OAuthConsent.tsx
 * @description The page where a signed-in person approves or refuses an app (Claude) that asks to
 * connect to their editor account. Supabase Auth's OAuth 2.1 server sends the browser here with an
 * `authorization_id` when Claude adds the editor as a custom connector (server/web/routes/mcp.ts);
 * this page shows who is asking and where the answer goes, and reports the decision back with
 * supabase-js (`auth.oauth.approveAuthorization` / `denyAuthorization`), which returns the address
 * to send the browser on to. Approving gives the app a token that acts as this person, so the page
 * says so in plain words. It names the asker by where the grant would be sent, never by the name
 * the app gave itself (`connector-asker.ts`): Claude's own address, or an app on this computer
 * (with a warning). A request that would send the grant anywhere else cannot be approved here,
 * also when the same app was approved before. Someone who is not signed in signs in in another
 * tab; this page carries on by itself when they have.
 */
import { useEffect, useRef, useState } from "react";
import { useSearchParams } from "react-router";
import type { OAuthAuthorizationDetails } from "@supabase/supabase-js";
import { Loader2, ShieldCheck } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { KineticDecorBackground } from "@/components/editor/shared/KineticDecor";
import { getSupabaseClient } from "@/lib/supabase/client";
import { connectorAsker, type ConnectorAsker } from "@/lib/editor/connector-asker";

type View =
  | { kind: "loading" }
  | { kind: "signed-out" }
  | { kind: "invalid" }
  | { kind: "consent"; details: OAuthAuthorizationDetails; asker: ConnectorAsker }
  | { kind: "refused"; host: string }
  | { kind: "leaving" };

/** The longest self-given app name shown; it is free text from the app. */
const APP_NAME_SHOWN = 60;

type DetailsRequest = ReturnType<ReturnType<typeof getSupabaseClient>["auth"]["oauth"]["getAuthorizationDetails"]>;

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <div className="relative min-h-screen flex items-center justify-center bg-background p-4 overflow-hidden">
      <KineticDecorBackground />
      <div
        className="glass-surface relative z-10 w-full max-w-md rounded-3xl p-8 md:p-10 text-center"
        style={{ boxShadow: "var(--shadow-elegant)" }}
      >
        {children}
      </div>
    </div>
  );
}

const OAuthConsent = () => {
  const [params] = useSearchParams();
  const authorizationId = params.get("authorization_id") ?? "";
  const [view, setView] = useState<View>({ kind: "loading" });
  const [deciding, setDeciding] = useState(false);
  const [failed, setFailed] = useState(false);
  // One look-up per request. When the person approved this app before, Supabase completes the
  // request as it is read, so a second read (a sign-in event arriving after the first) would be
  // answered "not found" and turn a valid result into "no longer valid".
  // Kept per account too: after a switch to another account the request is read again as that account.
  const detailsRequest = useRef<{ id: string; userId: string; request: DetailsRequest } | null>(null);
  // Bumped to read the request again (the account changed before a decision).
  const [reloads, setReloads] = useState(0);

  useEffect(() => {
    if (!authorizationId) {
      setView({ kind: "invalid" });
      return;
    }
    const supabase = getSupabaseClient();
    // Asked again after every await, when this effect may be gone. A function, because the
    // compiler would treat a second look at a plain flag as already known.
    let open = true;
    // Every auth event starts a new round: an answer from an earlier round (another account) is dropped.
    let round = 0;
    const isOpen = () => open;

    const load = async () => {
      const mine = ++round;
      const isCurrent = () => isOpen() && round === mine;
      const { data: { session } } = await supabase.auth.getSession();
      if (!isCurrent()) return;
      if (!session) {
        detailsRequest.current = null;
        setView({ kind: "signed-out" });
        return;
      }
      const userId = session.user.id;
      let pending = detailsRequest.current;
      if (pending?.id !== authorizationId || pending.userId !== userId) {
        pending = { id: authorizationId, userId, request: supabase.auth.oauth.getAuthorizationDetails(authorizationId) };
        detailsRequest.current = pending;
      }
      const { data, error } = await pending.request;
      if (error) {
        // A look-up that failed may be made again, for example after signing in as someone else.
        if (detailsRequest.current === pending) detailsRequest.current = null;
        if (isCurrent()) setView({ kind: "invalid" });
        return;
      }
      if (!isCurrent()) return;
      // Approved earlier or asking now, the grant only ever goes to Claude or to this computer.
      const asker = connectorAsker("authorization_id" in data ? data.redirect_uri : data.redirect_url);
      if (asker.kind === "other") {
        setView({ kind: "refused", host: asker.host });
        return;
      }
      if ("authorization_id" in data) {
        setView({ kind: "consent", details: data, asker });
        return;
      }
      // Already approved earlier: nothing to ask, go straight on.
      setView({ kind: "leaving" });
      window.location.assign(data.redirect_url);
    };

    void load();
    // Signing in or out (in another tab) lands here as an auth event: show the page for whoever is
    // signed in now, never the previous account's request.
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event) => {
      if ((event === "SIGNED_IN" || event === "SIGNED_OUT" || event === "USER_UPDATED") && isOpen()) void load();
    });
    return () => {
      open = false;
      subscription.unsubscribe();
    };
  }, [authorizationId, reloads]);

  const decide = async (approve: boolean, shownUserId: string) => {
    setDeciding(true);
    setFailed(false);
    const { auth } = getSupabaseClient();
    // The decision is made as whoever is signed in now: only if that is the account on the page.
    const { data: { session } } = await auth.getSession();
    if (session?.user.id !== shownUserId) {
      setDeciding(false);
      detailsRequest.current = null;
      setView({ kind: "loading" });
      setReloads((count) => count + 1);
      return;
    }
    const { oauth } = auth;
    // This page sends the browser on itself, after one more look at where it would go.
    const { data, error } = approve
      ? await oauth.approveAuthorization(authorizationId, { skipBrowserRedirect: true })
      : await oauth.denyAuthorization(authorizationId, { skipBrowserRedirect: true });
    if (error) {
      setDeciding(false);
      setFailed(true);
      return;
    }
    const next = connectorAsker(data.redirect_url);
    if (next.kind === "other") {
      setView({ kind: "refused", host: next.host });
      return;
    }
    setView({ kind: "leaving" });
    window.location.assign(data.redirect_url);
  };

  if (view.kind === "loading" || view.kind === "leaving") {
    return (
      <Shell>
        <Loader2 className="mx-auto h-8 w-8 animate-spin text-primary" aria-hidden />
        <p className="mt-4 text-muted-foreground">{view.kind === "leaving" ? "Taking you back…" : "Checking the request…"}</p>
      </Shell>
    );
  }

  if (view.kind === "signed-out") {
    return (
      <Shell>
        <h1 className="font-heading text-2xl font-bold mb-2">Sign in to continue</h1>
        <p className="text-muted-foreground mb-6">
          An app is asking to connect to your Social Dance Central account. Sign in first; this page carries on by itself.
        </p>
        <a href="/sign-in" target="_blank" rel="noopener" className={cn(buttonVariants(), "w-full h-12")}>
          Sign in in a new tab
        </a>
      </Shell>
    );
  }

  if (view.kind === "invalid") {
    return (
      <Shell>
        <h1 className="font-heading text-2xl font-bold mb-2">This request is no longer valid</h1>
        <p className="text-muted-foreground">
          Connection requests expire after a few minutes. Go back to the app and start connecting again.
        </p>
      </Shell>
    );
  }

  if (view.kind === "refused") {
    return (
      <Shell>
        <h1 className="font-heading text-2xl font-bold mb-2">This request cannot be approved</h1>
        <p className="text-muted-foreground mb-4">
          It would give access to your websites to <strong>{view.host}</strong>. This editor connects only to Claude and to apps on your own computer.
        </p>
        <p className="text-sm text-muted-foreground">Nothing was shared. You can close this page.</p>
      </Shell>
    );
  }

  const { details, asker: target } = view;
  const local = target.kind === "local";
  const appName = details.client.name.trim().slice(0, APP_NAME_SHOWN);
  return (
    <Shell>
      <ShieldCheck className="mx-auto mb-4 h-12 w-12 text-primary" aria-hidden />
      <h1 className="font-heading text-2xl font-bold mb-2">{local ? "Connect an app on this computer?" : "Connect Claude?"}</h1>
      <p className="text-muted-foreground mb-4">
        {local
          ? <>An app on this computer{appName ? <>, which calls itself “{appName}”,</> : null} is asking to work with your websites as <strong>{details.user.email}</strong>.</>
          : <>Claude is asking to work with your websites as <strong>{details.user.email}</strong>.</>}
      </p>
      <ul className="mb-4 space-y-2 text-left text-sm text-muted-foreground">
        <li>It can see the websites you can edit.</li>
        <li>It can change texts in their drafts, and you can undo each change in the editor. It never publishes.</li>
        <li>It can store how visible they are in Google and AI answers, for the editor to show.</li>
        <li>It acts as you: it can never do more than you can do in the editor.</li>
      </ul>
      <p className="mb-6 text-sm text-muted-foreground">
        After you decide, you go back to <strong>{target.host}</strong>.
      </p>
      {local ? (
        <p role="note" className="mb-6 rounded-xl border border-border p-3 text-left text-sm">
          Approve it only if you started the connection yourself just now, for example from Claude Code.
        </p>
      ) : null}
      {failed ? (
        <p role="alert" className="mb-4 text-sm text-destructive">
          That did not work. Try again, or start connecting again from the app.
        </p>
      ) : null}
      <div className="flex flex-col gap-3">
        <Button className="w-full h-12" disabled={deciding} onClick={() => { void decide(true, details.user.id); }}>
          {deciding ? <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden /> : null}
          Allow
        </Button>
        <Button variant="outline" className="w-full h-12" disabled={deciding} onClick={() => { void decide(false, details.user.id); }}>
          Don&apos;t allow
        </Button>
      </div>
    </Shell>
  );
};

export default OAuthConsent;
