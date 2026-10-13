/** Build the direct disclosure groups required by PanelList for consent and trackers. */
import { Cookie, BarChart3, Megaphone, LineChart } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { PanelGroup } from "@/components/editor/shared/PanelGroup";
import { FieldRow } from "@/components/editor/shared/FieldRow";
import { ChromeSwitchRow } from "@/components/editor/shared/ChromeSwitchRow";
import { consentDependentSummary } from "@/lib/editor/panel-summaries";
import { i18nextEditor } from "@/i18n/i18n";
import { DEFAULT_GA4_LEAD_EVENTS, GA4_EVENT_NAME_RE, type Ga4LeadEventKey } from "@/lib/google-tags";
import type { Page } from "@/types";

/** Editable GA4 lead event names (Google tags group); blank = the default name. */
const GA4_LEAD_EVENT_FIELDS: ReadonlyArray<{
  key: Ga4LeadEventKey;
  field: "ga4_lead_event" | "ga4_lead_whatsapp_event" | "ga4_lead_phone_event";
}> = [
  { key: "lead", field: "ga4_lead_event" },
  { key: "lead_whatsapp", field: "ga4_lead_whatsapp_event" },
  { key: "lead_phone", field: "ga4_lead_phone_event" },
];

/** Literal t() calls (not a variable) so the i18n extractor sees each label. */
function ga4LeadEventLabel(key: Ga4LeadEventKey): string {
  switch (key) {
    case "lead": return i18nextEditor.t("Lead event (every contact)");
    case "lead_whatsapp": return i18nextEditor.t("WhatsApp lead event");
    case "lead_phone": return i18nextEditor.t("Phone lead event");
  }
}

