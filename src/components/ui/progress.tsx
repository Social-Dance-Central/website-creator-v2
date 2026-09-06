import { cn } from "@/lib/utils"

interface ProgressProps {
  /** Completion percentage, 0–100. Values outside the range are clamped. */
  value: number
  className?: string
}

/**
 * Minimal determinate progress bar: a muted track with a primary-colored
 * indicator whose width tracks `value` (0–100) with a smooth transition.
 */
function Progress({ value, className }: ProgressProps) {
  const pct = Math.min(100, Math.max(0, value))
  return (
    <div
      role="progressbar"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(pct)}
      className={cn("h-1.5 w-full overflow-hidden rounded-full bg-muted", className)}
    >
      <div
        className="h-full rounded-full bg-chrome-accent transition-[width] duration-300 ease-out"
        style={{ width: `${String(pct)}%` }}
      />
    </div>
  )
}

export { Progress }
