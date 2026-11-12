/**
 * @file FriendTicketsView.tsx
 * @description "Your friends' tickets", a screen of the account sheet (festival schema 18):
 * the other tickets bought with the account's email, each with its friend's email. Saving an
 * email gives that ticket to it (`set_friend_ticket_email`): the friend signing in to the app
 * with it finds their ticket, and an empty box takes it back. A friend already in the app
 * shows as such, without the box. Back returns to the account. Export-safe.
 */
import { useState, type SyntheticEvent } from "react";
import { ArrowLeft, Check } from "lucide-react";
import { usePublicLanguageCode } from "@/components/public/PublicLanguageContext";
import { PassApiError, type FriendTicket } from "@/lib/public/attendee-pass";
import { APP_TITLE_CLASS, APP_TITLE_STYLE } from "@/lib/public/festival-style";
import { tp, type PassStringKey } from "@/lib/public/ui-strings-pass";
import { FIELD_CLASS, FIELD_STYLE } from "./account-ui";
import type { FriendTicketsHook } from "./use-festival-pass";

const ERROR_KEY: Record<string, PassStringKey> = { bad_email: "friendsBadEmail", own_email: "friendsOwnEmail" };

function FriendRow({ friend, onSave }: { friend: FriendTicket; onSave: FriendTicketsHook["setEmail"] }) {
  const lang = usePublicLanguageCode();
  const [email, setEmail] = useState(friend.email ?? "");
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<PassStringKey | null>(null);
  const changed = email.trim().toLowerCase() !== (friend.email ?? "");

  const save = async (event: SyntheticEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (busy || !changed) return;
    setBusy(true);
    setError(null);
    setSaved(false);
    try {
      await onSave(friend.attendee_id, email);
      setSaved(true);
    } catch (err) {
      setError((err instanceof PassApiError && ERROR_KEY[err.reason]) || "profileFailed");
    } finally {
      setBusy(false);
    }
  };

  return (
    <li className="space-y-2 rounded-2xl p-4" style={FIELD_STYLE} data-friend-ticket>
      <div>
        <p className="text-lg font-semibold">{friend.name}</p>
        {friend.ticket_types.length > 0 && <p className="text-base opacity-75">{friend.ticket_types.join(", ")}</p>}
      </div>
      {friend.in_app ? (
        <p className="flex items-center gap-2 text-base font-semibold" data-friend-in-app>
          <Check className="h-5 w-5" aria-hidden />
          {tp("friendsInApp", lang)}
          {friend.email && <span className="min-w-0 truncate font-normal opacity-75">· {friend.email}</span>}
        </p>
      ) : (
        <form onSubmit={(e) => { void save(e); }} noValidate className="flex gap-2">
          <input
            type="email"
            inputMode="email"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            placeholder="example@example.com"
            aria-label={tp("friendsEmail", lang, { name: friend.name })}
            aria-invalid={error === "friendsBadEmail" || error === "friendsOwnEmail"}
            value={email}
            onChange={(e) => { setEmail(e.target.value); setSaved(false); }}
            className={`${FIELD_CLASS} min-w-0 flex-1`}
            style={FIELD_STYLE}
          />
          <button type="submit" className="shrink-0 rounded-full bg-primary px-5 py-3 text-base font-semibold text-primary-foreground disabled:opacity-60" disabled={busy || !changed}>
            {busy ? tp("profileSaving", lang) : tp("profileSave", lang)}
          </button>
        </form>
      )}
      {saved && !changed && <p className="text-base" role="status">{tp("friendsSaved", lang)}</p>}
      {error && <p className="text-base font-semibold" role="alert">{tp(error, lang)}</p>}
    </li>
  );
}

export function FriendTicketsView({ friends, onBack }: { friends: FriendTicketsHook; onBack: () => void }) {
  const lang = usePublicLanguageCode();
  return (
    <div className="space-y-4" data-friend-tickets>
      <button type="button" onClick={onBack} className="-ml-1 flex items-center gap-1 text-base font-semibold opacity-80">
        <ArrowLeft className="h-5 w-5" aria-hidden />
        {tp("profileBack", lang)}
      </button>
      <h3 className={`text-2xl ${APP_TITLE_CLASS}`} style={APP_TITLE_STYLE}>{tp("friendsTitle", lang)}</h3>
      <p className="text-base opacity-75">{tp("friendsHint", lang)}</p>
      <ul className="space-y-3">
        {friends.list.map((f) => <FriendRow key={f.attendee_id} friend={f} onSave={friends.setEmail} />)}
      </ul>
    </div>
  );
}
