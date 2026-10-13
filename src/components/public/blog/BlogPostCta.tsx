/**
 * @file BlogPostCta.tsx
 * @description Optional call-to-action button at the end of a blog post: shown only when
 * `cta_enabled` is on AND both `cta_text` and `cta_url` are set. Renders with the SAME CtaButtonView + page button styles (usePublicStyles) as the
 * section buttons, resolves the destination through the CTA anchor (internal page → same-tab
 * SPA navigation, WhatsApp / tel: → contact tracking, external → new tab), and reports every
 * click as GA4 `cta_click` (`link_type: "blog_post"`) — consent-gated, no-op in the preview.
 */
import type React from "react";
import { CtaButtonView } from "@/components/public/shared/CtaButton";
import { useCtaAnchorProps } from "@/lib/public/cta-link";
import { trackGoogleEvent } from "@/lib/google-tags";
import { useEffectiveColors } from "@/hooks/public/use-effective-colors";
import { useStyleSettings } from "@/hooks/public/use-style-settings";
import { usePublicStyles } from "@/hooks/public/use-public-styles";
import type { BlogPost, Page } from "@/types";

interface BlogPostCtaProps {
  post: Pick<BlogPost, "slug" | "cta_enabled" | "cta_text" | "cta_url">;
  page: Partial<Page>;
}

export function BlogPostCta({ post, page }: BlogPostCtaProps) {
  const label = (post.cta_text ?? "").trim();
  const target = (post.cta_url ?? "").trim();
  const colors = useEffectiveColors(page);
  const styleSettings = useStyleSettings(page);
  const { getButtonStyle, getCtaAnimationClass, getAnimationSpeedClass } = usePublicStyles(styleSettings, {
    accent: colors.accent,
    primary: colors.primary,
    gradientStart: colors.gradientStart,
    gradientEnd: colors.gradientEnd,
    buttonText: colors.buttonText,
    buttonGradientStart: page.button_gradient_start,
    buttonGradientEnd: page.button_gradient_end,
  });
  const anchor = useCtaAnchorProps("url", target || null, page.sections ?? []);

  if (post.cta_enabled !== true || !label || !anchor) return null;

  const trackedAnchor = {
    ...anchor,
    onClick: (e: React.MouseEvent) => {
      trackGoogleEvent("cta_click", { link_type: "blog_post", post_slug: post.slug });
      anchor.onClick?.(e);
    },
  };

  return (
    <div className="mt-12 flex justify-center" data-blog-post-cta="">
      <CtaButtonView
        config={{ label }}
        anchor={trackedAnchor}
        getButtonStyle={getButtonStyle}
        getCtaAnimationClass={getCtaAnimationClass}
        getAnimationSpeedClass={getAnimationSpeedClass}
      />
    </div>
  );
}
