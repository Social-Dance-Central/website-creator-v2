/**
 * @file NoBackend.tsx
 * @description The `/manage` notice shown when the published app has no app
 * backend configured yet. Export-safe.
 */
export function NoBackend() {
  return (
    <div className="rounded-2xl border border-border bg-card p-4 text-card-foreground">
      <p className="font-semibold">This app has no backend yet.</p>
      <p className="mt-1 text-sm text-muted-foreground">
        An admin sets it up in the editor under Admin → App backend, then publishes the app again.
      </p>
    </div>
  );
}