/** Keep tracker toggles and the cookie-banner dependency together. No state or effects. */
export function buildTrackingSettingsGroups(page: Page, updatePage: (updates: Partial<Page>) => void) {
  return [

        <PanelGroup
          key="consent"
          title={i18nextEditor.t("Cookie Consent")}
          summary={
            page.cookie_consent_enabled === false
              ? i18nextEditor.t("Banner off")
              : page.privacy_policy_url
                ? i18nextEditor.t("Banner on · privacy URL set")
                : i18nextEditor.t("Banner on")
          }
          icon={Cookie}
          toggle={{
            checked: page.cookie_consent_enabled !== false,
            // Analytics/marketing require the cookie banner: disabling it forces them off.
            onChange: (checked) => {
              updatePage(
                checked
                  ? { cookie_consent_enabled: true }
                  : {
                      cookie_consent_enabled: false,
                      posthog_enabled: false,
                      meta_pixel_enabled: false,
                      google_tags_enabled: false,
                    },
              );
            },
            label: i18nextEditor.t("Enable cookie banner"),
          }}
        >
          <FieldRow
            label={i18nextEditor.t("Privacy policy URL (optional)")}
            htmlFor="privacy_policy_url"
            help={i18nextEditor.t("Linked from the banner and the “Manage Cookies” dialog.")}
          >
            <Input
              id="privacy_policy_url"
              value={page.privacy_policy_url ?? ""}
              onChange={(e) => {
                updatePage({ privacy_policy_url: e.target.value });
              }}
              placeholder={i18nextEditor.t("https://example.com/privacy")}
            />
          </FieldRow>
          <FieldRow
            label={i18nextEditor.t("Banner text (optional)")}
            htmlFor="cookie_banner_text"
            help={i18nextEditor.t("Overrides the default notice for all languages. Leave blank to keep the translated default.")}
          >
            <Textarea
              id="cookie_banner_text"
              value={page.cookie_banner_text ?? ""}
              onChange={(e) => {
                updatePage({ cookie_banner_text: e.target.value });
              }}
              rows={3}
              placeholder={i18nextEditor.t("Leave blank to use the built-in, language-aware notice.")}
            />
          </FieldRow>
        </PanelGroup>,
        <PanelGroup
          key="posthog"
          title={i18nextEditor.t("PostHog")}
          summary={consentDependentSummary(page, page.posthog_enabled === true)}
          icon={BarChart3}
          toggle={{
            checked: page.posthog_enabled === true,
            // The cookie banner gates analytics: the switch is disabled while it's off.
            disabled: page.cookie_consent_enabled === false,
            onChange: (checked) => {
              if (page.cookie_consent_enabled !== false) {
                updatePage({ posthog_enabled: checked });
              }
            },
            label: i18nextEditor.t("Enable PostHog"),
          }}
        >
          <FieldRow label={i18nextEditor.t("Project API key")} htmlFor="posthog_api_key">
            <Input
              id="posthog_api_key"
              value={page.posthog_api_key ?? ""}
              onChange={(e) => {
                updatePage({ posthog_api_key: e.target.value });
              }}
              placeholder={i18nextEditor.t("phc_...")}
            />
          </FieldRow>
          <FieldRow label={i18nextEditor.t("API host (optional)")} htmlFor="posthog_api_host">
            <Input
              id="posthog_api_host"
              value={page.posthog_api_host ?? ""}
              onChange={(e) => {
                updatePage({ posthog_api_host: e.target.value });
              }}
              placeholder={i18nextEditor.t("https://eu.i.posthog.com")}
            />
          </FieldRow>
          <ChromeSwitchRow
            label={i18nextEditor.t("Require consent before tracking")}
            checked={page.posthog_consent_mode === "consent-first"}
            onChange={(checked) => {
              updatePage({
                posthog_consent_mode: checked ? "consent-first" : "cookieless-default",
              });
            }}
            help={
              page.posthog_consent_mode === "consent-first"
                ? i18nextEditor.t("No analytics load until a visitor accepts (strictest; recommended for the EU).")
                : i18nextEditor.t("Runs cookieless/anonymous immediately and upgrades to cookies on consent.")
            }
          />
        </PanelGroup>,
        <PanelGroup
          key="meta"
          title={i18nextEditor.t("Meta Pixel")}
          summary={consentDependentSummary(page, page.meta_pixel_enabled === true)}
          icon={Megaphone}
          toggle={{
            checked: page.meta_pixel_enabled === true,
            disabled: page.cookie_consent_enabled === false,
            onChange: (checked) => {
              if (page.cookie_consent_enabled !== false) {
                updatePage({ meta_pixel_enabled: checked });
              }
            },
            label: i18nextEditor.t("Enable Meta Pixel"),
          }}
        >
          <FieldRow label={i18nextEditor.t("Pixel ID")} htmlFor="meta_pixel_id">
            <Input
              id="meta_pixel_id"
              value={page.meta_pixel_id ?? ""}
              onChange={(e) => {
                updatePage({ meta_pixel_id: e.target.value });
              }}
              placeholder={i18nextEditor.t("1234567890")}
            />
          </FieldRow>
        </PanelGroup>,
        <PanelGroup
          key="google"
          title={i18nextEditor.t("Google tags")}
          summary={
            page.google_tags_enabled === true && page.cookie_consent_enabled !== false
              ? i18nextEditor.t("GA4 · Ads")
              : consentDependentSummary(page, page.google_tags_enabled === true)
          }
          icon={LineChart}
          toggle={{
            checked: page.google_tags_enabled === true,
            disabled: page.cookie_consent_enabled === false,
            onChange: (checked) => {
              if (page.cookie_consent_enabled !== false) {
                updatePage({ google_tags_enabled: checked });
              }
            },
            label: i18nextEditor.t("Enable Google tags"),
          }}
        >
          <FieldRow label={i18nextEditor.t("GA4 measurement ID")} htmlFor="ga4_measurement_id">
            <Input
              id="ga4_measurement_id"
              value={page.ga4_measurement_id ?? ""}
              onChange={(e) => {
                updatePage({ ga4_measurement_id: e.target.value });
              }}
              placeholder={i18nextEditor.t("G-XXXXXXXXXX")}
            />
          </FieldRow>
          {(page.ga4_measurement_id ?? "").trim() !== "" &&
            GA4_LEAD_EVENT_FIELDS.map(({ key, field }, i) => {
              const value = page[field] ?? "";
              const invalid = value.trim() !== "" && !GA4_EVENT_NAME_RE.test(value.trim());
              return (
                <FieldRow
                  key={field}
                  label={ga4LeadEventLabel(key)}
                  htmlFor={field}
                  error={invalid
                    ? i18nextEditor.t("Use letters, digits and underscores, starting with a letter (max 40). The default name is used until it's valid.")
                    : undefined}
                  help={i === 0
                    ? i18nextEditor.t("GA4 event names sent on WhatsApp / phone clicks and form submits. Leave blank to use the default shown; set them to match the key events in your GA4 property.")
                    : undefined}
                >
                  <Input
                    id={field}
                    value={value}
                    onChange={(e) => {
                      updatePage({ [field]: e.target.value });
                    }}
                    placeholder={DEFAULT_GA4_LEAD_EVENTS[key]}
                  />
                </FieldRow>
              );
            })}
          <FieldRow label={i18nextEditor.t("Google Ads ID (optional)")} htmlFor="google_ads_id">
            <Input
              id="google_ads_id"
              value={page.google_ads_id ?? ""}
              onChange={(e) => {
                updatePage({ google_ads_id: e.target.value });
              }}
              placeholder={i18nextEditor.t("AW-XXXXXXXXX")}
            />
          </FieldRow>
          {(page.google_ads_id ?? "").trim() !== "" && (
            <>
              <FieldRow
                label={i18nextEditor.t("WhatsApp conversion label")}
                htmlFor="google_ads_conversion_label"
                help={i18nextEditor.t("Label of the WhatsApp conversion action (the part after the slash in “AW-XXXX/label”). Fires on every WhatsApp click.")}
              >
                <Input
                  id="google_ads_conversion_label"
                  value={page.google_ads_conversion_label ?? ""}
                  onChange={(e) => {
                    updatePage({ google_ads_conversion_label: e.target.value });
                  }}
                  placeholder={i18nextEditor.t("abcDEFGhiJ")}
                />
              </FieldRow>
              <FieldRow
                label={i18nextEditor.t("Phone conversion label")}
                htmlFor="google_ads_phone_conversion_label"
                help={i18nextEditor.t("Label of the phone-call conversion action (the part after the slash in “AW-XXXX/label”). Fires on every phone (tel:) click.")}
              >
                <Input
                  id="google_ads_phone_conversion_label"
                  value={page.google_ads_phone_conversion_label ?? ""}
                  onChange={(e) => {
                    updatePage({ google_ads_phone_conversion_label: e.target.value });
                  }}
                  placeholder={i18nextEditor.t("abcDEFGhiJ")}
                />
              </FieldRow>
            </>
          )}
        </PanelGroup>,

  ];
}
