/**
 * @file PassQrView.tsx
 * @description The festival pass as a QR code, a screen of the account sheet (tap the pass on
 * the account screen; Back returns): a large
 * QR of `PASS:<desk code>` (pass-qr.ts) on white, the code under it for reading out, the
 * pass kind and the person's name. Staff scan it at the entrance to find the person at once.
 * The QR encoder (`uqr`) loads only when it opens. A screen inside the sheet, not its own
 * dialog: app dialogs never stack (AppDialog). Export-safe.
 */
import { useEffect, useState } from "react";
import { ArrowLeft } from "lucide-react";
import { APP_TITLE_CLASS, APP_TITLE_STYLE } from "@/lib/public/festival-style";
import { usePublicLanguageCode } from "@/components/public/PublicLanguageContext";
import { formatRef } from "@/lib/public/attendee-pass";
import { passQrText } from "@/lib/public/pass-qr";
import { tp } from "@/lib/public/ui-strings-pass";

export function PassQrView({ name, passLabel, code, onBack }: { name: string; passLabel: string; code: string; onBack: () => void }) {
  const lang = usePublicLanguageCode();
  const [svg, setSvg] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    void import("uqr").then(({ renderSVG }) => {
      if (!cancelled) setSvg(renderSVG(passQrText(code), { ecc: "M", border: 2, pixelSize: 10, whiteColor: "#ffffff", blackColor: "#000000" }));
    });
    return () => { cancelled = true; };
  }, [code]);

  return (
    <div className="text-center" data-pass-qr>
      <button type="button" onClick={onBack} className="-ml-1 flex items-center gap-1 text-base font-semibold opacity-80">
        <ArrowLeft className="h-5 w-5" aria-hidden />
        {tp("profileBack", lang)}
      </button>
      <h3 className={`mt-3 text-2xl ${APP_TITLE_CLASS}`} style={APP_TITLE_STYLE}>{passLabel || tp("passQrTitle", lang)}</h3>
      <p className="mt-1 text-base opacity-80">{name}</p>
      <div
        className="mx-auto mt-5 aspect-square w-full max-w-[18rem] rounded-2xl bg-white p-3 [&_svg]:h-full [&_svg]:w-full"
        role="img"
        aria-label={tp("passQrTitle", lang)}
        data-testid="pass-qr"
        // uqr's own SVG markup for our own text: no user input reaches it unescaped.
        dangerouslySetInnerHTML={svg ? { __html: svg } : undefined}
      />
      <p className="mt-4 font-mono text-3xl font-bold tracking-wider" data-pass-code>{formatRef(code)}</p>
      <p className="mt-2 text-base opacity-80">{tp("passQrHint", lang)}</p>
    </div>
  );
}
