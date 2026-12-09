/**
 * @file TicketStoreEditor.tsx
 * @description Editor for the Ticket store section (Ticket store plugin): the event name,
 * the passes (name, price, seats, the pass kind the door sees, description, sold out), the
 * currency, whether each ticket asks for its own email (the dance role is always asked:
 * Leader, Follower or RoleRotation),
 * the tickets per order, and the ticket email template ({{placeholders}} filled by server.js).
 * Each pass keeps a STABLE id (`pass-xxxxxx`, frozen when the pass is added): sold tickets
 * keep it and capacity counts by it, so renaming a pass never resets its seats. Prices are
 * stored in cents. Everything here is public and published with the site; where the money
 * goes (Stripe) is an admin setting (Admin → Ticket store → Payments), and the secret keys
 * live only in the site's Railway service. A new section starts with one pass.
 */
import { useEffect, useState } from "react";
import { FileSpreadsheet, FileText, Mail, Ticket } from "lucide-react";
import { FieldRow } from "@/components/editor/shared/FieldRow";
import { ChromeItemList } from "@/components/editor/shared/ChromeItemList";
import { ChromeSwitchRow } from "@/components/editor/shared/ChromeSwitchRow";
import { PanelNote } from "@/components/editor/shared/PanelNote";
import { PanelDivision } from "@/components/editor/shared/PanelDivision";
import { TicketPromoCodes } from "./TicketPromoCodes";
import { TicketFreePasses } from "./TicketFreePasses";
import { TicketSales } from "./TicketSales";
import { CardBackgroundEditor, type CardBackgroundKeys, type CardBackgroundType } from "@/components/editor/shared/CardBackgroundEditor";
import { useTranslation } from "react-i18next";
import { ImageUpload } from "@/components/editor/shared/ImageUpload";
import { ColorField } from "@/components/editor/shared/ColorField";
import { hslToHex, sanitizeHex } from "@/lib/colors";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { parsePriceToCents as parsePrice, recommendedBookingFee } from "@shared/ticket-store";
import { previewTicketEmail } from "@/lib/editor/ticket-database";
import { doorListCsv, doorListFileName, doorListPrintHtml, fetchDoorList } from "@/lib/editor/ticket-door-list";
import type { TicketEmailPageFields } from "./section-editor-props";

interface TicketStoreEditorProps {
  sectionId: string;
  content: Record<string, unknown>;
  onContentChange: (updates: Record<string, unknown>) => void;
  pageId?: string;
  /** The page's branding for "Preview email". */
  emailPage?: TicketEmailPageFields;
}

interface PassDraft {
  id: string;
  name: string;
  description?: string;
  price: number;
  pass_kind?: string;
  capacity?: number | null;
  online_capacity?: number | null;
  sold_out?: boolean;
}

const PLACEHOLDERS = "{{name}}, {{buyer_name}}, {{event}}, {{ticket_count}}, {{order_total}}, {{tickets}}";

function str(value: unknown): string {
  return typeof value === "string" ? value : "";
}

/** A site color (hex, or the editor's HSL triplet) as #rrggbb, for the email color swatches. */
function siteColorHex(value: string | undefined, fallback = "#2f6bff"): string {
  const v = (value ?? "").trim();
  return sanitizeHex(v) ?? (/^\d/.test(v) ? hslToHex(v) : fallback);
}

function newPassId(): string {
  return `pass-${Math.random().toString(36).slice(2, 8)}`;
}

function toPasses(raw: unknown): PassDraft[] {
  return (Array.isArray(raw) ? raw : []).flatMap((p): PassDraft[] => {
    if (!p || typeof p !== "object") return [];
    const r = p as Record<string, unknown>;
    return [{
      id: typeof r.id === "string" && r.id ? r.id : newPassId(),
      name: str(r.name),
      description: str(r.description) || undefined,
      price: typeof r.price === "number" && Number.isFinite(r.price) ? Math.max(0, Math.round(r.price)) : 0,
      pass_kind: str(r.pass_kind) || undefined,
      capacity: typeof r.capacity === "number" ? r.capacity : null,
      online_capacity: typeof r.online_capacity === "number" ? r.online_capacity : undefined,
      sold_out: r.sold_out === true ? true : undefined,
    }];
  });
}

