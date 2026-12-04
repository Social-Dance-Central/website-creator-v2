/**
 * @file TicketPromoCodes.tsx
 * @description The Ticket store section's "Promo codes" block (owner 2026-12-03): the section's
 * codes with their uses, and a form to make one. A code takes a FIXED amount off each ticket of
 * the chosen passes (all by default), with an optional use limit and end date; it never makes
 * a ticket free (Free passes do that). Codes live in the site's ticket database, not in the
 * page (page content is public), so they work right away, without a Publish.
 */
import { useCallback, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Pause, Play, Plus, Trash2 } from "lucide-react";
import { FieldRow } from "@/components/editor/shared/FieldRow";
import { PanelNote } from "@/components/editor/shared/PanelNote";
import { ConfirmDialog } from "@/components/editor/shared/ConfirmDialog";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { parsePriceToCents } from "@shared/ticket-store";
import { changePromoCode, createPromoCode, fetchPromoCodes, type TicketPromoCode } from "@/lib/editor/ticket-promo-codes";

interface PassOption {
  id: string;
  name: string;
}

/** "€10.00" in the section's currency. */
function money(cents: number, currency: string): string {
  try {
    return new Intl.NumberFormat(undefined, { style: "currency", currency: currency.toUpperCase() }).format(cents / 100);
  } catch {
    return `${(cents / 100).toFixed(2)} ${currency.toUpperCase()}`;
  }
}

/** The end of a picked day (YYYY-MM-DD) in the organizer's time zone, as epoch ms. */
function endOfDay(day: string): number | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return null;
  const ms = new Date(`${day}T23:59:59`).getTime();
  return Number.isFinite(ms) ? ms : null;
}

