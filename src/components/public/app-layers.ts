/**
 * @file app-layers.ts
 * @description The stacking order of the public site's floating UI, in one place (these were
 * literals 40/50/55/58/60 scattered over a dozen files). Lowest to highest:
 *
 * - `floating` (40): buttons that float over the page, the festival app's bell and account
 *   button, the floating call-to-action;
 * - `edge` (50): cards and bars fixed to a screen edge (cookie banner, install banner and
 *   notification prompt, the floating language switcher, the bell's outcome bubble). The site
 *   navigation (sticky header, dropdowns) keeps its own `z-50`, level with this one;
 * - `inbox` (55): the announcements inbox panel (over the edge cards, under the banners);
 * - `banner` (58): the in-app banners at the top (over the floating bell and account button);
 * - `dialog` (60): the modal dialogs (announcement popup, account sheet, the gallery lightbox,
 *   and the `ui/dialog` modals: the schedule's session / share / tutorial dialogs and the cookie
 *   preferences, which pass it as `DialogContent`'s `layerClassName`);
 * - `popup` (61): the open list of a `ui/select` (schedule filters, form fields), over
 *   everything, since one can open inside a dialog (PageChrome's SelectLayerProvider).
 *
 * Values are full Tailwind class names so the compiler finds them. Values never change meaning:
 * move a layer by editing it here, not at the use site. Export-safe.
 */
export const APP_Z = {
  floating: "z-40",
  edge: "z-50",
  inbox: "z-[55]",
  banner: "z-[58]",
  dialog: "z-[60]",
  popup: "z-[61]",
} as const;
