/**
 * @file ScheduleArtistsGroup.tsx
 * @description Body of the Schedule tab's Artists group: the artist list (name,
 * photo, relative photo size, alias spellings that also match in session artist
 * text). Editor-only.
 */
import { UserRound } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Input } from "@/components/ui/input";
import { ChromeItemList } from "@/components/editor/shared/ChromeItemList";
import { ChromeSlider } from "@/components/editor/shared/ChromeSlider";
import { InlineTitleInput } from "@/components/editor/shared/InlineTitleInput";
import { FieldRow } from "@/components/editor/shared/FieldRow";
import { ImageUpload } from "@/components/editor/shared/ImageUpload";
import { ARTIST_SIZE_MAX, ARTIST_SIZE_MIN } from "@/lib/public/schedule";
import type { ScheduleContent } from "@/lib/editor/schedule-editing";
import { useScheduleList, type ScheduleUpdate } from "./use-schedule-list";
import { PanelNote } from "@/components/editor/shared/PanelNote";

interface ArtistsGroupBodyProps {
  content: ScheduleContent;
  pageId: string;
  update: ScheduleUpdate;
}

export function ArtistsGroupBody({ content, pageId, update }: ArtistsGroupBodyProps) {
  const { t } = useTranslation("editor");
  const list = useScheduleList(content.artists, "artists", update);
  return (
    <>
      <ChromeItemList
        items={content.artists}
        getKey={(a, i) => a.id ?? String(i)}
        onReorder={list.reorder}
        onAdd={() => { list.add({ id: crypto.randomUUID(), name: "" }); }}
        addLabel={t("Add artist")}
        emptyLabel={t("No artists yet")}
        renderItem={(a, index) => {
          const patch = (p: Record<string, unknown>) => { list.patchAt(index, p); };
          return {
            icon: <UserRound />,
            label: a.name || t("Artist {{n}}", { n: index + 1 }),
            onDelete: () => { list.removeAt(index); },
            name: (
              <InlineTitleInput
                value={a.name}
                onChange={(e) => { patch({ name: e.target.value }); }}
                placeholder={t("Artist name")}
                aria-label={t("Artist {{n}} name", { n: index + 1 })}
              />
            ),
            control: (
              <div className="space-y-2">
                <ImageUpload
                  label={t("Photo")}
                  value={a.photo ?? ""}
                  onChange={(url) => { patch({ photo: url }); }}
                  pageId={pageId}
                />
                {a.photo && (
                  <ChromeSlider
                    label={t("Photo size")}
                    value={a.size ?? 100}
                    onChange={(v) => { patch({ size: v }); }}
                    min={ARTIST_SIZE_MIN}
                    max={ARTIST_SIZE_MAX}
                    step={5}
                    unit="%"
                    help={t("Relative to the other artists: enlarge a photo with lots of air around the person, shrink a tightly framed one.")}
                  />
                )}
                <FieldRow label={t("Also matches")} help={t("Other spellings used in sessions, separated by commas.")}>
                  <Input
                    value={a.aliases ?? ""}
                    onChange={(e) => { patch({ aliases: e.target.value }); }}
                    placeholder={t("Optional")}
                  />
                </FieldRow>
                <ImageUpload
                  label={t("Link image")}
                  value={a.linkImage ?? ""}
                  onChange={(url) => { patch({ linkImage: url }); }}
                  pageId={pageId}
                />
                <FieldRow label={t("Link URL")} help={t("The artist's public profile shows the link image as a button that opens this web page. Both are needed.")}>
                  <Input
                    value={a.linkUrl ?? ""}
                    onChange={(e) => { patch({ linkUrl: e.target.value }); }}
                    placeholder="https://…"
                    inputMode="url"
                    autoCapitalize="none"
                    autoCorrect="off"
                    spellCheck={false}
                  />
                </FieldRow>
              </div>
            ),
          };
        }}
      />
      <PanelNote className="mt-2">
        {t("A photo shows on every session whose artists include this name, cropped to the upper half of the body; the session popup shows it whole. Full-body photos with a transparent background work best; use Photo size to match artists whose photos are framed differently.")}
      </PanelNote>
    </>
  );
}
