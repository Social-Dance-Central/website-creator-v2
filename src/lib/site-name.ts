// Derives a friendly default website title from a user's email.
// e.g. "rodrigo@rodrigomompo.com" -> "Rodrigo's Website"
//      "john.doe@x.com"   -> "John Doe's Website"
// Falls back to "My Website" when no usable email is available.
export function defaultSiteTitleFromEmail(email?: string | null): string {
  const local = (email ?? "").split("@")[0]?.trim() ?? "";
  if (!local) return "My Website";

  const name = local
    .split(/[._-]+/)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");

  if (!name) return "My Website";
  return `${name}'s Website`;
}
