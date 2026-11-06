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
    expect(SIGN_IN_LINK).toBe("{{ .RedirectTo }}#sdc-login={{ .TokenHash }}");
    expect(body).not.toContain("organizer");
    expect(body).not.toContain("ConfirmationURL");
    expect(signInCodeEmail("Fest").body).not.toContain(SIGN_IN_LINK);
  });
});

