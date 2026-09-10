/** Build the direct disclosure groups required by PanelList for consent and trackers. */
import { Cookie, BarChart3, Megaphone, LineChart } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { PanelGroup } from "@/components/editor/shared/PanelGroup";
import { FieldRow } from "@/components/editor/shared/FieldRow";
import { ChromeSwitchRow } from "@/components/editor/shared/ChromeSwitchRow";
import { consentDependentSummary } from "@/lib/editor/panel-summaries";
import type { Page } from "@/types";

/** Keep tracker toggles and the cookie-banner dependency together. No state or effects. */
export function buildTrackingSettingsGroups(page: Page, updatePage: (updates: Partial<Page>) => void) {
  return [

        <PanelGroup
          key="consent"
          title="Cookie Consent"
          summary={
            page.cookie_consent_enabled === false
              ? "Banner off"
              : page.privacy_policy_url
                ? "Banner on · privacy URL set"
                : "Banner on"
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
            label: "Enable cookie banner",
          }}
        >
          <FieldRow
            label="Privacy policy URL (optional)"
            htmlFor="privacy_policy_url"
            help="Linked from the banner and the &ldquo;Manage Cookies&rdquo; dialog."
          >
            <Input
              id="privacy_policy_url"
              value={page.privacy_policy_url ?? ""}
              onChange={(e) => {
                updatePage({ privacy_policy_url: e.target.value });
              }}
              placeholder="https://example.com/privacy"
            />
          </FieldRow>
          <FieldRow
            label="Banner text (optional)"
            htmlFor="cookie_banner_text"
            help="Overrides the default notice for all languages. Leave blank to keep the translated default."
          >
            <Textarea
              id="cookie_banner_text"
              value={page.cookie_banner_text ?? ""}
              onChange={(e) => {
                updatePage({ cookie_banner_text: e.target.value });
              }}
              rows={3}
              placeholder="Leave blank to use the built-in, language-aware notice."
            />
          </FieldRow>
        </PanelGroup>,
        <PanelGroup
          key="posthog"
          title="PostHog"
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
            label: "Enable PostHog",
          }}
        >
          <FieldRow label="Project API key" htmlFor="posthog_api_key">
            <Input
              id="posthog_api_key"
              value={page.posthog_api_key ?? ""}
              onChange={(e) => {
                updatePage({ posthog_api_key: e.target.value });
              }}
              placeholder="phc_..."
            />
          </FieldRow>
          <FieldRow label="API host (optional)" htmlFor="posthog_api_host">
            <Input
              id="posthog_api_host"
              value={page.posthog_api_host ?? ""}
              onChange={(e) => {
                updatePage({ posthog_api_host: e.target.value });
              }}
              placeholder="https://eu.i.posthog.com"
            />
          </FieldRow>
          <ChromeSwitchRow
            label="Require consent before tracking"
            checked={page.posthog_consent_mode === "consent-first"}
            onChange={(checked) => {
              updatePage({
                posthog_consent_mode: checked ? "consent-first" : "cookieless-default",
              });
            }}
            help={
              page.posthog_consent_mode === "consent-first"
                ? "No analytics load until a visitor accepts (strictest; recommended for the EU)."
                : "Runs cookieless/anonymous immediately and upgrades to cookies on consent."
            }
          />
        </PanelGroup>,
        <PanelGroup
          key="meta"
          title="Meta Pixel"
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
            label: "Enable Meta Pixel",
          }}
        >
          <FieldRow label="Pixel ID" htmlFor="meta_pixel_id">
            <Input
              id="meta_pixel_id"
              value={page.meta_pixel_id ?? ""}
              onChange={(e) => {
                updatePage({ meta_pixel_id: e.target.value });
              }}
              placeholder="1234567890"
            />
          </FieldRow>
        </PanelGroup>,
        <PanelGroup
          key="google"
          title="Google tags"
          summary={
            page.google_tags_enabled === true && page.cookie_consent_enabled !== false
              ? "GA4 · Ads"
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
            label: "Enable Google tags",
          }}
        >
          <FieldRow label="GA4 measurement ID" htmlFor="ga4_measurement_id">
            <Input
              id="ga4_measurement_id"
              value={page.ga4_measurement_id ?? ""}
              onChange={(e) => {
                updatePage({ ga4_measurement_id: e.target.value });
              }}
              placeholder="G-XXXXXXXXXX"
            />
          </FieldRow>
          <FieldRow label="Google Ads ID (optional)" htmlFor="google_ads_id">
            <Input
              id="google_ads_id"
              value={page.google_ads_id ?? ""}
              onChange={(e) => {
                updatePage({ google_ads_id: e.target.value });
              }}
              placeholder="AW-XXXXXXXXX"
            />
          </FieldRow>
          {(page.google_ads_id ?? "").trim() !== "" && (
            <FieldRow
              label="Ads conversion label"
              htmlFor="google_ads_conversion_label"
              help="The label from your conversion action (the part after the slash in &ldquo;AW-XXXX/label&rdquo;). One conversion fires on booking / WhatsApp clicks and form submits."
            >
              <Input
                id="google_ads_conversion_label"
                value={page.google_ads_conversion_label ?? ""}
                onChange={(e) => {
                  updatePage({ google_ads_conversion_label: e.target.value });
                }}
                placeholder="abcDEFGhiJ"
              />
            </FieldRow>
          )}
        </PanelGroup>,

  ];
}