function showPrice(cents: number): string {
  return cents % 100 === 0 ? String(cents / 100) : (cents / 100).toFixed(2);
}

/** "1.5% + €0.75" in the section's currency. */
function feeLabel(percent: number, fixed: number, currency: string): string {
  let money: string;
  try {
    money = new Intl.NumberFormat("en", { style: "currency", currency: currency.toUpperCase() }).format(fixed / 100);
  } catch {
    money = `${(fixed / 100).toFixed(2)} ${currency.toUpperCase()}`;
  }
  return percent > 0 && fixed > 0 ? `${String(percent)}% + ${money}` : percent > 0 ? `${String(percent)}%` : money;
}

/** A price field that keeps what is being typed and stores cents once it reads as a price. */
function PriceInput({ cents, onChange, label }: { cents: number; onChange: (cents: number) => void; label: string }) {
  const [draft, setDraft] = useState(showPrice(cents));
  useEffect(() => {
    setDraft((current) => (parsePrice(current) === cents ? current : showPrice(cents)));
  }, [cents]);
  return (
    <Input
      inputMode="decimal"
      className="w-24"
      aria-label={label}
      value={draft}
      aria-invalid={parsePrice(draft) === null}
      onChange={(e) => {
        setDraft(e.target.value);
        const parsed = parsePrice(e.target.value);
        if (parsed !== null) onChange(parsed);
      }}
      onBlur={() => { setDraft(showPrice(cents)); }}
    />
  );
}

function saveFile(name: string, type: string, text: string): void {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => { URL.revokeObjectURL(url); }, 10_000);
}

/**
 * "Door list": every ticket this section sold, from the site's own ticket database (read by the
 * editor's server), as CSV (all tickets, refunded ones marked void) or as a printable A4 list
 * (valid tickets by pass, "Save as PDF" in the print dialog). Nothing is kept by the editor.
 */
function DoorList({ pageId, sectionId, title }: { pageId?: string; sectionId: string; title: string }) {
  const [busy, setBusy] = useState<"csv" | "pdf" | null>(null);
  const [error, setError] = useState("");
  const run = async (kind: "csv" | "pdf") => {
    if (!pageId) return;
    // Open the print tab inside the click (popup blockers), fill it once the list is read.
    const tab = kind === "pdf" ? window.open("", "_blank") : null;
    setBusy(kind);
    setError("");
    try {
      const tickets = await fetchDoorList(pageId, sectionId);
      if (kind === "csv") {
        saveFile(doorListFileName(title, "csv"), "text/csv;charset=utf-8", doorListCsv(tickets));
      } else {
        const html = doorListPrintHtml(tickets, { title });
        if (tab) tab.location.href = URL.createObjectURL(new Blob([html], { type: "text/html;charset=utf-8" }));
        else saveFile(doorListFileName(title, "html"), "text/html;charset=utf-8", html);
      }
    } catch (e) {
      tab?.close();
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(null);
    }
  };
  return (
    <FieldRow label="Door list" help="Everyone who bought a ticket in this section, read from the site's ticket database. CSV for spreadsheets (refunded tickets marked void); PDF opens a printable A4 list by pass with tick boxes: choose Save as PDF in the print dialog.">
      <div className="flex flex-wrap gap-2">
        <Button type="button" variant="secondary" size="sm" disabled={!pageId || busy !== null} onClick={() => { void run("csv"); }}>
          <FileSpreadsheet aria-hidden />
          {busy === "csv" ? "Reading…" : "Download CSV"}
        </Button>
        <Button type="button" variant="secondary" size="sm" disabled={!pageId || busy !== null} onClick={() => { void run("pdf"); }}>
          <FileText aria-hidden />
          {busy === "pdf" ? "Reading…" : "PDF (print)"}
        </Button>
      </div>
      {error && <PanelNote tone="danger" role="alert" className="mt-2">{error}</PanelNote>}
    </FieldRow>
  );
}

