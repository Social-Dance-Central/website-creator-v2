/**
 * @file NoBackend.tsx
 * @description The `/manage` notice shown when the published app has no app
 * backend configured yet. Export-safe.
 */
import { useManageText } from "./manage-ui";

export function NoBackend() {
  const text = useManageText();
  return (
    <div className="rounded-2xl border border-border bg-card p-4 text-card-foreground">
      <p className="font-semibold">{text("noBackendTitle")}</p>
      <p className="mt-1 text-sm text-muted-foreground">{text("noBackendBody")}</p>
    </div>
  );
}
