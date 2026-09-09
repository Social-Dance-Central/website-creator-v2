export interface NavItem {
  id: string;
  label: string;
  type: "scroll" | "page";
  target: string;
  children?: NavItem[];
}
