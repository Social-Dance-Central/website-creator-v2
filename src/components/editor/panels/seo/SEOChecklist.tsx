import { CheckCircle2, XCircle, AlertCircle } from "lucide-react";
import { useTranslation } from "react-i18next";

interface ChecklistItem {
  label: string;
  status: "pass" | "fail" | "warning";
  hint?: string;
}

interface SEOChecklistProps {
  items: ChecklistItem[];
  /** Labels and hints are already in the editor's language (they carry numbers): show them as they are. */
  translated?: boolean;
}

export const SEOChecklist = ({ items, translated = false }: SEOChecklistProps) => {
  const { t: translate } = useTranslation("editor");
  const t = (text: string) => (translated ? text : translate(text));

  const getIcon = (status: ChecklistItem["status"]) => {
    switch (status) {
      case "pass":
        return <CheckCircle2 className="w-4 h-4 text-green-500" />;
      case "fail":
        return <XCircle className="w-4 h-4 text-red-500" />;
      case "warning":
        return <AlertCircle className="w-4 h-4 text-yellow-500" />;
    }
  };

  return (
    <div className="space-y-1.5">
      {items.map((item, index) => (
        <div key={index} className="flex items-start gap-2 text-sm">
          {getIcon(item.status)}
          <div className="flex-1">
            <span
              className={
                item.status === "pass"
                  ? "text-foreground"
                  : "text-muted-foreground"
              }
            >
              {t(item.label)}
            </span>
            {item.hint !== undefined && item.status !== "pass" && (
              <p className="text-xs text-muted-foreground mt-0.5">
                {t(item.hint)}
              </p>
            )}
          </div>
        </div>
      ))}
    </div>
  );
};
