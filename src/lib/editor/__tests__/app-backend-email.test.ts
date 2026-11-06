import { describe, expect, it } from "vitest";
import { SIGN_IN_EMAIL_SMTP, SIGN_IN_LINK, SIGN_IN_TOKEN, signInCodeEmail, signInSenderName } from "../app-backend-email";

describe("organizer sign-in email setup", () => {
  it("points Supabase at Social Dance Central's Resend sender", () => {
    expect(SIGN_IN_EMAIL_SMTP).toEqual({ host: "smtp.resend.com", port: "465", username: "resend", senderEmail: "noreply@socialdancecentral.com" });
  });

  it("names the sender after the app", () => {
    expect(signInSenderName("Bachata Beyond")).toBe("Bachata Beyond · Social Dance Central");
    expect(signInSenderName("  ")).toBe("Social Dance Central");
    expect(signInSenderName(undefined)).toBe("Social Dance Central");
  });

  it("puts the one-time code in the template and escapes the app name", () => {
    const { subject, body } = signInCodeEmail('Fest <b>"2026"</b>');
    expect(body).toContain(SIGN_IN_TOKEN);
    expect(body).not.toContain("ConfirmationURL");
    expect(body).toContain("Fest &lt;b&gt;&quot;2026&quot;&lt;/b&gt; organizer sign-in");
    expect(subject).toBe('Your Fest <b>"2026"</b> sign-in code');
    expect(signInCodeEmail("").subject).toBe("Your sign-in code");
    expect(signInCodeEmail(null).body).toContain("<h2>Organizer sign-in</h2>");
  });

  it("with the Accounts plugin, addresses everyone and adds the attendee sign-in link next to the code", () => {
    const { subject, body } = signInCodeEmail("Fest <2026>", { accounts: true });
    expect(subject).toBe("Your Fest <2026> sign-in code");
    expect(body).toContain("<h2>Sign in to Fest &lt;2026&gt;</h2>");
    expect(body).toContain(SIGN_IN_TOKEN);
    expect(body).toContain(`href="${SIGN_IN_LINK}"`);
    expect(body).not.toContain("organizer");
    expect(body).not.toContain("ConfirmationURL");
    expect(signInCodeEmail("Fest").body).not.toContain(SIGN_IN_LINK);
  });

  it("links to the admin-set Site URL, never the requester's redirect (SEC-APP-8)", () => {
    const { body } = signInCodeEmail("Fest", { accounts: true });
    expect(SIGN_IN_LINK.startsWith("{{ .SiteURL }}#")).toBe(true);
    expect(body).not.toContain("RedirectTo");
  });

  it("is written in the page's default language, with the code, link and escaped name untouched (SEC-APP-12)", () => {
    const es = signInCodeEmail("Fest <2026>", { accounts: true, lang: "es" });
    expect(es.subject).toBe("Tu código de acceso a Fest <2026>");
    expect(es.body).toContain("<h2>Inicia sesión en Fest &lt;2026&gt;</h2>");
    expect(es.body).toContain("Introduce este código en la app para iniciar sesión:");
    expect(es.body).toContain(SIGN_IN_TOKEN);
    expect(es.body).toContain(`href="${SIGN_IN_LINK}"`);
    expect(es.body).not.toContain("Enter this code");
    expect(signInCodeEmail(null, { lang: "de" }).body).toContain("<h2>Veranstalter-Anmeldung</h2>");
    expect(signInCodeEmail("", { lang: "fr" }).subject).toBe("Votre code de connexion");
    // A regional code uses its base language; a language without a translation falls back to English.
    expect(signInCodeEmail("Fest", { lang: "pt-BR" }).subject).toBe("O seu código de acesso a Fest");
    expect(signInCodeEmail("Fest", { lang: "ja" })).toEqual(signInCodeEmail("Fest"));
    expect(signInCodeEmail("Fest", { lang: "__proto__" })).toEqual(signInCodeEmail("Fest"));
  });

  it("translates every string of both bodies into each app language", () => {
    const english = signInCodeEmail("Fest", { accounts: true }).body.split("\n");
    for (const lang of ["es", "ca", "fr", "de", "it", "pt", "nl"]) {
      for (const accounts of [true, false]) {
        const lines = signInCodeEmail("Fest", { accounts, lang }).body.split("\n");
        for (const line of lines) {
          if (line.includes(SIGN_IN_TOKEN)) continue;
          // Only the code line is shared with English (the button line differs by its label).
          expect(english, `${lang} ${String(accounts)}: ${line}`).not.toContain(line);
        }
      }
    }
  });
});

