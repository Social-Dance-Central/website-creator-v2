import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Input } from "@/components/ui/input";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Info } from "lucide-react";
import { FieldRow } from "@/components/editor/shared/FieldRow";
import { ChromeSegmented } from "@/components/editor/shared/ChromeSegmented";

type BlockAlignment = "none" | "left" | "center" | "right";
type SpotifySize = "compact" | "standard" | "tall";
type SpotifyTheme = "dark" | "light";

interface SpotifyEditorProps {
  sectionId: string;
  content: Record<string, unknown>;
  onContentChange: (updates: Record<string, unknown>) => void;
}

export default function SpotifyEditor({ content, onContentChange }: SpotifyEditorProps) {
  const { t } = useTranslation("editor");

  const SIZES: Array<{ value: SpotifySize; label: string }> = [
    { value: "compact", label: t("Compact") },
    { value: "standard", label: t("Standard") },
    { value: "tall", label: t("Tall") },
  ];
  const THEMES: Array<{ value: SpotifyTheme; label: string }> = [
    { value: "light", label: t("Light") },
    { value: "dark", label: t("Dark") },
  ];
  const ALIGNMENTS: Array<{ value: BlockAlignment; label: string }> = [
    { value: "none", label: t("Original") },
    { value: "left", label: t("Left") },
    { value: "center", label: t("Center") },
    { value: "right", label: t("Right") },
  ];

  const urlFromContent = typeof content.spotifyUrl === "string" ? content.spotifyUrl : "";
  const size: SpotifySize =
    content.spotifySize === "compact" || content.spotifySize === "tall" ? content.spotifySize : "standard";
  const theme: SpotifyTheme = content.spotifyTheme === "dark" ? "dark" : "light";
  const alignment: BlockAlignment =
    content.spotifyAlignment === "left" ||
    content.spotifyAlignment === "center" ||
    content.spotifyAlignment === "right"
      ? content.spotifyAlignment
      : "none";

  const [localUrl, setLocalUrl] = useState(urlFromContent);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Mirrors localUrl so the unmount cleanup (a stale closure over the render that
  // scheduled the timeout) can still flush the LATEST typed value.
  const pendingValueRef = useRef<string | null>(null);
  const onContentChangeRef = useRef(onContentChange);
  onContentChangeRef.current = onContentChange;

  useEffect(() => {
    setLocalUrl(urlFromContent);
  }, [urlFromContent]);

  useEffect(() => {
    return () => {
      // Flush a pending edit on unmount (e.g. switching sections) instead of
      // dropping it when clearTimeout cancels the scheduled write.
      if (debounceRef.current !== null) {
        clearTimeout(debounceRef.current);
        if (pendingValueRef.current !== null) {
          onContentChangeRef.current({ spotifyUrl: pendingValueRef.current });
          pendingValueRef.current = null;
        }
      }
    };
  }, []);

  const handleChange = (value: string) => {
    setLocalUrl(value);
    pendingValueRef.current = value;
    if (debounceRef.current !== null) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => {
      onContentChange({ spotifyUrl: value });
      pendingValueRef.current = null;
      debounceRef.current = null;
    }, 500);
  };

  // Flush immediately on blur so a quick tab-away doesn't sit on an unsaved edit.
  const handleBlur = () => {
    if (debounceRef.current === null) return;
    clearTimeout(debounceRef.current);
    debounceRef.current = null;
    if (pendingValueRef.current !== null) {
      onContentChange({ spotifyUrl: pendingValueRef.current });
      pendingValueRef.current = null;
    }
  };

  return (
    <div className="space-y-4">
      <Alert className="bg-chrome-surface-2">
        <Info className="h-4 w-4" />
        <AlertDescription className="text-sm">
          {t("Paste a Spotify link. In Spotify, open a playlist, album, track, artist or podcast → Share → Copy link.")}
        </AlertDescription>
      </Alert>

      <FieldRow
        label={t("Spotify link")}
        htmlFor="spotify-url"
        help={t("Works with any Spotify share link, for example https://open.spotify.com/playlist/…")}
      >
        <Input
          id="spotify-url"
          value={localUrl}
          onChange={(e) => { handleChange(e.target.value); }}
          onBlur={handleBlur}
          placeholder="https://open.spotify.com/playlist/…"
          className="font-mono text-sm"
          onKeyDown={(e) => { e.stopPropagation(); }}
        />
      </FieldRow>

      <FieldRow label={t("Player size")}>
        <ChromeSegmented
          ariaLabel={t("Player size")}
          value={size}
          onChange={(v) => { onContentChange({ spotifySize: v }); }}
          options={SIZES}
        />
      </FieldRow>

      <FieldRow label={t("Theme")} help={t("Spotify only offers two dark shades — Light is a lighter grey, Dark is near-black. There is no white player.")}>
        <ChromeSegmented
          ariaLabel={t("Player theme")}
          value={theme}
          onChange={(v) => { onContentChange({ spotifyTheme: v }); }}
          options={THEMES}
        />
      </FieldRow>

      <FieldRow label={t("Alignment")}>
        <ChromeSegmented
          ariaLabel={t("Player alignment")}
          value={alignment}
          onChange={(v) => { onContentChange({ spotifyAlignment: v }); }}
          options={ALIGNMENTS}
        />
      </FieldRow>
    </div>
  );
}
