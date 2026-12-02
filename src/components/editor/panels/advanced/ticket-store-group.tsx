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
 * It also lists the other Railway variables the published site needs (Stripe, Resend) and the
 * Stripe webhook address. Returned as a plain `<PanelGroup>` element like the other groups.
 */
import { useState } from "react";
import { Copy, Database, Loader2 } from "lucide-react";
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
import { parseTicketDbUrl } from "@shared/ticket-store";
import { provisionTicketDatabase, type TicketDatabase } from "@/lib/editor/ticket-database";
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

      <PanelEyebrow>{t("Railway variables")}</PanelEyebrow>
      <PanelNote>
        {t("Set these on the site's Railway service, then publish: TURSO_AUTH_TOKEN (above), STRIPE_SECRET_KEY, STRIPE_WEBHOOK_SECRET and RESEND_API_KEY (RESEND_FROM_EMAIL optional).")}
      </PanelNote>
      <PanelNote>
        {origin
          ? t("In Stripe → Developers → Webhooks, add {{url}} with the events checkout.session.completed, checkout.session.async_payment_succeeded, checkout.session.expired and charge.refunded.", { url: `${origin}/api/v1/tickets/stripe-webhook` })
          : t("In Stripe → Developers → Webhooks, add https://<your site>/api/v1/tickets/stripe-webhook with the events checkout.session.completed, checkout.session.async_payment_succeeded, checkout.session.expired and charge.refunded.")}
      </PanelNote>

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
