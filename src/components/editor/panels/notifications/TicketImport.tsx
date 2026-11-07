/**
 * @file TicketImport.tsx
 * @description "Ticket list" in the editor's Notifications tab (QR code wristbands
 * group): import a ticketing platform's export into the festival project
 * (`import_tickets()`, schema 14). Pick the platform (its source id keeps ticket ids
 * of different platforms apart), choose or drop the CSV, check the guessed columns, then
 * "Check" runs the import as a dry run and shows what it would do; "Import" runs
 * it for real with the same settings. Two review tables come from the file: each
 * ticket type's pass kind (schema 15: the same in the app, a different wristband
 * at the door) and each checkout team answer's team ("" = set at the desk).
 * Grouping "same email and name = one person" is off by default (a list of passes:
 * every ticket is a person). Importing again updates tickets in place; with "full
 * list" on, tickets the list no longer has are flagged for review, never deleted.
 * Uses the organizer's own session in the festival project.
 */
import { useMemo, useState, type ChangeEvent } from "react";
import { useTranslation } from "react-i18next";
import { FileUp } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { FieldRow } from "@/components/editor/shared/FieldRow";
import { PanelNote } from "@/components/editor/shared/PanelNote";
import { ChromeSwitchRow } from "@/components/editor/shared/ChromeSwitchRow";
import { MAX_TICKETS_PER_IMPORT, type OrganizerApi, type TicketImportReport } from "@/lib/public/organizer-api";
import {
  TICKET_FIELDS,
  TICKET_PLATFORMS,
  buildTicketRows,
  columnValues,
  guessMapping,
  guessPassKind,
  guessTeam,
  parseCsv,
  ticketSourceId,
  type TicketField,
  type TicketMapping,
} from "@/lib/editor/ticket-import";
import { describeError } from "./Announcements";

const NONE = "none";
const OTHER = "other";

/** The file's text (FileReader: every browser, and the test DOM, which has no Blob.text). */
function readText(file: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => { resolve(typeof reader.result === "string" ? reader.result : ""); };
    reader.onerror = () => { reject(reader.error ?? new Error("The file could not be read.")); };
    reader.readAsText(file);
  });
}

interface Parsed {
  fileName: string;
  headers: string[];
  data: string[][];
}