/**
 * "Preview email": the ticket email exactly as the published site sends it (rendered by the
 * editor's server with the site's own email code), for these settings and made-up tickets.
 * Shown in a sandboxed frame (no scripts, no links followed in the editor).
 */
function EmailPreview({ pageId, sectionId, content, page }: {
  pageId?: string;
  sectionId: string;
  content: Record<string, unknown>;
  page?: TicketEmailPageFields;
}) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [email, setEmail] = useState<{ subject: string; html: string } | null>(null);
  const [error, setError] = useState("");
  const show = async () => {
    if (!pageId) return;
    setBusy(true);
    setError("");
    try {
      setEmail(await previewTicketEmail(pageId, { ...page }, { id: sectionId, content }));
      setOpen(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="space-y-2">
      <Button type="button" variant="secondary" size="sm" disabled={!pageId || busy} onClick={() => { void show(); }}>
        <Mail aria-hidden />
        {busy ? "Making the preview…" : "Preview email"}
      </Button>
      {error && <PanelNote tone="danger" role="alert">{error}</PanelNote>}
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-[720px]">
          <DialogHeader>
            <DialogTitle>Ticket email preview</DialogTitle>
            <DialogDescription>
              {email ? `Subject: ${email.subject}` : ""} · Made-up tickets for your passes; this is what a buyer{page?.language ? ` ordering in ${page.language.toUpperCase()}` : ""} receives.
            </DialogDescription>
          </DialogHeader>
          {email && (
            <iframe
              title="Ticket email preview"
              sandbox=""
              srcDoc={email.html}
              className="h-[70vh] w-full rounded-chrome-sm border border-chrome-line bg-white"
            />
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}

/** The ticket email's logo band: a card background (keys as the card's `card_*`), without video. */
const LOGO_BACKGROUND_KEYS: CardBackgroundKeys = {
  type: "ticket_email_logo_background_type",
  color: "ticket_email_logo_background_color",
  gradientStart: "ticket_email_logo_gradient_start",
  gradientEnd: "ticket_email_logo_gradient_end",
  image: "ticket_email_logo_background_image",
  imageFocal: "ticket_email_logo_background_image_focal",
  video: "ticket_email_logo_background_video",
  overlay: "ticket_email_logo_overlay_opacity",
  hideBorder: "ticket_email_logo_hide_border",
};
const LOGO_BACKGROUND_TYPES: readonly CardBackgroundType[] = ["default", "transparent", "solid", "gradient", "image"];
const LOGO_BACKGROUND_TYPE_SET = new Set<string>(LOGO_BACKGROUND_TYPES);

export default function TicketStoreEditor({ sectionId, content, onContentChange, pageId, emailPage }: TicketStoreEditorProps) {
  const { t } = useTranslation("editor");
  const passes = toPasses(content.ticket_passes);
  const currency = str(content.ticket_currency) || "eur";
  const max = typeof content.ticket_max_tickets === "number" ? content.ticket_max_tickets : 10;

  // A new section: one pass, euros.
  useEffect(() => {
    if (content.ticket_passes === undefined) {
      onContentChange({
        ticket_passes: [{ id: newPassId(), name: "Full pass", price: 15000, pass_kind: "Full" }],
        ticket_currency: "eur",
        ticket_max_tickets: 10,
      });
    }
    // Only on first mount of an empty section.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // A section with only a color set (before the type existed) is Solid.
  const logoBackgroundType: CardBackgroundType = LOGO_BACKGROUND_TYPE_SET.has(str(content.ticket_email_logo_background_type))
    ? (content.ticket_email_logo_background_type as CardBackgroundType)
    : str(content.ticket_email_logo_bg) ? "solid" : "default";

  const setPasses = (next: PassDraft[]) => { onContentChange({ ticket_passes: next }); };
  const patchPass = (index: number, patch: Partial<PassDraft>) => {
    setPasses(passes.map((p, i) => (i === index ? { ...p, ...patch } : p)));
  };
  const reorder = (from: number, to: number) => {
    const next = [...passes];
    const [moved] = next.splice(from, 1);
    if (moved) next.splice(to, 0, moved);
    setPasses(next);
  };

  return (
    <div className="space-y-2">
      {/* Opened on demand: it reads the site's ticket database. */}
      <PanelDivision title={t("Sales")}>
        <TicketSales pageId={pageId} sectionId={sectionId} passes={passes.map((p) => ({ id: p.id, name: p.name, capacity: p.capacity }))} currency={currency} />
      </PanelDivision>
      <PanelDivision title={t("Passes")} summary={`${String(passes.length)} · ${currency.toUpperCase()}`} defaultOpen>
        <div className="space-y-4 pb-3">
          <PanelNote>Prices in the currency below. Seats: leave empty for no limit. Pass type is what the door sees (e.g. Full, Party).</PanelNote>
          <ChromeItemList
            items={passes}
            getKey={(p) => p.id}
            onReorder={reorder}
            onAdd={() => { setPasses([...passes, { id: newPassId(), name: "", price: 0 }]); }}
            addLabel="Add pass"
            emptyLabel="No passes yet."
            renderItem={(pass, index) => ({
              icon: <Ticket />,
              label: pass.name || `Pass ${String(index + 1)}`,
              onDelete: () => { setPasses(passes.filter((_, i) => i !== index)); },
              name: (
                <Input
                  value={pass.name}
                  onChange={(e) => { patchPass(index, { name: e.target.value }); }}
                  placeholder="Full pass"
                  aria-label={`Name of pass ${String(index + 1)}`}
                />
              ),
              control: (
                <div className="flex flex-col gap-2">
                  <div className="flex flex-wrap items-end gap-2">
                    <div className="flex flex-col gap-1">
                      <span className="text-[11px] font-semibold uppercase tracking-wide text-chrome-ink-3" aria-hidden>{`Price (${currency.toUpperCase()})`}</span>
                      <PriceInput cents={pass.price} onChange={(price) => { patchPass(index, { price }); }} label={`Price of pass ${String(index + 1)}`} />
                    </div>
                    <div className="flex flex-col gap-1">
                      <span className="text-[11px] font-semibold uppercase tracking-wide text-chrome-ink-3" aria-hidden>Seats</span>
                      <Input
                        type="number"
                        min={0}
                        className="w-24"
                        placeholder="No limit"
                        aria-label={`Seats of pass ${String(index + 1)}`}
                        value={pass.capacity == null ? "" : String(pass.capacity)}
                        onChange={(e) => {
                          const n = e.target.value === "" ? null : Math.max(0, Math.floor(Number(e.target.value)));
                          patchPass(index, { capacity: n === null || Number.isFinite(n) ? n : null });
                        }}
                      />
                    </div>
                    <div className="flex flex-col gap-1">
                      <span className="text-[11px] font-semibold uppercase tracking-wide text-chrome-ink-3" aria-hidden>Online seats</span>
                      <Input
                        type="number"
                        min={0}
                        className="w-24"
                        placeholder="All"
                        title="Seats the website may sell. Passes paid in cash still count toward Seats only."
                        aria-label={`Online seats of pass ${String(index + 1)}`}
                        value={pass.online_capacity == null ? "" : String(pass.online_capacity)}
                        onChange={(e) => {
                          const n = e.target.value === "" ? null : Math.max(0, Math.floor(Number(e.target.value)));
                          patchPass(index, { online_capacity: n !== null && Number.isFinite(n) ? n : undefined });
                        }}
                      />
                    </div>
                    <div className="flex flex-col gap-1">
                      <span className="text-[11px] font-semibold uppercase tracking-wide text-chrome-ink-3" aria-hidden>Pass type</span>
                      <Input
                        className="w-28"
                        placeholder="Full"
                        aria-label={`Pass type of pass ${String(index + 1)}`}
                        value={pass.pass_kind ?? ""}
                        onChange={(e) => { patchPass(index, { pass_kind: e.target.value || undefined }); }}
                      />
                    </div>
                  </div>
                  <Input
                    placeholder="Description (optional)"
                    aria-label={`Description of pass ${String(index + 1)}`}
                    value={pass.description ?? ""}
                    onChange={(e) => { patchPass(index, { description: e.target.value || undefined }); }}
                  />
                  <ChromeSwitchRow
                    label="Sold out"
                    help="Stop selling this pass on the website now, even with seats left. Passes paid in cash can still be given."
                    checked={pass.sold_out === true}
                    onChange={(checked) => { patchPass(index, { sold_out: checked || undefined }); }}
                  />
                </div>
              ),
            })}
          />

          <FieldRow label="Currency" help="Three-letter code, e.g. EUR, GBP, USD.">
            <Input
              className="w-24 uppercase"
              maxLength={3}
              value={currency.toUpperCase()}
              onChange={(e) => {
                const code = e.target.value.toLowerCase().replace(/[^a-z]/g, "");
                onContentChange({ ticket_currency: code });
              }}
            />
          </FieldRow>

        </div>
      </PanelDivision>
      <PanelDivision title={t("Ticket store settings")} defaultOpen>
        <div className="space-y-4 pb-3">
          <FieldRow label="Event name" help="In the ticket email ({{event}}) and on the buyer's payment. Empty = the site name. The section's heading and intro are its Title & subtitle.">
            <Input value={str(content.ticket_event_name)} onChange={(e) => { onContentChange({ ticket_event_name: e.target.value }); }} placeholder="Bachata Fest 2027" />
          </FieldRow>

          <PanelNote>Every ticket asks its holder's dance role (required): Leader, Follower or RoleRotation.</PanelNote>

          <ChromeSwitchRow
            label="Ask each ticket's email"
            help="Optional on the form: that person gets their own ticket by email too."
            checked={content.ticket_ask_holder_email === true}
            onChange={(checked) => { onContentChange({ ticket_ask_holder_email: checked }); }}
          />

          <ChromeSwitchRow
            label="Ask to accept the terms"
            help="A box buyers must tick before paying: “I accept the terms and conditions.” The site records it with the order and on the Stripe payment."
            checked={content.ticket_terms === true}
            onChange={(checked) => { onContentChange({ ticket_terms: checked || undefined }); }}
          />
          {content.ticket_terms === true && (
            <FieldRow label="Terms page" help="The page “terms and conditions” links to: a full https:// address or a page of this site (/legal/terms). Opens in a new tab. Empty: no link.">
              <Input value={str(content.ticket_terms_url)} placeholder="/legal/terms" aria-label="Terms page"
                onChange={(e) => { onContentChange({ ticket_terms_url: e.target.value || undefined }); }} />
            </FieldRow>
          )}

          <ChromeSwitchRow
            label="Non-refundable notice"
            help="A box buyers must tick before paying: “Tickets are non-refundable, only transferable.” Recorded with the order and on the Stripe payment."
            checked={content.ticket_non_refundable === true}
            onChange={(checked) => { onContentChange({ ticket_non_refundable: checked || undefined }); }}
          />
          {content.ticket_non_refundable === true && (
            <FieldRow label="Transfer policy page" help="The page “transferable” links to (how to pass a ticket to someone else): https:// or a page of this site. Empty: no link.">
              <Input value={str(content.ticket_non_refundable_url)} placeholder="/legal/refunds" aria-label="Transfer policy page"
                onChange={(e) => { onContentChange({ ticket_non_refundable_url: e.target.value || undefined }); }} />
            </FieldRow>
          )}

          <ChromeSwitchRow
            label="Pass fees on to buyers"
            help="Buyers pay a booking fee on each paid ticket, so the organizer receives the full ticket price. Recommended: Stripe's European card fee + €0.50 per ticket, grossed up (Stripe also takes its percent of the fee)."
            checked={content.ticket_pass_fees === true}
            onChange={(checked) => {
              const fee = recommendedBookingFee(currency);
              onContentChange(checked && content.ticket_booking_fee_percent === undefined && content.ticket_booking_fee_fixed === undefined
                ? { ticket_pass_fees: true, ticket_booking_fee_percent: fee.percent, ticket_booking_fee_fixed: fee.fixed }
                : { ticket_pass_fees: checked });
            }}
          />
          {content.ticket_pass_fees === true && (() => {
            const percent = typeof content.ticket_booking_fee_percent === "number" ? content.ticket_booking_fee_percent : 0;
            const fixed = typeof content.ticket_booking_fee_fixed === "number" ? content.ticket_booking_fee_fixed : 0;
            const recommended = recommendedBookingFee(currency);
            const example = passes.find((p) => p.price > 0)?.price ?? 0;
            const exampleFee = example > 0 ? Math.round(example * percent / 100) + fixed : 0;
            return (
              <div className="space-y-2 rounded-lg border border-chrome-line p-3">
                <div className="flex flex-wrap items-end gap-3">
                  <div className="flex flex-col gap-1">
                    <span className="text-[11px] font-semibold uppercase tracking-wide text-chrome-ink-3" aria-hidden>Percent</span>
                    <Input
                      type="number"
                      min={0}
                      max={50}
                      step={0.01}
                      className="w-24"
                      aria-label="Booking fee percent"
                      value={String(percent)}
                      onChange={(e) => {
                        const n = Number(e.target.value);
                        if (e.target.value !== "" && Number.isFinite(n) && n >= 0 && n <= 50) onContentChange({ ticket_booking_fee_percent: n });
                      }}
                    />
                  </div>
                  <div className="flex flex-col gap-1">
                    <span className="text-[11px] font-semibold uppercase tracking-wide text-chrome-ink-3" aria-hidden>{`Per ticket (${currency.toUpperCase()})`}</span>
                    <PriceInput cents={fixed} onChange={(cents) => { onContentChange({ ticket_booking_fee_fixed: cents }); }} label="Booking fee per ticket" />
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    onClick={() => { onContentChange({ ticket_booking_fee_percent: recommended.percent, ticket_booking_fee_fixed: recommended.fixed }); }}
                  >
                    {`Use recommended (${feeLabel(recommended.percent, recommended.fixed, currency)})`}
                  </Button>
                </div>
                <PanelNote>
                  {example > 0
                    ? `Booking fee ${feeLabel(percent, fixed, currency)} per paid ticket: on a ${showPrice(example)} ${currency.toUpperCase()} ticket the buyer pays ${showPrice(exampleFee)} more. The recommendation covers standard European cards. Premium, business and non-European cards cost Stripe more (up to ~3.25%), so raise the percent if you expect many international buyers.`
                    : `Booking fee ${feeLabel(percent, fixed, currency)} per paid ticket. Stripe's fee varies with the card, so you may set any value.`}
                </PanelNote>
              </div>
            );
          })()}

          <FieldRow label="Tickets per order" help="Most tickets one buyer can order at once (1–20).">
            <Input
              type="number"
              min={1}
              max={20}
              className="w-24"
              value={String(max)}
              onChange={(e) => {
                const n = Math.floor(Number(e.target.value));
                if (Number.isFinite(n)) onContentChange({ ticket_max_tickets: Math.min(Math.max(n, 1), 20) });
              }}
            />
          </FieldRow>

          <FieldRow label="Ticket email subject">
            <Input
              value={str(content.ticket_email_subject)}
              placeholder="Your tickets for {{event}}"
              onChange={(e) => { onContentChange({ ticket_email_subject: e.target.value }); }}
            />
          </FieldRow>
          <FieldRow label="Ticket email" help={`Placeholders: ${PLACEHOLDERS}. {{tickets}} is where the tickets with their QR codes go (added at the end if missing). Its logo, colors and banner are under Style. For another language, switch the editor to it and write that language's subject and text here; buyers get the email in the language they ordered in.`}>
            <Textarea
              rows={7}
              value={str(content.ticket_email_body)}
              placeholder={"Hi {{name}},\n\nThank you for your order! Here are your tickets for {{event}}.\n\n{{tickets}}\n\nShow the QR code at the entrance."}
              onChange={(e) => { onContentChange({ ticket_email_body: e.target.value }); }}
            />
          </FieldRow>
          <FieldRow label="Sender email" help="The address every ticket email comes from: purchases and free passes. Its domain must be verified for sending. Empty: noreply@socialdancecentral.com.">
            <Input type="email" value={str(content.ticket_email_from_email)} placeholder="tickets@yourfestival.com" onChange={(e) => { onContentChange({ ticket_email_from_email: e.target.value.trim() || undefined }); }} />
          </FieldRow>
          <FieldRow label="Sender name" help="Shown as who the email is from.">
            <Input value={str(content.ticket_email_from_name)} placeholder="Bachata Fest" onChange={(e) => { onContentChange({ ticket_email_from_name: e.target.value }); }} />
          </FieldRow>
          <FieldRow label="Reply-to email" help="Where buyers' replies go.">
            <Input type="email" value={str(content.ticket_email_reply_to)} placeholder="info@yourfestival.com" onChange={(e) => { onContentChange({ ticket_email_reply_to: e.target.value }); }} />
          </FieldRow>
          <FieldRow label="Event dates in the email" help="Leave empty to use the page's hero dates. Set it when this section sells a different event.">
            <Input
              value={str(content.ticket_email_dates)}
              placeholder="Same as the hero dates"
              onChange={(e) => { onContentChange({ ticket_email_dates: e.target.value || undefined }); }}
            />
          </FieldRow>
          <FieldRow label="Event location in the email" help="Leave empty to use the page's hero location. Links to a map in the email.">
            <Input
              value={str(content.ticket_email_location)}
              placeholder={emailPage?.location_text || "Same as the hero location"}
              onChange={(e) => { onContentChange({ ticket_email_location: e.target.value || undefined }); }}
            />
          </FieldRow>
          <DoorList pageId={pageId} sectionId={sectionId} title={str(content.ticket_event_name) || emailPage?.title || "Tickets"} />

        </div>
      </PanelDivision>
      <PanelDivision title={t("Style")} defaultOpen>
        <div className="space-y-4 pb-3">
          <FieldRow label="Ticket color" help="The ticket icons and the Pay buttons on the site (including Stripe's payment form), and the pass bands, the line under the logo and highlights in the email. Empty: the site's main color.">
            <ColorField
              value={str(content.ticket_email_color) || undefined}
              defaultValue={siteColorHex(emailPage?.color_primary)}
              onChange={(v) => { onContentChange({ ticket_email_color: v || undefined }); }}
              allowUnset
              placeholder="Site color"
              size="md"
            />
          </FieldRow>
          <FieldRow label="Payment form fields" help="The fields and payment choices in Stripe's payment form. Stripe can't make them see-through, so pick a color that sits well on the section's background (e.g. a dark tone of its photo). Empty: automatic, from the color behind the form.">
            <ColorField
              value={str(content.ticket_form_field_color) || undefined}
              defaultValue="#393939"
              onChange={(v) => { onContentChange({ ticket_form_field_color: v || undefined }); }}
              allowUnset
              placeholder="Automatic"
              size="md"
            />
          </FieldRow>
          <ImageUpload
            label="Email logo"
            value={str(content.ticket_email_logo)}
            onChange={(url) => { onContentChange({ ticket_email_logo: url || undefined }); }}
            pageId={pageId}
          />
          <PanelNote>{str(content.ticket_email_logo) ? "The email shows this logo instead of the site's." : "Empty: the email shows the site's logo. Upload another to use it in the email only."}</PanelNote>
          <CardBackgroundEditor
            hideHeading
            keys={LOGO_BACKGROUND_KEYS}
            types={LOGO_BACKGROUND_TYPES}
            idPrefix="ticket-logo-bg"
            label={t("Logo background")}
            help={t("Behind the logo at the top of the ticket email. Mail apps that can't show gradients or images (Outlook) show a plain color.")}
            defaultLabel={t("Theme default")}
            showBorderToggle={false}
            backgroundType={logoBackgroundType}
            backgroundColor={str(content.ticket_email_logo_background_color) || str(content.ticket_email_logo_bg) || undefined}
            gradientStart={str(content.ticket_email_logo_gradient_start) || undefined}
            gradientEnd={str(content.ticket_email_logo_gradient_end) || undefined}
            gradientStartDefault={siteColorHex(emailPage?.color_primary)}
            gradientEndDefault={siteColorHex(emailPage?.color_background, "#ffffff")}
            backgroundImage={str(content.ticket_email_logo_background_image) || undefined}
            backgroundImageFocal={content.ticket_email_logo_background_image_focal as { x: number; y: number } | undefined}
            overlayOpacity={typeof content.ticket_email_logo_overlay_opacity === "number" ? content.ticket_email_logo_overlay_opacity : undefined}
            pageId={pageId}
            // The first change moves a color set before the type existed onto the card-style keys.
            onChange={(updates) => { onContentChange(content.ticket_email_logo_bg ? { ticket_email_logo_background_type: logoBackgroundType, ticket_email_logo_background_color: content.ticket_email_logo_bg, ticket_email_logo_bg: undefined, ...updates } : updates); }}
          />
          <ChromeSwitchRow
            label="Show banner image"
            help="A wide image under the logo. Off: the email shows only the logo."
            checked={content.ticket_email_banner === true}
            onChange={(on) => { onContentChange({ ticket_email_banner: on || undefined }); }}
          />
          {content.ticket_email_banner === true && (
            <>
              <ImageUpload
                label="Banner image"
                value={str(content.ticket_email_banner_image)}
                onChange={(url) => { onContentChange({ ticket_email_banner_image: url || undefined }); }}
                pageId={pageId}
              />
              <PanelNote>{str(content.ticket_email_banner_image) ? "The email shows this banner." : "Empty: the email shows the site's Social / OG image (Analytics tab). Upload one to use a different banner."}</PanelNote>
            </>
          )}
          <EmailPreview pageId={pageId} sectionId={sectionId} content={content} page={emailPage} />
        </div>
      </PanelDivision>
      {/* Opened on demand: it reads the site's ticket database. */}
      <PanelDivision title={t("Promo codes")}>
        <TicketPromoCodes pageId={pageId} sectionId={sectionId} passes={passes.map((p) => ({ id: p.id, name: p.name }))} currency={currency} />
      </PanelDivision>
      {/* Opened on demand: it reads the site's ticket database. */}
      <PanelDivision title={t("Free & cash passes")}>
        <TicketFreePasses pageId={pageId} sectionId={sectionId} passes={passes.map((p) => ({ id: p.id, name: p.name, price: p.price }))} content={content} page={{ ...emailPage }} currency={currency} />
      </PanelDivision>
      <PanelNote>Payments and the ticket database are set up by an admin in Admin → Ticket store. Publish after changing passes or prices.</PanelNote>
    </div>
  );
}
