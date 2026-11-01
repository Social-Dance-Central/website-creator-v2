import { clsx, type ClassValue } from "clsx"
import { twMerge } from "tailwind-merge"

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

/** A non-negative integer as at least two digits ("7" -> "07"): clocks, countdowns, date stamps. */
export function pad2(value: number): string {
  return String(value).padStart(2, "0")
}
