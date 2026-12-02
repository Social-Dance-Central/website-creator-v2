/**
 * @file csv.ts
 * @description The one CSV cell encoder for every spreadsheet export (the /manage attendance
 * list, the survey responses, the wristband print batch). Exported CSVs hold text typed by
 * attendees — survey answers come from anonymous sessions — so a cell starting with a formula
 * character is neutralised: Excel, LibreOffice and Google Sheets would otherwise run
 * `=HYPERLINK(…)` or `@SUM(…)` when the organizer opens the file (CSV / formula injection).
 * Pure and dependency-free → export-safe (`src/lib/public`).
 */

/** First characters a spreadsheet reads as the start of a formula (OWASP CSV injection list). */
const FORMULA_START = /^[=+\-@\t\r]/;

/**
 * One CSV cell: a leading `=`, `+`, `-`, `@`, tab or carriage return gets a `'` prefix so a
 * spreadsheet shows it as text instead of running it, then the cell is quoted (quotes doubled)
 * when it holds a comma, quote or line break. `null`/`undefined` is an empty cell.
 */
export function csvCell(value: string | null | undefined): string {
  let v = value ?? "";
  if (FORMULA_START.test(v)) v = `'${v}`;
  return /[",\r\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v;
}
