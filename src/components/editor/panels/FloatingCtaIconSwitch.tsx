/**
 * @file FloatingCtaIconSwitch.tsx
 * @description The "Show as a social network icon" switch of a floating button: the
 * site-wide one (CTAPanel) and a sub-page's own (pages/floating-cta-group). Its helper
 * line says what the switch does with the button's current link: which network's icon
 * shows, or that the link is not a network and the label stays. Chrome-only tokens.
 */

import { useTranslation } from "react-i18next";
import { ChromeSwitchRow } from "@/components/editor/shared/ChromeSwitchRow";
import { SOCIAL_PLATFORM_NAMES, socialPlatformOfLink } from "@/lib/public/social-platform";

interface FloatingCtaIconSwitchProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  /** The button's effective action: its own link, else the one it inherits. */
  type: string | undefined;
  target: string | undefined;
}

export function FloatingCtaIconSwitch({ checked, onChange, type, target }: FloatingCtaIconSwitchProps) {
  const { t } = useTranslation("editor");
  const network = socialPlatformOfLink(type, target);

  let help: string;
  if (!checked) {
    help = t("A round button with the icon of the network the link goes to, such as WhatsApp or Instagram, instead of the label.");
  } else if (network) {
    help = t("Shows the {{network}} icon. Screen readers read the label.", { network: SOCIAL_PLATFORM_NAMES[network] });
  } else {
    // Built from the table the detection uses, so the list cannot fall behind it.
    help = t("This link does not go to a social network, so the button keeps its label. It works with: {{networks}}.", {
      networks: Object.values(SOCIAL_PLATFORM_NAMES).join(", "),
    });
  }

  return (
    <ChromeSwitchRow
      label={t("Show as a social network icon")}
      checked={checked}
      onChange={onChange}
      help={help}
    />
  );
}
