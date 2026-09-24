import { useTranslation } from "react-i18next";
import { Input } from "@/components/ui/input";
import { FieldRow } from "@/components/editor/shared/FieldRow";
import { toStr } from "@/lib/public/coerce";

interface LocationEditorProps {
  sectionId: string;
  content: Record<string, unknown>;
  onContentChange: (updates: Record<string, unknown>) => void;
}

export default function LocationEditor({ content, onContentChange }: LocationEditorProps) {
  const { t } = useTranslation("editor");
  const str = (key: string): string => toStr(content[key]);

  return (
    <div className="space-y-4">
      <FieldRow label={t("Venue Name")}>
        <Input
          value={str("venueName")}
          onChange={(e) => { onContentChange({ venueName: e.target.value }); }}
          placeholder={t("e.g., Dance Studio XYZ")}
        />
      </FieldRow>

      <FieldRow label={t("Address")}>
        <Input
          value={str("address")}
          onChange={(e) => { onContentChange({ address: e.target.value }); }}
          placeholder={t("123 Main Street")}
        />
      </FieldRow>

      <div className="grid grid-cols-2 gap-4">
        <FieldRow label={t("City")}>
          <Input
            value={str("city")}
            onChange={(e) => { onContentChange({ city: e.target.value }); }}
            placeholder={t("City")}
          />
        </FieldRow>

        <FieldRow label={t("Country")}>
          <Input
            value={str("country")}
            onChange={(e) => { onContentChange({ country: e.target.value }); }}
            placeholder={t("Country")}
          />
        </FieldRow>
      </div>
    </div>
  );
}
