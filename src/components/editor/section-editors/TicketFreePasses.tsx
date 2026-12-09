/**
 * @file TicketFreePasses.tsx
 * @description The Ticket store section's "Free passes" block (owner 2026-12-03): give guests,
 * staff or artists a free ticket. Add people by hand (pass from the section's passes, name,
 * email, dance role) or import a CSV (name, email, role, pass), check the list, then give
 * them: each gets the ticket email with its QR code right away, in the editor's current
 * language. Free passes are EXTRA to a pass's seats. The given passes are listed (with
 * whether their email went out) and can be cancelled (the door refuses a cancelled ticket).
 * A pass can also be PAID IN CASH (owner 2026-12-09): same flow, with the amount paid (the
 * pass's price to start with, editable), but it takes a seat of its pass like a web sale, so a
 * full pass refuses it; the "Sold out" switch doesn't (it only stops web sales). Cancelling a
 * cash pass frees its seat. Everything lives in the site's ticket database: no Publish needed.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Download, Gift, Plus, Upload, X } from "lucide-react";
import { TICKET_DANCE_ROLES } from "@shared/ticket-store";
import { FieldRow } from "@/components/editor/shared/FieldRow";
import { ChromeSegmented } from "@/components/editor/shared/ChromeSegmented";
import { PanelNote } from "@/components/editor/shared/PanelNote";
import { ConfirmDialog } from "@/components/editor/shared/ConfirmDialog";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { formatTicketNumber, formatTicketPrice } from "@/lib/public/ticket-store";
import { parsePriceToCents } from "@shared/ticket-store";
import {
  FREE_PASS_CSV_TEMPLATE,
  cancelFreePass,
  cashAmountText,
  fetchFreePasses,
  freePassProblems,
  freePassesFromCsv,
  giveFreePasses,
  type FreePassDraft,
  type FreePassPayment,
  type FreePassProblem,
  type FreePassRow,
  type GivenFreePass,
} from "@/lib/editor/ticket-free-passes";

interface PassOption {
  id: string;
  name: string;
  /** Cents: what a cash pass is paid to start with. */
  price?: number;
}

/** The file's text (FileReader: every browser, and the test DOM, which has no Blob.text). */
function readText(file: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => { resolve(typeof reader.result === "string" ? reader.result : ""); };
    reader.onerror = () => { reject(reader.error ?? new Error("The file could not be read.")); };
    reader.readAsText(file);
  });
}

