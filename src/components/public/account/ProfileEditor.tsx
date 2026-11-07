/**
 * @file ProfileEditor.tsx
 * @description "Edit profile" in the account sheet (festival schema 16): the public profile
 * card as it will look when someone scans the wristband (live while typing), the name and
 * the Instagram handle. Saving writes the profile (`update_my_profile`) and keeps the
 * account's display name in step. Export-safe.
 */
import { useState, type SyntheticEvent } from "react";
import { ArrowLeft } from "lucide-react";
import { usePublicLanguageCode } from "@/components/public/PublicLanguageContext";
import type { AccountApi } from "@/lib/public/attendee-account";
import { PassApiError, type FestivalPass } from "@/lib/public/attendee-pass";
import type { PublicScheduleTeam } from "@/lib/public/schedule";
import { tp } from "@/lib/public/ui-strings-pass";
import { FIELD_CLASS, FIELD_STYLE, PRIMARY_CLASS, findTeam } from "./account-ui";
import { PublicProfileCard } from "./PublicProfileCard";
import type { FestivalPassHook } from "./use-festival-pass";

/** What people type into the Instagram box, as the handle the card shows (the project checks it again). */
function handleOf(value: string): string {
  const text = value.trim();
  return (/instagram\.com\/([A-Za-z0-9._]{1,30})/i.exec(text)?.[1] ?? text).replace(/^@/, "");
}

export function ProfileEditor({
  api,
  pass,
  teams,
  passHook,
  onDone,
}: {
  api: AccountApi;
  pass: FestivalPass;
  teams: readonly PublicScheduleTeam[];
  passHook: FestivalPassHook;
  onDone: () => void;
}) {
  const lang = usePublicLanguageCode();
  const [name, setName] = useState(pass.public_name || api.account?.displayName || pass.name);
  const [instagram, setInstagram] = useState(pass.instagram ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<"bad_instagram" | "failed" | null>(null);
  const found = findTeam(teams, pass.team);
  const handle = handleOf(instagram);

  const save = async (event: SyntheticEvent<HTMLFormElement>) => {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await passHook.act(() => api.pass.updateProfile({ name, instagram }));
      if (name.trim() && name.trim() !== api.account?.displayName) await api.setDisplayName(name).catch(() => undefined);
      onDone();
    } catch (err) {
      setError(err instanceof PassApiError && err.reason === "bad_instagram" ? "bad_instagram" : "failed");
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={(e) => { void save(e); }} className="space-y-4" noValidate data-profile-editor>
      <button type="button" onClick={onDone} className="-ml-1 inline-flex items-center gap-1 text-base font-semibold opacity-80" aria-label={tp("profileBack", lang)}>
        <ArrowLeft className="h-5 w-5" aria-hidden />
        {tp("profileBack", lang)}
      </button>
      <PublicProfileCard name={name.trim() || pass.name} instagram={/^[A-Za-z0-9._]{1,30}$/.test(handle) ? handle : null} team={found?.team} teamName={pass.team} />
      <p className="text-base opacity-75">{tp("profileHint", lang)}</p>
      <label className="block space-y-2">
        <span className="block text-base font-semibold">{tp("profileName", lang)}</span>
        <input type="text" autoComplete="name" maxLength={60} value={name} onChange={(e) => { setName(e.target.value); }} className={FIELD_CLASS} style={FIELD_STYLE} />
      </label>
      <label className="block space-y-2">
        <span className="block text-base font-semibold">{tp("profileInstagram", lang)}</span>
        <input
          type="text"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          placeholder="@"
          value={instagram}
          onChange={(e) => { setInstagram(e.target.value); }}
          className={FIELD_CLASS}
          style={FIELD_STYLE}
          aria-invalid={error === "bad_instagram"}
        />
      </label>
      {error && <p role="alert" className="text-base font-semibold">{tp(error === "bad_instagram" ? "profileBadInstagram" : "profileFailed", lang)}</p>}
      <button type="submit" className={PRIMARY_CLASS} disabled={busy}>
        {busy ? tp("profileSaving", lang) : tp("profileSave", lang)}
      </button>
    </form>
  );
}
