/**
 * @file app-backend-email.ts
 * @description What an admin pastes into a festival's Supabase project so
 * organizers get their sign-in CODE by email from Social Dance Central (Admin →
 * App backend → "Organizer sign-in emails"): the custom SMTP settings for
 * Social Dance Central's Resend account, and the code email for the
 * "Confirm signup" (first sign-in) and "Magic Link" (later sign-ins) templates.
 *
 * Supabase's built-in email only reaches members of the Supabase organization
 * and sends 2 emails per hour, and its default templates carry a link, not the
 * `{{ .Token }}` code the published app's /manage screen asks for.
 *
 * With the Accounts plugin on, attendees sign in with the same two templates, so
 * the email is addressed to everyone and carries the code AND a sign-in link
 * (`SIGN_IN_LINK`): `{{ .SiteURL }}` is the project's Site URL, which only the admin
 * sets (to the published app's address: the Accounts steps and supabase-app/README.md
 * say so). Never `{{ .RedirectTo }}`: the requester picks that one (bounded only by
 * the Redirect URL allow-list), so any extra allow-list entry an attacker controls
 * would let them request a code for a victim and receive the token hash when the
 * victim clicks (SEC-APP-8). The link's fragment `#sdc-login={{ .TokenHash }}` is
 * read by the app's own script, which asks before it signs in, so a mail scanner
 * that opens the link does not use it up. Organizers keep using the code.
 *
 * The email is written in the page's default language (`lang`): the published app's
 * built-in languages (en, es, ca, fr, de, it, pt, nl); any other falls back to
 * English through `pickLocalized`. Pure.
 */
import { escapeHtml } from "@shared/html-escape";
import { fillPlaceholders, pickLocalized, type LocalizedTable } from "@shared/localized";
import { LOGIN_LINK_PARAM } from "@/lib/public/attendee-account";

/** Resend's SMTP relay (password = a Resend API key, entered in Supabase only). */
export const SIGN_IN_EMAIL_SMTP = {
  host: "smtp.resend.com",
  port: "465",
  username: "resend",
  /** Verified Social Dance Central sender, the same one form notifications use. */
  senderEmail: "noreply@socialdancecentral.com",
} as const;

/** The Supabase template variable that becomes the one-time code. */
export const SIGN_IN_TOKEN = "{{ .Token }}";

/**
 * The Supabase template link that signs an attendee in to the app (see the file header): the admin-set
 * Site URL, never the requester's `{{ .RedirectTo }}`. Built from the same `LOGIN_LINK_PARAM` the app
 * reads the fragment with; the template is pasted into every festival project by hand (and quoted in
 * supabase-app/README.md), so `sign-in-link.parity.test.ts` pins all three.
 */
export const SIGN_IN_LINK = `{{ .SiteURL }}#${LOGIN_LINK_PARAM}={{ .TokenHash }}`;

/** "<App> · Social Dance Central", or just the platform name without an app name. */
export function signInSenderName(appName: string | null | undefined): string {
  const name = (appName ?? "").replace(/\s+/g, " ").trim();
  return name ? `${name} · Social Dance Central` : "Social Dance Central";
}

/**
 * The email's text per language (`{name}` = the app name; English always present). Trusted constants:
 * they go into the HTML as written (only the app name is escaped).
 */
