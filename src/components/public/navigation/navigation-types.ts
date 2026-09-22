export interface NavItem {
  id: string;
  label: string;
  type: "scroll" | "page" | "external" | "home";
  target: string;
  /** External items only: open the destination in a new tab (default true). */
  newTab?: boolean;
  children?: NavItem[];
}
