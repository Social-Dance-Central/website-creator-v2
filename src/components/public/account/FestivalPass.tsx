/**
 * @file FestivalPass.tsx
 * @description "Your festival pass" in the signed-in account sheet (Accounts plugin,
 * festival schema 14): the person this account is linked to — name, desk code,
 * tickets and wristband — found by the account's email when exactly one ticket
 * matches ("This isn't me" undoes it); a choice when several tickets were bought with
 * that email; and what to do when none matches (the entrance or info desk links it).
 * Renders nothing on a project without the pass (before schema 14). Export-safe.
 */
import { useEffect, useState, type CSSProperties } from "react";
import { usePublicLanguageCode } from "@/components/public/PublicLanguageContext";
import { formatRef, type PassApi, type PassState } from "@/lib/public/attendee-pass";
import { tp } from "@/lib/public/ui-strings-pass";

const LINE_STYLE: CSSProperties = { border: "1px solid color-mix(in srgb, var(--heading-color) 35%, transparent)" };
const BUTTON_CLASS = "w-full rounded-xl px-4 py-3 text-left text-base disabled:opacity-60";
const LINK_CLASS = "text-base font-medium underline underline-offset-4 disabled:opacity-60";

export function FestivalPass({ api, email }: { api: PassApi; email: string }) {
  const lang = usePublicLanguageCode();
  // undefined = loading; null = no pass on this project.
  const [state, setState] = useState<PassState | null | undefined>(undefined);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let cancelled = false;
    api.load().then(
      (next) => { if (!cancelled) setState(next); },
      () => { if (!cancelled) setFailed(true); },
    );
    return () => { cancelled = true; };
  }, [api]);

  const act = async (task: () => Promise<PassState | null>) => {
    setBusy(true);
    setFailed(false);
    try {
      setState(await task());
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  };

  if (failed && state === undefined) return <p className="text-base" role="status">{tp("passError", lang)}</p>;
  if (state === undefined) return <p className="text-base opacity-80" role="status">{tp("passLoading", lang)}</p>;
  if (state === null) return null;

  const { pass, candidates } = state;
  return (
    <section className="space-y-3 rounded-2xl p-4" style={LINE_STYLE} aria-labelledby="festival-pass-title" data-festival-pass>
      <h3 id="festival-pass-title" className="text-lg font-semibold">{tp("passTitle", lang)}</h3>
      {failed && <p role="alert" className="text-base font-semibold">{tp("passError", lang)}</p>}
      {pass ? (
        <>
          <div>
            <p className="text-base font-semibold">{pass.name}</p>
            <p className="font-mono text-base" data-pass-code>{tp("passCode", lang, { ref: formatRef(pass.ref) })}</p>
            {pass.team && <p className="text-base" data-pass-team>{tp("passTeam", lang, { team: pass.team })}</p>}
          </div>
          {pass.tickets.length > 0 && (
            <ul className="space-y-1 text-base">
              {pass.tickets.map((ticket) => (
                <li key={`${ticket.source}:${ticket.external_id}`} className={ticket.status === "void" ? "line-through opacity-70" : ""}>
                  {ticket.ticket_type ?? ticket.external_id}
                  {ticket.status === "void" && <span className="no-underline"> · {tp("passCancelled", lang)}</span>}
                </li>
              ))}
            </ul>
          )}
          <p className="text-base">{pass.wristband_id ? tp("passWristband", lang, { id: pass.wristband_id }) : tp("passNoWristband", lang)}</p>
          {(state.newLink || pass.link_method === "email_auto") && (
            <div className="space-y-1">
              <p className="text-base opacity-80">{tp("passFoundByEmail", lang)}</p>
              <button type="button" className={LINK_CLASS} disabled={busy} onClick={() => { void act(api.notMe); }}>
                {tp("passNotMe", lang)}
              </button>
            </div>
          )}
        </>
      ) : candidates.length > 0 ? (
        <>
          <p className="text-base font-semibold">{tp("passChooseTitle", lang)}</p>
          <p className="text-base leading-relaxed">{tp("passChooseBody", lang)}</p>
          <ul className="space-y-2">
            {candidates.map((c) => (
              <li key={c.attendee_id}>
                <button type="button" className={BUTTON_CLASS} style={LINE_STYLE} disabled={busy} onClick={() => { void act(() => api.choose(c.attendee_id)); }}>
                  <span className="block font-semibold">{c.name}</span>
                  {c.ticket_types.length > 0 && <span className="block opacity-80">{c.ticket_types.join(", ")}</span>}
                </button>
              </li>
            ))}
          </ul>
        </>
      ) : (
        <p className="text-base leading-relaxed">{tp("passNone", lang, { email })}</p>
      )}
    </section>
  );
}