function saveFile(name: string, text: string): void {
  const url = URL.createObjectURL(new Blob([text], { type: "text/csv;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  URL.revokeObjectURL(url);
}

const EMPTY: FreePassDraft = { pass: "", name: "", email: "", role: "", payment: "free", amount: "" };

export function TicketFreePasses({ pageId, sectionId, passes, content, page, currency = "eur" }: {
  pageId?: string;
  sectionId: string;
  passes: readonly PassOption[];
  content: Record<string, unknown>;
  /** The store's currency (cash amounts). */
  currency?: string;
  /** The email's page fields in the editor's language (as Preview email sends them). */
  page?: Record<string, string>;
}) {
  const { t, i18n } = useTranslation("editor");
  const [draft, setDraft] = useState<FreePassDraft>({ ...EMPTY, pass: passes[0]?.id ?? "" });
  const [rows, setRows] = useState<FreePassRow[]>([]);
  const [given, setGiven] = useState<GivenFreePass[] | null>(null);
  const [error, setError] = useState("");
  const [note, setNote] = useState("");
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [cancelling, setCancelling] = useState<GivenFreePass | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);
  const passIds = passes.map((p) => p.id);
  const passName = (id: string) => passes.find((p) => p.id === id)?.name || id;
  const priceText = (id: string) => {
    const price = passes.find((p) => p.id === id)?.price;
    return typeof price === "number" ? cashAmountText(price) : "";
  };
  const money = (cents: number) => formatTicketPrice(cents, currency, i18n.language || undefined);
  /** "Paid in cash · €25.00" / "Free" for a row or a given pass. */
  const paymentText = (payment: FreePassPayment, cents: number | null) =>
    payment === "cash" ? `${t("Paid in cash")}${cents === null ? "" : ` · ${money(cents)}`}` : t("Free");

  const problemText: Record<FreePassProblem, string> = {
    name: t("name missing"),
    email: t("email not valid"),
    role: t("role missing"),
    pass: t("unknown pass"),
    amount: t("amount paid not valid"),
  };

  const load = useCallback(async () => {
    if (!pageId) return;
    try {
      setGiven(await fetchFreePasses(pageId, sectionId));
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }, [pageId, sectionId]);

  useEffect(() => { void load(); }, [load]);

  if (!pageId) return <PanelNote>{t("Save the page first to give free or cash passes.")}</PanelNote>;

  const draftProblems = freePassProblems(draft, passIds);
  const ready = rows.filter((r) => r.problems.length === 0);
  const busy = progress !== null;

  const addDraft = () => {
    setRows([...rows, { ...draft, name: draft.name.trim(), email: draft.email.trim(), problems: [] }]);
    setDraft({ ...EMPTY, pass: draft.pass, role: "", payment: draft.payment, amount: draft.payment === "cash" ? priceText(draft.pass) : "" });
  };

  const importCsv = async (file: File) => {
    setError("");
    setNote("");
    try {
      const imported = freePassesFromCsv(await readText(file), passes);
      setRows([...rows, ...imported]);
      setNote(t("{{count}} people read from {{file}}.", { count: imported.length, file: file.name }));
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  };

  const give = async () => {
    if (!ready.length) return;
    setError("");
    setNote("");
    setProgress({ done: 0, total: ready.length });
    try {
      const results = await giveFreePasses(pageId, page ?? {}, { id: sectionId, content }, ready, (done) => {
        setProgress({ done, total: ready.length });
      });
      const failed = ready.filter((_, i) => !results[i]?.ok);
      const noSeats = results.filter((r) => !r.ok && r.error === "no_seats").length;
      const unsent = results.filter((r) => r.ok && !r.emailed).length;
      // The given ones leave the list; the rest stay to fix or retry.
      setRows([...failed, ...rows.filter((r) => r.problems.length > 0)]);
      setNote([
        t("{{count}} passes given.", { count: results.filter((r) => r.ok).length }),
        failed.length ? t("{{count}} could not be given.", { count: failed.length }) : "",
        noSeats ? t("{{count}} paid in cash had no seat left on their pass.", { count: noSeats }) : "",
        unsent ? t("{{count}} emails could not be sent: check the list below.", { count: unsent }) : "",
      ].filter(Boolean).join(" "));
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setProgress(null);
      await load();
    }
  };

  return (
    <div className="space-y-4">
      <PanelNote>
        {t("Free passes don't use a pass's seats. Passes paid in cash do, like a web sale: a full pass refuses them (the Sold out switch doesn't). Each person gets the ticket email with the QR code right away, from the store's Sender email like its other ticket emails, in the editor's current language ({{language}}). No Publish needed.", { language: (page?.language ?? "en").toUpperCase() })}
      </PanelNote>

      <div className="space-y-3 rounded-chrome-sm border border-chrome-line p-3">
        <ChromeSegmented<FreePassPayment>
          ariaLabel={t("Payment")}
          value={draft.payment}
          options={[{ value: "free", label: t("Free") }, { value: "cash", label: t("Paid in cash") }]}
          onChange={(payment) => { setDraft({ ...draft, payment, amount: payment === "cash" ? priceText(draft.pass) : "" }); }}
        />
        <FieldRow label={t("Pass")} htmlFor={`${sectionId}-free-pass`}>
          <Select value={draft.pass} onValueChange={(v) => {
            const pass = v ?? "";
            setDraft({ ...draft, pass, amount: draft.payment === "cash" ? priceText(pass) : draft.amount });
          }}>
            <SelectTrigger id={`${sectionId}-free-pass`}><SelectValue placeholder={t("Choose a pass")} /></SelectTrigger>
            <SelectContent>
              {passes.map((p) => <SelectItem key={p.id} value={p.id}>{p.name || p.id}</SelectItem>)}
            </SelectContent>
          </Select>
        </FieldRow>
        <div className="grid grid-cols-2 gap-3">
          <FieldRow label={t("Full name")} htmlFor={`${sectionId}-free-name`}>
            <Input id={`${sectionId}-free-name`} value={draft.name} onChange={(e) => { setDraft({ ...draft, name: e.target.value }); }} />
          </FieldRow>
          <FieldRow label={t("Email")} htmlFor={`${sectionId}-free-email`}>
            <Input id={`${sectionId}-free-email`} type="email" value={draft.email} onChange={(e) => { setDraft({ ...draft, email: e.target.value }); }} />
          </FieldRow>
        </div>
        {draft.payment === "cash" && (
          <FieldRow label={t("Amount paid ({{currency}})", { currency: currency.toUpperCase() })} htmlFor={`${sectionId}-free-amount`}>
            <Input
              id={`${sectionId}-free-amount`}
              inputMode="decimal"
              className="w-28"
              value={draft.amount}
              aria-invalid={parsePriceToCents(draft.amount) === null}
              onChange={(e) => { setDraft({ ...draft, amount: e.target.value }); }}
            />
          </FieldRow>
        )}
        <FieldRow label={t("Dance role")} htmlFor={`${sectionId}-free-role`}>
          <Select value={draft.role} onValueChange={(v) => { setDraft({ ...draft, role: v ?? "" }); }}>
            <SelectTrigger id={`${sectionId}-free-role`}><SelectValue placeholder={t("Choose a role")} /></SelectTrigger>
            <SelectContent>
              {TICKET_DANCE_ROLES.map((r) => <SelectItem key={r} value={r}>{r}</SelectItem>)}
            </SelectContent>
          </Select>
        </FieldRow>
        <div className="flex flex-wrap gap-2">
          <Button type="button" size="sm" variant="secondary" disabled={draftProblems.length > 0 || busy} onClick={addDraft}>
            <Plus aria-hidden />
            {t("Add to the list")}
          </Button>
          <Button type="button" size="sm" variant="secondary" disabled={busy} onClick={() => { fileRef.current?.click(); }}>
            <Upload aria-hidden />
            {t("Import CSV")}
          </Button>
          <Button type="button" size="sm" variant="ghost" onClick={() => { saveFile("free-passes.csv", FREE_PASS_CSV_TEMPLATE); }}>
            <Download aria-hidden />
            {t("CSV template")}
          </Button>
          <input
            ref={fileRef}
            type="file"
            accept=".csv,text/csv"
            className="hidden"
            aria-label={t("CSV file of free passes")}
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = "";
              if (file) void importCsv(file);
            }}
          />
        </div>
        <PanelNote>{t("CSV columns: name, email, role (Leader, Follower or RoleRotation), pass (its name as in Passes), and paid (optional: empty = free, an amount or \"cash\" = paid in cash).")}</PanelNote>
      </div>

      {rows.length > 0 && (
        <div className="space-y-2">
          <ul className="space-y-1" aria-label={t("Free passes to give")}>
            {rows.map((row, i) => (
              <li key={`${row.email}-${String(i)}`} className="flex items-start gap-2 rounded-chrome-sm border border-chrome-line px-3 py-2 text-sm">
                <div className="min-w-0 flex-1">
                  <p className="font-semibold">{row.name || "—"}</p>
                  <p className="truncate text-chrome-ink-2">{[row.email, passName(row.pass), row.role].filter(Boolean).join(" · ")}</p>
                  <p className="text-xs text-chrome-ink-3">{paymentText(row.payment, row.payment === "cash" ? parsePriceToCents(row.amount) : null)}</p>
                  {row.problems.length > 0 && (
                    <PanelNote tone="danger">{row.problems.map((p) => problemText[p]).join(", ")}</PanelNote>
                  )}
                </div>
                <Button type="button" variant="ghost" size="icon" disabled={busy}
                  aria-label={t("Remove {{name}}", { name: row.name || row.email })}
                  onClick={() => { setRows(rows.filter((_, j) => j !== i)); }}>
                  <X aria-hidden />
                </Button>
              </li>
            ))}
          </ul>
          <Button type="button" size="sm" disabled={!ready.length || busy} onClick={() => { void give(); }}>
            <Gift aria-hidden />
            {progress
              ? t("Giving {{done}} of {{total}}…", { done: progress.done, total: progress.total })
              : t("Give {{count}} passes", { count: ready.length })}
          </Button>
        </div>
      )}

      {note && <PanelNote role="status">{note}</PanelNote>}
      {error && <PanelNote tone="danger" role="alert">{error}</PanelNote>}

      <div className="space-y-2">
        <p className="text-[12.5px] font-bold text-chrome-ink">{t("Given")}</p>
        {given === null && !error && <PanelNote>{t("Loading…")}</PanelNote>}
        {given !== null && given.length === 0 && <PanelNote>{t("No free or cash passes given yet.")}</PanelNote>}
        {given !== null && given.length > 0 && (
          <ul className="space-y-1" aria-label={t("Given free passes")}>
            {given.map((g) => (
              <li key={g.number} className="flex items-start gap-2 rounded-chrome-sm border border-chrome-line px-3 py-2 text-sm">
                <div className="min-w-0 flex-1">
                  <p className="font-semibold">
                    {g.name}
                    {g.status === "void" && <span className="ml-2 text-xs font-medium text-chrome-ink-3">{t("Cancelled")}</span>}
                  </p>
                  <p className="truncate text-chrome-ink-2">{[g.passName, g.role, g.email].filter(Boolean).join(" · ")}</p>
                  <p className="text-xs text-chrome-ink-3">{paymentText(g.payment, g.payment === "cash" ? g.amount : null)}</p>
                  <p className="font-mono text-xs text-chrome-ink-3">
                    {formatTicketNumber(g.number)}
                    <span className="ml-2 font-sans">{g.emailed ? t("Email sent") : t("Email not sent")}</span>
                  </p>
                </div>
                {g.status === "valid" && (
                  <Button type="button" variant="ghost" size="sm" onClick={() => { setCancelling(g); }}>
                    {t("Cancel")}
                  </Button>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>

      <ConfirmDialog
        target={cancelling}
        onClose={() => { setCancelling(null); }}
        onConfirm={(g) => {
          void (async () => {
            setError("");
            try {
              await cancelFreePass(pageId, sectionId, g.number);
            } catch (e) {
              setError(e instanceof Error ? e.message : String(e));
            }
            await load();
          })();
        }}
        title={(g) => g.payment === "cash" ? t("Cancel {{name}}'s cash pass?", { name: g.name }) : t("Cancel {{name}}'s free pass?", { name: g.name })}
        description={(g) => g.payment === "cash"
          ? t("The ticket stops working at the door and its seat is free again. Give back the cash yourself. This can't be undone.")
          : t("The ticket stops working at the door. This can't be undone; give a new free pass if needed.")}
        confirmLabel={t("Cancel pass")}
        cancelLabel={t("Keep it")}
      />
    </div>
  );
}
