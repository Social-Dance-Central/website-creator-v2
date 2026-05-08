export const HERO_LAYOUT = {
  CENTERED: "centered",
  SPLIT: "split",
  LEFT: "left",
  RIGHT: "right",
  STACKED: "stacked",
  MINIMAL: "minimal",
} as const;

export type HeroLayoutValue = (typeof HERO_LAYOUT)[keyof typeof HERO_LAYOUT];

export const HERO_LAYOUTS: Array<{ value: HeroLayoutValue; label: string; description: string }> = [
  { value: "centered", label: "Centered", description: "Title and content centered over hero image" },
  { value: "split", label: "Split", description: "Content on one side, image on the other" },
  { value: "left", label: "Left Aligned", description: "Content aligned to the left" },
  { value: "right", label: "Right Aligned", description: "Content aligned to the right" },
  { value: "stacked", label: "Stacked", description: "Content stacked vertically" },
  { value: "minimal", label: "Minimal", description: "Clean minimal hero with less visual weight" },
];
