// web-push is a dependency of the EXPORTED site (server/worker/export-package/package.json),
// not of the editor, so tsc cannot resolve it here. push.mjs loads it with
// `(await import("web-push")).default`; this is the part it uses.
declare module "web-push" {
  export interface WebPush {
    sendNotification(
      subscription: { endpoint: string; keys: { p256dh: string; auth: string } },
      payload: string,
      options: {
        vapidDetails: { subject: string; publicKey: string; privateKey: string };
        TTL: number;
        urgency: "very-low" | "low" | "normal" | "high";
        timeout: number;
      },
    ): Promise<unknown>;
  }
  const webpush: WebPush;
  export default webpush;
}
