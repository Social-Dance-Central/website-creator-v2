/**
 * @file ticket-store-group.tsx
 * @description AdvancedPanel's "Ticket store" PanelGroup (admin-only), shown while the Ticket
 * store plugin is switched on (websites and apps). It gives the site its OWN Turso database,
 * created by the editor through Turso's Platform API (POST /api/v1/tickets/database), never
 * by hand, and independent of the festival app backend:
 *  - "Create database" makes the database (named after the page) and a token; the database
 *    URL is saved on the page (`ticket_db_url`, admin-only, baked into server.js at publish);
 *  - the token is shown ONCE, to copy into the site's Railway service as TURSO_AUTH_TOKEN;
 *    the editor never stores it;
 *  - "New token" mints another token; "Replace every token" first invalidates all earlier
 *    ones (a leaked token).
 * It also shows our step-by-step setup guide for the selected money model (Stripe Connect or the
 * organizer's own Stripe: accounts, webhook, Railway variables, test) and downloads the
 * organizer's own guide (English/Spanish HTML, printable to PDF) with only their tasks
 * (src/lib/editor/ticket-guides.ts, ticket-customer-guide.ts loaded on download). Returned as a plain `<PanelGroup>` element like the other groups.
 */
import { useState } from "react";
import { Copy, Database, Download, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { PanelGroup, PanelEyebrow } from "@/components/editor/shared/PanelGroup";
import { FieldRow } from "@/components/editor/shared/FieldRow";
import { PanelNote } from "@/components/editor/shared/PanelNote";
import { PanelCallout } from "@/components/editor/shared/PanelCallout";
import { i18nextEditor } from "@/i18n/i18n";
import { pluginSwitch } from "@shared/app-plugins";
import { isStripeAccountId, isStripePublishableKey, looksLikeStripeSecret, parseTicketDbUrl } from "@shared/ticket-store";
import { ChromeSegmented } from "@/components/editor/shared/ChromeSegmented";
import { provisionTicketDatabase, type TicketDatabase } from "@/lib/editor/ticket-database";
import { platformSetupSteps } from "@/lib/editor/ticket-guides";
import type { GuideLanguage } from "@/lib/editor/ticket-customer-guide";
import type { Page } from "@/types";

const t = (key: string, options?: Record<string, unknown>) => i18nextEditor.t(key, options);

function copy(text: string, done: string): void {
  void navigator.clipboard.writeText(text).then(
    () => { toast.success(done); },
    () => { toast.error(t("Couldn't copy to the clipboard")); },
  );
}

/** The site's https origin for the webhook hint, from its canonical URL; "" when unknown. */
function siteOrigin(page: Page): string {
  try {
    const url = new URL(page.canonical_url ?? "");
    return url.protocol === "https:" ? url.origin : "";
  } catch {
    return "";
  }
}

export function buildTicketStoreGroup(page: Page, updatePage: (updates: Partial<Page>) => void) {
  if (!pluginSwitch(page, "tickets")) return null;
  const dbUrl = parseTicketDbUrl(page.ticket_db_url);
  return (
    <PanelGroup
      key="ticket-store"
      id="ticket-store"
      title={t("Ticket store")}
      summary={dbUrl ? t("Database ready") : t("No database")}
      icon={Database}
    >
      <TicketStoreSettings page={page} updatePage={updatePage} />
    </PanelGroup>
  );
}

export function TicketStoreSettings({ page, updatePage }: { page: Page; updatePage: (updates: Partial<Page>) => void }) {
  const dbUrl = parseTicketDbUrl(page.ticket_db_url);
  const [busy, setBusy] = useState(false);
  const [pending, setPending] = useState<TicketDatabase | null>(null);
  const [confirmRotate, setConfirmRotate] = useState(false);
  const origin = siteOrigin(page);

  const provision = async (rotate: boolean) => {
    setBusy(true);
    try {
      const db = await provisionTicketDatabase(page.id, { rotate });
      // The URL is not a secret: save it at once, so a closed tab never loses the database.
      if (db.url !== page.ticket_db_url) updatePage({ ticket_db_url: db.url });
      setPending(db);
    } catch (error) {
      toast.error(t("The ticket database could not be set up"), { description: error instanceof Error ? error.message : String(error) });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-3">
      <PanelNote>
        {t("Orders and tickets are kept in this site's own Turso database, created here. It is separate from the festival app backend.")}
      </PanelNote>

      <PanelEyebrow>{t("Database")}</PanelEyebrow>
      {pending ? (
        <PanelCallout
          role="alert"
          lead={t("Copy the database token into the site's Railway variables now. It is shown only once and is never saved.")}
        >
          <FieldRow label="TURSO_AUTH_TOKEN">
            <Input readOnly value={pending.token} className="font-mono text-xs" onFocus={(e) => { e.currentTarget.select(); }} />
          </FieldRow>
          <div className="flex flex-wrap gap-2">
            <Button type="button" size="sm" variant="secondary" onClick={() => { copy(`TURSO_AUTH_TOKEN=${pending.token}`, t("Token copied")); }}>
              <Copy className="mr-2 h-4 w-4" aria-hidden />
              {t("Copy for Railway")}
            </Button>
            <Button type="button" size="sm" onClick={() => { setPending(null); toast.success(t("Publish the site after updating Railway.")); }}>
              {t("I saved it in Railway")}
            </Button>
          </div>
          <PanelNote tone="strong">
            {t("The database address is saved on this page and published with the site, so Railway only needs the token.")}
          </PanelNote>
        </PanelCallout>
      ) : dbUrl ? (
        <>
          <PanelNote tone="strong" className="break-all font-mono text-xs">{dbUrl}</PanelNote>
          <div className="flex flex-wrap gap-2">
            <Button type="button" size="sm" variant="secondary" disabled={busy} onClick={() => { void provision(false); }}>
              {busy && <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden />}
              {t("New token")}
            </Button>
            <Button type="button" size="sm" variant="ghost" disabled={busy} onClick={() => { setConfirmRotate(true); }}>
              {t("Replace every token")}
            </Button>
          </div>
        </>
      ) : (
        <Button type="button" size="sm" className="w-full" disabled={busy} onClick={() => { void provision(false); }}>
          {busy && <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden />}
          {t("Create database")}
        </Button>
      )}

      <PaymentSettings page={page} updatePage={updatePage} />

      <SetupGuides page={page} origin={origin} />

      <AlertDialog open={confirmRotate} onOpenChange={setConfirmRotate}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("Replace every database token?")}</AlertDialogTitle>
            <AlertDialogDescription>
              {t("Every earlier token stops working at once: the published site cannot sell tickets until you paste the new token into Railway.")}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t("Cancel")}</AlertDialogCancel>
            <AlertDialogAction onClick={() => { setConfirmRotate(false); void provision(true); }}>
              {t("Replace tokens")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

/**
 * Who takes the ticket money: the organizer's own Stripe account (their keys) or Stripe
 * Connect (the platform's keys with the organizer's connected account and an optional fee).
 * Only PUBLIC values are saved here: the publishable key (organizer's own Stripe) and the
 * account id (Connect; the platform's publishable key comes from the site's Railway variable
 * STRIPE_PUBLISHABLE_KEY, the same for every site). A secret key pasted by mistake is refused.
 */
function PaymentSettings({ page, updatePage }: { page: Page; updatePage: (updates: Partial<Page>) => void }) {
  const mode = page.ticket_stripe_mode === "connect" ? "connect" : "direct";
  const [keyDraft, setKeyDraft] = useState(page.ticket_stripe_publishable_key ?? "");
  const [accountDraft, setAccountDraft] = useState(page.ticket_stripe_account ?? "");
  const keyError = looksLikeStripeSecret(keyDraft)
    ? t("That is a SECRET key: never paste it here. Put it in the site's Railway variables (STRIPE_SECRET_KEY) and use the publishable key (pk_…) here.")
    : keyDraft.trim() && !isStripePublishableKey(keyDraft.trim()) ? t("Use the publishable key from Stripe → Developers → API keys: pk_live_… or pk_test_…") : undefined;
  const accountError = accountDraft.trim() && !isStripeAccountId(accountDraft.trim()) ? t("A connected account id looks like acct_…") : undefined;
  return (
    <>
      <PanelEyebrow>{t("Payments")}</PanelEyebrow>
      <FieldRow label={t("Who takes the money")}>
        <ChromeSegmented
          ariaLabel={t("Who takes the money")}
          value={mode}
          onChange={(value) => { updatePage({ ticket_stripe_mode: value }); }}
          options={[
            { value: "direct", label: t("Organizer's Stripe") },
            { value: "connect", label: t("Stripe Connect") },
          ]}
        />
      </FieldRow>
      <PanelNote>
        {mode === "connect"
          ? t("Payments go to the organizer's connected Stripe account through the platform account; the platform fee below (a percent of the order plus a fixed amount per ticket) is kept by the platform.")
          : t("Payments go straight to the organizer's own Stripe account, with their own keys.")}
      </PanelNote>
      {mode === "connect" ? (
        <PanelNote>
          {t("The platform's publishable key is the same for every site: it goes in the site's Railway variables as STRIPE_PUBLISHABLE_KEY (pk_live_… or pk_test_…, next to STRIPE_SECRET_KEY). Here you only need the organizer's connected account.")}
        </PanelNote>
      ) : (
      <FieldRow
        label={t("Publishable key")}
        help={t("Public: Stripe's payment form needs it on the page.")}
        error={keyError}
      >
        <Input
          value={keyDraft}
          placeholder="pk_live_…"
          spellCheck={false}
          autoComplete="off"
          className="font-mono text-xs"
          onChange={(e) => {
            const value = e.target.value;
            setKeyDraft(value);
            if (isStripePublishableKey(value.trim())) updatePage({ ticket_stripe_publishable_key: value.trim() });
            else if (!value.trim()) updatePage({ ticket_stripe_publishable_key: "" });
          }}
        />
      </FieldRow>
      )}
      {mode === "connect" && (
        <>
          <FieldRow label={t("Connected account")} help={t("The organizer's account in your Stripe Connect dashboard.")} error={accountError}>
            <Input
              value={accountDraft}
              placeholder="acct_…"
              spellCheck={false}
              autoComplete="off"
              className="font-mono text-xs"
              onChange={(e) => {
                const value = e.target.value;
                setAccountDraft(value);
                if (isStripeAccountId(value.trim())) updatePage({ ticket_stripe_account: value.trim() });
                else if (!value.trim()) updatePage({ ticket_stripe_account: "" });
              }}
            />
          </FieldRow>
          <div className="flex gap-3">
            <FieldRow label={t("Fee %")}>
              <Input
                type="number"
                min={0}
                max={100}
                step={0.1}
                className="w-24"
                value={page.ticket_fee_percent == null ? "" : String(page.ticket_fee_percent)}
                onChange={(e) => {
                  const n = e.target.value === "" ? undefined : Number(e.target.value);
                  if (n === undefined || (Number.isFinite(n) && n >= 0 && n <= 100)) updatePage({ ticket_fee_percent: n });
                }}
              />
            </FieldRow>
            <FieldRow label={t("Fixed fee per ticket (cents)")} help={t("€0.50 a ticket = 50.")}>
              <Input
                type="number"
                min={0}
                step={1}
                className="w-28"
                value={page.ticket_fee_fixed == null ? "" : String(page.ticket_fee_fixed)}
                onChange={(e) => {
                  const n = e.target.value === "" ? undefined : Math.floor(Number(e.target.value));
                  if (n === undefined || (Number.isFinite(n) && n >= 0 && n <= 100000)) updatePage({ ticket_fee_fixed: n });
                }}
              />
            </FieldRow>
          </div>
        </>
      )}
    </>
  );
}

/**
 * Our setup steps for this site's money model (English, admin how-to) and the organizer's
 * downloadable guide (their tasks only, assuming their Stripe already exists).
 */
function SetupGuides({ page, origin }: { page: Page; origin: string }) {
  const mode = page.ticket_stripe_mode === "connect" ? "connect" : "direct";
  const [language, setLanguage] = useState<GuideLanguage>("en");
  const steps = platformSetupSteps(mode, origin);
  const download = async () => {
    // The guide's text loads only when it is downloaded (keeps it out of the editor's startup).
    const { customerGuideFileName, customerGuideHtml } = await import("@/lib/editor/ticket-customer-guide");
    const siteName = page.title?.trim() || "";
    const html = customerGuideHtml({
      siteName,
      mode,
      origin,
      feeFixed: page.ticket_fee_fixed ?? undefined,
      feePercent: page.ticket_fee_percent ?? undefined,
      language,
    });
    const url = URL.createObjectURL(new Blob([html], { type: "text/html;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = customerGuideFileName(siteName, language);
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => { URL.revokeObjectURL(url); }, 1000);
  };
  return (
    <>
      <PanelEyebrow>{mode === "connect" ? t("Setup guide: Stripe Connect") : t("Setup guide: organizer's Stripe")}</PanelEyebrow>
      <ol className="space-y-2.5" aria-label={t("Setup steps")}>
        {steps.map((step, i) => (
          <li key={step.title} className="rounded-chrome-sm border border-chrome-line p-2.5">
            <p className="text-[12.5px] font-semibold text-chrome-ink">{`${String(i + 1)}. ${step.title}`}</p>
            <PanelNote tone="strong" className="mt-1 leading-relaxed">{step.body}</PanelNote>
            {step.copy && (
              <div className="mt-2 flex items-center gap-2">
                <code className="min-w-0 flex-1 break-all rounded bg-chrome-surface-3 px-1.5 py-1 font-mono text-[11px] text-chrome-ink">{step.copy}</code>
                <Button type="button" size="sm" variant="secondary" aria-label={t("Copy")} onClick={() => { copy(step.copy ?? "", t("Copied")); }}>
                  <Copy className="h-4 w-4" aria-hidden />
                </Button>
              </div>
            )}
          </li>
        ))}
      </ol>

      <PanelEyebrow>{t("Guide for the organizer")}</PanelEyebrow>
      <PanelNote>
        {t("A guide to send the organizer with what they do themselves (their Stripe already exists): link their Stripe, set up passes and emails, and run sales day to day. Open the file in a browser and print it to PDF if you prefer.")}
      </PanelNote>
      <div className="flex flex-wrap items-center gap-2">
        <ChromeSegmented
          ariaLabel={t("Guide language")}
          value={language}
          onChange={(value) => { setLanguage(value); }}
          options={[
            { value: "en", label: "English" },
            { value: "es", label: "Español" },
          ]}
        />
        <Button type="button" size="sm" onClick={() => { void download(); }}>
          <Download className="mr-2 h-4 w-4" aria-hidden />
          {t("Download organizer guide")}
        </Button>
      </div>
    </>
  );
}