const EMAIL_STRINGS = {
  subjectNamed: {
    en: "Your {name} sign-in code", es: "Tu código de acceso a {name}", ca: "El teu codi d'accés a {name}",
    fr: "Votre code de connexion {name}", de: "Dein Anmeldecode für {name}", it: "Il tuo codice di accesso a {name}",
    pt: "O seu código de acesso a {name}", nl: "Je inlogcode voor {name}",
  },
  subject: {
    en: "Your sign-in code", es: "Tu código de acceso", ca: "El teu codi d'accés", fr: "Votre code de connexion",
    de: "Dein Anmeldecode", it: "Il tuo codice di accesso", pt: "O seu código de acesso", nl: "Je inlogcode",
  },
  signInToNamed: {
    en: "Sign in to {name}", es: "Inicia sesión en {name}", ca: "Inicia la sessió a {name}", fr: "Connexion à {name}",
    de: "Bei {name} anmelden", it: "Accedi a {name}", pt: "Iniciar sessão em {name}", nl: "Inloggen bij {name}",
  },
  signIn: {
    en: "Sign in", es: "Inicia sesión", ca: "Inicia la sessió", fr: "Connexion",
    de: "Anmelden", it: "Accedi", pt: "Iniciar sessão", nl: "Inloggen",
  },
  organizerNamed: {
    en: "{name} organizer sign-in", es: "Acceso de organizadores de {name}", ca: "Accés d'organitzadors de {name}",
    fr: "Connexion organisateur {name}", de: "Veranstalter-Anmeldung für {name}", it: "Accesso organizzatori di {name}",
    pt: "Acesso de organizadores de {name}", nl: "Inloggen als organisator van {name}",
  },
  organizer: {
    en: "Organizer sign-in", es: "Acceso de organizadores", ca: "Accés d'organitzadors", fr: "Connexion organisateur",
    de: "Veranstalter-Anmeldung", it: "Accesso organizzatori", pt: "Acesso de organizadores", nl: "Inloggen als organisator",
  },
  enterCode: {
    en: "Enter this code in the app to sign in:",
    es: "Introduce este código en la app para iniciar sesión:",
    ca: "Introdueix aquest codi a l'app per iniciar la sessió:",
    fr: "Saisissez ce code dans l'application pour vous connecter :",
    de: "Gib diesen Code in der App ein, um dich anzumelden:",
    it: "Inserisci questo codice nell'app per accedere:",
    pt: "Introduza este código na app para iniciar sessão:",
    nl: "Voer deze code in de app in om in te loggen:",
  },
  orLink: {
    en: "Or open this link on the phone you want to sign in on:",
    es: "O abre este enlace en el móvil en el que quieras iniciar sesión:",
    ca: "O obre aquest enllaç al mòbil on vulguis iniciar la sessió:",
    fr: "Ou ouvrez ce lien sur le téléphone sur lequel vous voulez vous connecter :",
    de: "Oder öffne diesen Link auf dem Handy, auf dem du dich anmelden möchtest:",
    it: "Oppure apri questo link sul telefono su cui vuoi accedere:",
    pt: "Ou abra esta ligação no telemóvel em que quer iniciar sessão:",
    nl: "Of open deze link op de telefoon waarop je wilt inloggen:",
  },
  button: {
    en: "Sign in", es: "Iniciar sesión", ca: "Inicia la sessió", fr: "Se connecter",
    de: "Anmelden", it: "Accedi", pt: "Iniciar sessão", nl: "Inloggen",
  },
  homeScreen: {
    en: "Using the app from your home screen? Enter the code there: the link opens your browser.",
    es: "¿Usas la app desde la pantalla de inicio? Introduce allí el código: el enlace abre tu navegador.",
    ca: "Fas servir l'app des de la pantalla d'inici? Introdueix-hi el codi: l'enllaç obre el navegador.",
    fr: "Vous utilisez l'application depuis l'écran d'accueil ? Saisissez-y le code : le lien ouvre votre navigateur.",
    de: "Nutzt du die App vom Home-Bildschirm? Gib den Code dort ein: Der Link öffnet deinen Browser.",
    it: "Usi l'app dalla schermata Home? Inserisci lì il codice: il link apre il browser.",
    pt: "Usa a app a partir do ecrã principal? Introduza lá o código: a ligação abre o navegador.",
    nl: "Gebruik je de app vanaf je beginscherm? Voer daar de code in: de link opent je browser.",
  },
  ignore: {
    en: "If you didn't ask for it, you can ignore this email.",
    es: "Si no lo has pedido, puedes ignorar este correo.",
    ca: "Si no l'has demanat, pots ignorar aquest correu.",
    fr: "Si vous ne l'avez pas demandé, vous pouvez ignorer cet e-mail.",
    de: "Wenn du ihn nicht angefordert hast, kannst du diese E-Mail ignorieren.",
    it: "Se non l'hai richiesto, puoi ignorare questa email.",
    pt: "Se não o pediu, pode ignorar este e-mail.",
    nl: "Heb je hier niet om gevraagd? Dan kun je deze e-mail negeren.",
  },
  sentBy: {
    en: "Sent by Social Dance Central", es: "Enviado por Social Dance Central", ca: "Enviat per Social Dance Central",
    fr: "Envoyé par Social Dance Central", de: "Gesendet von Social Dance Central", it: "Inviato da Social Dance Central",
    pt: "Enviado pela Social Dance Central", nl: "Verzonden door Social Dance Central",
  },
} satisfies Record<string, LocalizedTable>;

type EmailString = keyof typeof EMAIL_STRINGS;

/**
 * Subject and HTML body for both Supabase templates, in `lang` (the page's default language; English
 * fallback). The app name is escaped (it is page content); `{{ .Token }}` (and `SIGN_IN_LINK`) are left
 * for Supabase to fill in. `accounts`: the Accounts plugin is on (attendees sign in too).
 */
export function signInCodeEmail(
  appName: string | null | undefined,
  { accounts = false, lang }: { accounts?: boolean; lang?: string } = {},
): { subject: string; body: string } {
  const name = (appName ?? "").replace(/\s+/g, " ").trim();
  const text = (key: EmailString) => pickLocalized(EMAIL_STRINGS[key], lang);
  /** The variant with the app name filled in (`value`: raw for the subject, escaped for the body), or the one without. */
  const named = (withName: EmailString, without: EmailString, value: string) =>
    name ? fillPlaceholders(text(withName), { name: value }) : text(without);
  const subject = named("subjectNamed", "subject", name);
  const html = escapeHtml(name);
  const code = `<p style="font-size:28px;font-weight:bold;letter-spacing:4px">${SIGN_IN_TOKEN}</p>`;
  const footer = [`<p>${text("ignore")}</p>`, `<p style="color:#888;font-size:12px">${text("sentBy")}</p>`];
  if (accounts) {
    const body = [
      `<h2>${named("signInToNamed", "signIn", html)}</h2>`,
      `<p>${text("enterCode")}</p>`,
      code,
      `<p>${text("orLink")}</p>`,
      `<p><a href="${SIGN_IN_LINK}" style="display:inline-block;padding:12px 24px;border-radius:999px;background:#111;color:#fff;font-weight:bold;text-decoration:none">${text("button")}</a></p>`,
      `<p>${text("homeScreen")}</p>`,
      ...footer,
    ].join("\n");
    return { subject, body };
  }
  const body = [`<h2>${named("organizerNamed", "organizer", html)}</h2>`, `<p>${text("enterCode")}</p>`, code, ...footer].join("\n");
  return { subject, body };
}
