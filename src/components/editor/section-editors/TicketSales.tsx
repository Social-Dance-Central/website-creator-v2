/**
 * @file TicketSales.tsx
 * @description The Ticket store section's "Sales" block (owner 2026-12-04): how many tickets the
 * section sold, per pass (against its seats), the dance-role balance (Leader / Follower /
 * RoleRotation) and the buyers' billing countries. Read on opening from the site's ticket
 * database (counts only, no personal data); "Refresh" reads again. Free passes are counted
 * apart from sales (they are not sold and take no seats) but they do dance, so they are in the
 * role balance. Passes paid in cash (given from the editor) are sales: they count in Sold and
 * against the seats, shown with their total; they have no card, so no country. Countries come from the card's billing address Stripe collected: orders paid
 * before the site recorded it (republish needed) show as unknown.
 */
import { useCallback, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { RefreshCw } from "lucide-react";
import { PanelNote } from "@/components/editor/shared/PanelNote";
import { Button } from "@/components/ui/button";
import { formatTicketPrice } from "@/lib/public/ticket-store";
import { countryRows, fetchTicketStats, passRows, percent, type SectionPass, type TicketStats } from "@/lib/editor/ticket-stats";

/** A thin single-hue bar (magnitude only: identity is the text label beside it). */
function Bar({ value, max, label }: { value: number; max: number; label: string }) {
  const width = max > 0 ? Math.min(100, (value / max) * 100) : 0;
  return (
    <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-chrome-surface-3" role="img" aria-label={label} title={label}>
      {width > 0 && <div className="h-full rounded-full bg-chrome-accent" style={{ width: `${String(Math.max(width, 2))}%` }} />}
    </div>
  );
}

function Tile({ label, value, help }: { label: string; value: number; help?: string }) {
  return (
    <div className="min-w-0 rounded-chrome-sm border border-chrome-line px-2.5 py-2" title={help}>
      <div className="truncate text-xs text-chrome-ink-3">{label}</div>
      <div className="text-xl font-semibold tabular-nums text-chrome-ink">{value}</div>
    </div>
  );
}

function Heading({ children, note }: { children: string; note?: string }) {
  return (
    <div className="mb-1.5 mt-4">
      <div className="text-sm font-semibold text-chrome-ink">{children}</div>
      {note && <div className="text-xs text-chrome-ink-3">{note}</div>}
    </div>
  );
}

/** One labelled row: name, count (and share), bar. */
function Row({ name, value, max, extra }: { name: string; value: number; max: number; extra?: string }) {
  return (
    <li>
      <div className="flex items-baseline justify-between gap-2 text-sm">
        <span className="min-w-0 truncate text-chrome-ink">{name}</span>
        <span className="shrink-0 tabular-nums text-chrome-ink-2">{value}{extra ? <span className="text-chrome-ink-3"> · {extra}</span> : null}</span>
      </div>
      <Bar value={value} max={max} label={`${name}: ${String(value)}${extra ? ` (${extra})` : ""}`} />
    </li>
  );
}

export function TicketSales({ pageId, sectionId, passes, currency = "eur" }: {
  pageId?: string;
  sectionId: string;
  passes: readonly SectionPass[];
  /** The store's currency (for the cash total). */
  currency?: string;
}) {
  const { t, i18n } = useTranslation("editor");
  const [stats, setStats] = useState<TicketStats | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [readAt, setReadAt] = useState<Date | null>(null);

  const load = useCallback(async () => {
    if (!pageId) return;
    setBusy(true);
    try {
      setStats(await fetchTicketStats(pageId, sectionId));
      setReadAt(new Date());
      setError("");
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }, [pageId, sectionId]);

  useEffect(() => { void load(); }, [load]);

  if (!pageId) return <PanelNote>{t("Save the page first to see its sales.")}</PanelNote>;

  // Leader/Follower are translated; RoleRotation is a name, never translated (owner 2026-12-02).
  const roleName = (role: string) => role === "RoleRotation" ? "RoleRotation"
    : role === "Leader" ? t("Leader") : role === "Follower" ? t("Follower") : role || t("Not given");
  let regions: Intl.DisplayNames | null = null;
  try {
    regions = new Intl.DisplayNames([i18n.language || "en"], { type: "region" });
  } catch {
    regions = null;
  }
  const countryName = (code: string) => {
    try {
      return regions?.of(code) ?? code;
    } catch {
      return code;
    }
  };

  const rows = stats ? passRows(stats, passes) : [];
  const passMax = Math.max(1, ...rows.map((r) => r.capacity ?? r.sold));
  const attending = stats ? stats.sold + stats.free : 0;
  const roleMax = Math.max(1, ...(stats?.roles ?? []).map((r) => r.sold + r.free));
  const countries = stats ? countryRows(stats.countries) : [];
  const countryMax = Math.max(1, ...countries.map((c) => c.tickets));

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs text-chrome-ink-3">
          {busy ? t("Loading…") : readAt ? t("Read at {{time}}", { time: readAt.toLocaleTimeString(i18n.language || undefined, { hour: "2-digit", minute: "2-digit" }) }) : ""}
        </span>
        <Button type="button" variant="secondary" size="sm" disabled={busy} onClick={() => { void load(); }}>
          <RefreshCw aria-hidden />
          {t("Refresh")}
        </Button>
      </div>
      {error && <PanelNote tone="danger" role="alert">{error}</PanelNote>}
      {stats && (
        <>
          <div className="grid grid-cols-3 gap-2">
            <Tile label={t("Sold")} value={stats.sold} help={t("Paid tickets that are still valid.")} />
            <Tile label={t("Free passes")} value={stats.free} help={t("Given from the editor: not sold, take no seats.")} />
            <Tile label={t("Refunded")} value={stats.refunded} />
          </div>
          {stats.cash > 0 && (
            <PanelNote>
              {t("Of the sold tickets, {{count}} were paid in cash ({{amount}}).", {
                count: stats.cash,
                amount: formatTicketPrice(stats.cashAmount, currency, i18n.language || undefined),
              })}
            </PanelNote>
          )}

          <Heading>{t("Per pass")}</Heading>
          {rows.length === 0 ? <PanelNote>{t("No passes yet.")}</PanelNote> : (
            <ul className="space-y-3" aria-label={t("Per pass")}>
              {rows.map((r) => (
                <li key={r.passId}>
                  <div className="flex items-baseline justify-between gap-2 text-sm">
                    <span className="min-w-0 truncate font-medium text-chrome-ink">{r.passName}</span>
                    <span className="shrink-0 tabular-nums text-chrome-ink-2">
                      {r.capacity !== null ? t("{{sold}} of {{seats}}", { sold: r.sold, seats: r.capacity }) : r.sold}
                      {r.cash > 0 && <span className="text-chrome-ink-3"> · {t("{{count}} in cash", { count: r.cash })}</span>}
                      {r.free > 0 && <span className="text-chrome-ink-3"> · {t("+{{count}} free", { count: r.free })}</span>}
                    </span>
                  </div>
                  <Bar value={r.sold} max={r.capacity ?? passMax} label={`${r.passName}: ${String(r.sold)}${r.capacity !== null ? ` / ${String(r.capacity)}` : ""}`} />
                  {r.sold + r.free > 0 && (
                    <div className="mt-1 text-xs text-chrome-ink-3">
                      {Object.entries(r.roles).sort(([, a], [, b]) => b - a).map(([role, n]) => `${roleName(role)} ${String(n)}`).join(" · ")}
                      {r.refunded > 0 && ` · ${t("{{count}} refunded", { count: r.refunded })}`}
                    </div>
                  )}
                </li>
              ))}
            </ul>
          )}

          <Heading note={stats.free > 0 ? t("Everyone with a valid ticket, free passes included.") : undefined}>{t("Dance roles")}</Heading>
          {stats.roles.length === 0 ? <PanelNote>{t("No tickets yet.")}</PanelNote> : (
            <ul className="space-y-2.5" aria-label={t("Dance roles")}>
              {stats.roles.map((r) => (
                <Row key={r.role} name={roleName(r.role)} value={r.sold + r.free} max={roleMax} extra={`${String(percent(r.sold + r.free, attending))}%`} />
              ))}
            </ul>
          )}

          <Heading note={t("Tickets paid by card, by the billing country of the buyer's card.")}>{t("Countries")}</Heading>
          {countries.length === 0 ? <PanelNote>{t("No tickets yet.")}</PanelNote> : (
            <ul className="space-y-2.5" aria-label={t("Countries")}>
              {countries.map((c) => (
                <Row
                  key={c.country ?? (c.other ? "other" : "unknown")}
                  name={c.country ? countryName(c.country) : c.other ? t("{{count}} other countries", { count: c.other }) : t("Unknown")}
                  value={c.tickets}
                  max={countryMax}
                  extra={`${String(percent(c.tickets, stats.sold - stats.cash))}%`}
                />
              ))}
            </ul>
          )}
          {stats.countries.some((c) => c.country === null) && (
            <PanelNote>{t("Unknown: tickets paid before the site recorded countries (publish the site to start), or Stripe had none.")}</PanelNote>
          )}
        </>
      )}
    </div>
  );
}