export function TicketPromoCodes({ pageId, sectionId, passes, currency }: {
  pageId?: string;
  sectionId: string;
  passes: readonly PassOption[];
  currency: string;
}) {
  const { t } = useTranslation("editor");
  const [codes, setCodes] = useState<TicketPromoCode[] | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [code, setCode] = useState("");
  const [amount, setAmount] = useState("");
  const [chosen, setChosen] = useState<Set<string> | null>(null);
  const [maxUses, setMaxUses] = useState("");
  const [until, setUntil] = useState("");
  const [deleting, setDeleting] = useState<TicketPromoCode | null>(null);

  const load = useCallback(async () => {
    if (!pageId) return;
    try {
      setCodes(await fetchPromoCodes(pageId, sectionId));
      setError("");
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }, [pageId, sectionId]);

  useEffect(() => { void load(); }, [load]);

  const run = async (work: () => Promise<void>) => {
    setBusy(true);
    setError("");
    try {
      await work();
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  const cents = parsePriceToCents(amount);
  const uses = maxUses.trim() ? Math.floor(Number(maxUses)) : null;
  const codeOk = /^[A-Za-z0-9_-]{3,32}$/.test(code.trim());
  const usesOk = uses === null || (Number.isInteger(uses) && uses >= 1);
  const passIds = chosen === null ? null : [...chosen];
  const canAdd = !!pageId && !busy && codeOk && cents !== null && cents > 0 && usesOk && (passIds === null || passIds.length > 0);

  const add = () => run(async () => {
    if (!pageId || cents === null) return;
    await createPromoCode(pageId, sectionId, {
      code: code.trim().toUpperCase(),
      amount: cents,
      passIds,
      maxUses: uses,
      expiresAt: until ? endOfDay(until) : null,
    });
    setCode("");
    setAmount("");
    setChosen(null);
    setMaxUses("");
    setUntil("");
  });

  const passNames = (ids: string[] | null) => (ids === null
    ? t("All passes")
    : ids.map((id) => passes.find((p) => p.id === id)?.name || id).join(", "));

  if (!pageId) return <PanelNote>{t("Save the page first to make promo codes.")}</PanelNote>;

  return (
    <div className="space-y-4">
      <PanelNote>
        {t("A code takes a fixed amount off each ticket of its passes, never below {{min}}. Codes work right away, no Publish needed.", { min: money(50, currency) })}
      </PanelNote>

      {codes === null && !error && <PanelNote>{t("Loading…")}</PanelNote>}
      {codes !== null && codes.length === 0 && <PanelNote>{t("No promo codes yet.")}</PanelNote>}
      {codes !== null && codes.length > 0 && (
        <ul className="space-y-2" aria-label={t("Promo codes")}>
          {codes.map((c) => {
            const expired = c.expiresAt !== null && c.expiresAt <= Date.now();
            const usedUp = c.maxUses !== null && c.uses >= c.maxUses;
            return (
              <li key={c.code} className="flex items-start gap-2 rounded-chrome-sm border border-chrome-line px-3 py-2">
                <div className="min-w-0 flex-1">
                  <p className="font-mono text-sm font-semibold tracking-wide">
                    {c.code}
                    {(!c.active || expired || usedUp) && (
                      <span className="ml-2 font-sans text-xs font-medium text-chrome-ink-3">
                        {!c.active ? t("Paused") : expired ? t("Ended") : t("Used up")}
                      </span>
                    )}
                  </p>
                  <p className="text-sm text-chrome-ink-2">
                    {`−${money(c.amount, currency)} · ${passNames(c.passIds)}`}
                  </p>
                  <p className="text-xs text-chrome-ink-3">
                    {c.maxUses !== null ? t("{{uses}} of {{max}} used", { uses: c.uses, max: c.maxUses }) : t("{{uses}} used", { uses: c.uses })}
                    {c.expiresAt !== null ? ` · ${t("until {{date}}", { date: new Date(c.expiresAt).toLocaleDateString() })}` : ""}
                  </p>
                </div>
                <Button
                  type="button" variant="ghost" size="icon" disabled={busy}
                  aria-label={c.active ? t("Pause {{code}}", { code: c.code }) : t("Resume {{code}}", { code: c.code })}
                  onClick={() => { void run(() => changePromoCode(pageId, sectionId, c.code, c.active ? "pause" : "resume")); }}
                >
                  {c.active ? <Pause aria-hidden /> : <Play aria-hidden />}
                </Button>
                <Button
                  type="button" variant="ghost" size="icon" disabled={busy}
                  aria-label={t("Delete {{code}}", { code: c.code })}
                  onClick={() => { setDeleting(c); }}
                >
                  <Trash2 aria-hidden className="text-chrome-danger" />
                </Button>
              </li>
            );
          })}
        </ul>
      )}

      <div className="space-y-3 rounded-chrome-sm border border-chrome-line p-3">
        <div className="grid grid-cols-2 gap-3">
          <FieldRow label={t("Code")} htmlFor={`${sectionId}-promo-code`}>
            <Input
              id={`${sectionId}-promo-code`}
              value={code}
              placeholder="EARLYBIRD"
              className="font-mono uppercase"
              maxLength={32}
              aria-invalid={code.trim() !== "" && !codeOk}
              onChange={(e) => { setCode(e.target.value.replace(/\s/g, "")); }}
            />
          </FieldRow>
          <FieldRow label={t("Off each ticket ({{currency}})", { currency: currency.toUpperCase() })} htmlFor={`${sectionId}-promo-amount`}>
            <Input
              id={`${sectionId}-promo-amount`}
              inputMode="decimal"
              value={amount}
              placeholder="10"
              aria-invalid={amount.trim() !== "" && (cents === null || cents <= 0)}
              onChange={(e) => { setAmount(e.target.value); }}
            />
          </FieldRow>
        </div>
        <FieldRow label={t("Passes")} help={t("The code only lowers the price of these passes.")}>
          <div className="space-y-1">
            <label className="flex cursor-pointer items-center gap-2 text-sm">
              <Checkbox checked={chosen === null} onCheckedChange={(v) => { setChosen(v ? null : new Set()); }} />
              {t("All passes")}
            </label>
            {chosen !== null && passes.map((p) => (
              <label key={p.id} className="flex cursor-pointer items-center gap-2 pl-6 text-sm">
                <Checkbox
                  checked={chosen.has(p.id)}
                  onCheckedChange={(v) => {
                    setChosen((current) => {
                      const next = new Set(current ?? []);
                      if (v) next.add(p.id); else next.delete(p.id);
                      return next;
                    });
                  }}
                />
                {p.name || p.id}
              </label>
            ))}
          </div>
        </FieldRow>
        <div className="grid grid-cols-2 gap-3">
          <FieldRow label={t("Max uses")} htmlFor={`${sectionId}-promo-max`} help={t("Empty: no limit.")}>
            <Input
              id={`${sectionId}-promo-max`}
              type="number"
              min={1}
              value={maxUses}
              aria-invalid={!usesOk}
              onChange={(e) => { setMaxUses(e.target.value); }}
            />
          </FieldRow>
          <FieldRow label={t("Valid until")} htmlFor={`${sectionId}-promo-until`} help={t("Empty: no end.")}>
            <Input id={`${sectionId}-promo-until`} type="date" value={until} onChange={(e) => { setUntil(e.target.value); }} />
          </FieldRow>
        </div>
        <Button type="button" size="sm" disabled={!canAdd} onClick={() => { void add(); }}>
          <Plus aria-hidden />
          {busy ? t("Saving…") : t("Add code")}
        </Button>
      </div>

      {error && <PanelNote tone="danger" role="alert">{error}</PanelNote>}

      <ConfirmDialog
        target={deleting}
        onClose={() => { setDeleting(null); }}
        onConfirm={(c) => { void run(() => changePromoCode(pageId, sectionId, c.code, "delete")); }}
        title={(c) => t("Delete {{code}}?", { code: c.code })}
        description={() => t("Buyers can no longer use it. Orders that already used it keep their discount.")}
        confirmLabel={t("Delete")}
        cancelLabel={t("Cancel")}
      />
    </div>
  );
}