export function TicketImport({ api }: { api: OrganizerApi }) {
  const { t } = useTranslation("editor");
  const [platform, setPlatform] = useState<string>("tickettailor");
  const [otherName, setOtherName] = useState("");
  const [parsed, setParsed] = useState<Parsed | null>(null);
  const [mapping, setMapping] = useState<TicketMapping | null>(null);
  const [complete, setComplete] = useState(false);
  const [group, setGroup] = useState(false);
  // Overrides of the guessed pass kind per ticket type and team per checkout answer.
  const [passKinds, setPassKinds] = useState<Record<string, string>>({});
  const [teams, setTeams] = useState<Record<string, string>>({});
  const [preview, setPreview] = useState<TicketImportReport | null>(null);
  const [busy, setBusy] = useState(false);
  const [dragOver, setDragOver] = useState(false);

  const fieldLabels: Record<TicketField, string> = {
    external_id: t("Ticket id"),
    full_name: t("Full name"),
    first_name: t("First name"),
    last_name: t("Last name"),
    holder_email: t("Attendee email"),
    buyer_email: t("Buyer email"),
    buyer_name: t("Buyer name"),
    answer_name: t("Attendee's own name (their answer)"),
    ticket_type: t("Ticket type"),
    order_ref: t("Order"),
    status: t("Status"),
    team: t("Team"),
    dance_role: t("Dance role"),
    instagram: t("Instagram"),
  };

  const source = platform === OTHER ? ticketSourceId(otherName) : platform;
  const types = useMemo(() => (parsed && mapping ? columnValues(parsed.data, mapping.ticket_type) : []), [parsed, mapping]);
  const teamAnswers = useMemo(() => (parsed && mapping ? columnValues(parsed.data, mapping.team) : []), [parsed, mapping]);
  const built = useMemo(
    () => (parsed && mapping ? buildTicketRows(parsed.data, mapping, { passKinds, teams }) : null),
    [parsed, mapping, passKinds, teams],
  );
  const tooMany = built !== null && built.rows.length > MAX_TICKETS_PER_IMPORT;
  const ready = built !== null && built.rows.length > 0 && !tooMany && source !== "" && mapping?.external_id !== null;

  // Any change after a check makes the preview stale.
  const change = <T,>(set: (value: T) => void) => (value: T) => {
    set(value);
    setPreview(null);
  };

  const pickFile = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (file) void loadFile(file);
  };

  const loadFile = async (file: File) => {
    try {
      const rows = parseCsv(await readText(file));
      const [headers = [], ...data] = rows;
      setParsed({ fileName: file.name, headers, data });
      setMapping(guessMapping(headers));
      setPassKinds({});
      setTeams({});
      setPreview(null);
    } catch (err) {
      toast.error(describeError(err, t("Couldn't read the file.")));
    }
  };

  const run = async (dryRun: boolean) => {
    if (!built || !ready || !parsed) return;
    setBusy(true);
    try {
      const report = await api.importTickets(source, built.rows, { fileName: parsed.fileName, complete, dryRun, group });
      if (dryRun) setPreview(report);
      else {
        toast.success(t("Imported {{count}} tickets.", { count: report.tickets_new + report.tickets_updated + report.tickets_unchanged }));
        setPreview(null);
        setParsed(null);
        setMapping(null);
      }
    } catch (err) {
      toast.error(describeError(err, dryRun ? t("Couldn't check the list.") : t("Couldn't import the list.")));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-3">
      <PanelNote>
        {t("Import the ticket list from your ticketing platform. Each ticket becomes a person the entrance can find; tickets with the same email and name are one person. Attendees who sign in to the app with a ticket's email are linked to it automatically.")}
      </PanelNote>
      <FieldRow label={t("Platform")} help={t("Ticket ids are kept apart per platform, so lists from different platforms never collide.")}>
        <Select value={platform} onValueChange={(value) => { if (value) change(setPlatform)(value); }}>
          <SelectTrigger aria-label={t("Platform")}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {TICKET_PLATFORMS.map((p) => (
              <SelectItem key={p.id} value={p.id}>{p.id === "manual" ? t("Spreadsheet") : p.label}</SelectItem>
            ))}
            <SelectItem value={OTHER}>{t("Other platform")}</SelectItem>
          </SelectContent>
        </Select>
      </FieldRow>
      {platform === OTHER && (
        <FieldRow label={t("Platform name")} error={otherName.trim() && !source ? t("Use letters or numbers.") : undefined}>
          <Input value={otherName} maxLength={60} onChange={(e) => { change(setOtherName)(e.target.value); }} />
        </FieldRow>
      )}
      <label
        data-testid="ticket-drop"
        onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
        onDragLeave={() => { setDragOver(false); }}
        onDrop={(e) => {
          e.preventDefault();
          setDragOver(false);
          const file = e.dataTransfer.files[0];
          if (file) void loadFile(file);
        }}
        className={`flex cursor-pointer items-center justify-center gap-2 rounded-chrome border border-dashed px-3 py-3 text-[12.5px] font-semibold text-chrome-ink transition-colors ${
          dragOver ? "border-chrome-accent bg-chrome-accent-bg" : "border-chrome-line hover:border-chrome-line-strong"
        }`}
      >
        <FileUp className="h-4 w-4" aria-hidden />
        {parsed ? parsed.fileName : t("Choose or drop a CSV file")}
        <input type="file" accept=".csv,text/csv" className="sr-only" aria-label={t("Ticket list file")} onChange={pickFile} />
      </label>

      {parsed && mapping && (
        <div className="space-y-2" data-testid="ticket-mapping">
          <PanelNote>{t("Check which column holds each detail. Only the ticket id is required.")}</PanelNote>
          {TICKET_FIELDS.map((field) => (
            <FieldRow key={field} label={fieldLabels[field]} error={field === "external_id" && mapping.external_id === null ? t("Choose the column with the ticket id.") : undefined}>
              <Select
                value={mapping[field] === null ? NONE : String(mapping[field])}
                onValueChange={(value) => { change(setMapping)({ ...mapping, [field]: value === NONE || value === null ? null : Number(value) }); }}
              >
                <SelectTrigger aria-label={fieldLabels[field]}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={NONE}>{t("Not in the file")}</SelectItem>
                  {parsed.headers.map((header, index) => (
                    <SelectItem key={index} value={String(index)}>{header || t("Column {{n}}", { n: index + 1 })}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </FieldRow>
          ))}
          {built && (
            <PanelNote data-testid="ticket-count">
              {t("{{count}} tickets in the file", { count: built.rows.length })}
              {built.withoutId > 0 ? ` · ${t("{{count}} rows without a ticket id are left out", { count: built.withoutId })}` : ""}
            </PanelNote>
          )}
          {tooMany && <PanelNote tone="danger">{t("At most {{max}} tickets per import: split the file.", { max: MAX_TICKETS_PER_IMPORT })}</PanelNote>}
          {types.length > 0 && (
            <div className="space-y-1.5" data-testid="pass-kinds">
              <p className="text-[12.5px] font-semibold text-chrome-ink">{t("Pass kind of each ticket type")}</p>
              <PanelNote>{t("Passes of the same kind are the same in the app; at the door each kind gets its own wristband.")}</PanelNote>
              {types.map(({ value, count }) => (
                <FieldRow key={value} label={`${value} (${String(count)})`}>
                  <Input
                    value={passKinds[value] ?? guessPassKind(value)}
                    maxLength={40}
                    aria-label={t("Pass kind of {{type}}", { type: value })}
                    onChange={(e) => { change(setPassKinds)({ ...passKinds, [value]: e.target.value }); }}
                  />
                </FieldRow>
              ))}
            </div>
          )}
          {teamAnswers.length > 0 && (
            <div className="space-y-1.5" data-testid="team-answers">
              <p className="text-[12.5px] font-semibold text-chrome-ink">{t("Team of each answer")}</p>
              <PanelNote>{t("Leave it empty to set the team at the desk (/manage).")}</PanelNote>
              {teamAnswers.map(({ value, count }) => (
                <FieldRow key={value} label={`${value} (${String(count)})`}>
                  <Input
                    value={teams[value] ?? guessTeam(value)}
                    maxLength={80}
                    placeholder={t("No team yet")}
                    aria-label={t("Team for {{answer}}", { answer: value })}
                    onChange={(e) => { change(setTeams)({ ...teams, [value]: e.target.value }); }}
                  />
                </FieldRow>
              ))}
            </div>
          )}
          <ChromeSwitchRow
            label={t("Same email and same name are one person")}
            help={t("Only for lists with add-ons (a pass plus a workshop ticket). Off: every ticket is its own person.")}
            checked={group}
            onChange={change(setGroup)}
          />
          <ChromeSwitchRow
            label={t("This is the full list for this platform")}
            help={t("Tickets missing from it are flagged for review, never deleted. Leave it off for a partial export.")}
            checked={complete}
            onChange={change(setComplete)}
          />
          <Button type="button" size="sm" variant="secondary" className="w-full" disabled={busy || !ready} onClick={() => { void run(true); }}>
            {busy && !preview ? t("Checking…") : t("Check")}
          </Button>
        </div>
      )}

      {preview && <ImportPreview report={preview} />}
      {preview && (
        <Button type="button" size="sm" className="w-full" disabled={busy || !ready} onClick={() => { void run(false); }}>
          {busy ? t("Importing…") : t("Import")}
        </Button>
      )}
    </div>
  );
}

/** What the dry run says the import will do. */
function ImportPreview({ report }: { report: TicketImportReport }) {
  const { t } = useTranslation("editor");
  const lines: [string, number][] = [
    [t("New people"), report.people_created],
    [t("New tickets"), report.tickets_new],
    [t("Added to someone already in the list (same email and name)"), report.tickets_grouped],
    [t("Tickets updated"), report.tickets_updated],
    [t("Unchanged"), report.tickets_unchanged],
    [t("Cancelled now"), report.tickets_voided],
    [t("Missing from this full list (to review)"), report.tickets_missing_now],
    [t("App accounts linked"), report.accounts_linked],
    [t("App accounts with several matching tickets (they choose)"), report.accounts_ambiguous],
    [t("Emails that aren't valid (ticket kept without it)"), report.bad_emails],
    [t("Rows left out"), report.skipped],
  ];
  return (
    <div className="space-y-1 rounded-chrome border border-chrome-line p-2" data-testid="ticket-preview">
      <p className="text-[12.5px] font-semibold text-chrome-ink">{t("The import will:")}</p>
      <ul className="space-y-0.5 text-xs text-chrome-ink-2">
        {lines.filter(([, n]) => n > 0).map(([label, n]) => (
          <li key={label} className="flex justify-between gap-2">
            <span>{label}</span>
            <span className="font-semibold tabular-nums text-chrome-ink">{n}</span>
          </li>
        ))}
      </ul>
      {report.skipped_rows.length > 0 && (
        <PanelNote>
          {t("Left out: {{rows}}", {
            rows: report.skipped_rows
              .slice(0, 5)
              .map((r) => `${r.external_id ?? t("a row without a ticket id")} (${r.reason.replace(/_/g, " ")})`)
              .join(", "),
          })}
        </PanelNote>
      )}
    </div>
  );
}
