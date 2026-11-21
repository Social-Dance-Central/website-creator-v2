import { useState, useEffect } from "react";
import { zonedTimeToInstant } from "@shared/session-reminders";
import { withAlpha } from "@/lib/colors";
import { pad2 } from "@/lib/utils";
import { usePublicLanguageCode } from "@/components/public/PublicLanguageContext";
import { t } from "@/lib/public/ui-strings";

interface CountdownSectionProps {
  targetDate?: string;
  targetTime?: string;
  timezone?: string;
  expiredText?: string;
  style?: string;
  alignment?: string;
  glowColor?: string;
  /** When explicitly false, the seconds unit is omitted. Defaults to shown. */
  showSeconds?: boolean;
}

/**
 * The instant of `date` at `time` in `timezone` (the shared zone math, DST-correct: the
 * offset is read at the target instant, not at a UTC reading of the wall time). Without a
 * zone, or with one that is not a valid IANA zone or a date/time that is not
 * `YYYY-MM-DD` / `HH:MM`, it falls back to the visitor's local time like a plain date.
 */
function resolveTargetMoment(date: string, time: string, timezone?: string): Date {
  const instant = timezone ? zonedTimeToInstant(date, time, timezone) : null;
  return instant === null ? new Date(`${date}T${time}:00`) : new Date(instant);
}

interface TimeLeft {
  days: number;
  hours: number;
  minutes: number;
  seconds: number;
}

export default function CountdownSection({
  targetDate,
  targetTime = "00:00",
  timezone,
  expiredText = "Event Started!",
  style = "cards",
  alignment = "center",
  glowColor,
  showSeconds = true,
}: CountdownSectionProps) {
  const lang = usePublicLanguageCode();
  const [timeLeft, setTimeLeft] = useState<TimeLeft | null>(null);
  const [isExpired, setIsExpired] = useState(false);

  useEffect(() => {
    if (!targetDate) return;

    const calculateTimeLeft = () => {
      const targetDateTime = resolveTargetMoment(targetDate, targetTime, timezone);
      const now = new Date();
      const difference = targetDateTime.getTime() - now.getTime();

      // An unparseable target date/time produces NaN, which fails `<= 0` (NaN
      // comparisons are always false) and would otherwise render literal "NaN"
      // in every unit below — treat it as expired instead.
      if (Number.isNaN(difference) || difference <= 0) {
        setIsExpired(true);
        setTimeLeft(null);
        return;
      }

      setIsExpired(false);
      setTimeLeft({
        days: Math.floor(difference / (1000 * 60 * 60 * 24)),
        hours: Math.floor((difference / (1000 * 60 * 60)) % 24),
        minutes: Math.floor((difference / 1000 / 60) % 60),
        seconds: Math.floor((difference / 1000) % 60),
      });
    };

    calculateTimeLeft();
    const timer = setInterval(calculateTimeLeft, 1000);
    return () => { clearInterval(timer); };
  }, [targetDate, targetTime, timezone]);

  if (!targetDate) {
    return (
      <div className="text-center text-muted-foreground py-8">
        Set a target date to display the countdown
      </div>
    );
  }

  const alignmentClass =
    alignment === "left"
      ? "justify-start"
      : alignment === "right"
        ? "justify-end"
        : "justify-center";

  if (isExpired) {
    return (
      <div className={`flex ${alignmentClass}`}>
        <div className="text-2xl md:text-3xl font-bold text-primary animate-pulse">
          {expiredText}
        </div>
      </div>
    );
  }

  if (!timeLeft) return null;

  const units = [
    { value: timeLeft.days, label: t("countdownDays", lang), max: 365 },
    { value: timeLeft.hours, label: t("countdownHours", lang), max: 24 },
    { value: timeLeft.minutes, label: t("countdownMinutes", lang), max: 60 },
    ...(showSeconds
      ? [{ value: timeLeft.seconds, label: t("countdownSeconds", lang), max: 60 }]
      : []),
  ];

  if (style === "simple") {
    return (
      <div className={`flex ${alignmentClass}`}>
        <div className="flex items-center gap-2 text-2xl md:text-4xl font-bold font-heading">
          {units.map((unit, i) => (
            <span key={unit.label} className="flex items-center gap-2">
              <span className="tabular-nums">{pad2(unit.value)}</span>
              <span className="text-sm md:text-base font-normal text-muted-foreground">
                {unit.label}
              </span>
              {i < units.length - 1 && (
                <span className="text-muted-foreground mx-1">:</span>
              )}
            </span>
          ))}
        </div>
      </div>
    );
  }

  if (style === "flip") {
    return (
      <div className={`flex flex-wrap gap-4 md:gap-6 ${alignmentClass}`}>
        {units.map((unit, i) => {
          const digits = pad2(unit.value).split("");
          return (
            <div key={unit.label} className="flex items-center gap-4 md:gap-6">
              <div className="flex flex-col items-center">
                <div className="flex gap-1">
                  {digits.map((digit, idx) => (
                    <div key={`${unit.label}-${String(idx)}-${digit}`} className="relative">
                      <div
                        className="relative bg-card rounded-lg overflow-hidden shadow-lg"
                        style={{
                          boxShadow: glowColor
                            ? `0 4px 20px ${withAlpha(glowColor, 19)}`
                            : "0 4px 20px color-mix(in srgb, var(--primary) 20%, transparent)",
                        }}
                      >
                        <div className="px-3 py-2 md:px-5 md:py-3 bg-card border-b border-border/30">
                          <span className="text-3xl md:text-5xl font-bold font-heading tabular-nums">
                            {digit}
                          </span>
                        </div>
                        <div className="absolute inset-x-0 bottom-0 h-1/2 bg-gradient-to-b from-transparent to-black/10 pointer-events-none" />
                        <div className="absolute inset-x-0 top-1/2 h-px bg-border/50" />
                      </div>
                    </div>
                  ))}
                </div>
                <span className="mt-2 text-xs md:text-sm font-medium text-muted-foreground tracking-wider">
                  {unit.label}
                </span>
              </div>
              {i < units.length - 1 && (
                <span className="text-2xl md:text-4xl font-bold text-muted-foreground self-start mt-4 md:mt-5">
                  :
                </span>
              )}
            </div>
          );
        })}
      </div>
    );
  }

  if (style === "minimal") {
    return (
      <div className={`flex ${alignmentClass}`}>
        <div className="flex items-baseline gap-1 md:gap-2">
          {units.map((unit, i) => (
            <span key={unit.label} className="flex items-baseline">
              <span
                className="text-5xl md:text-7xl font-bold font-heading tabular-nums"
                style={{
                  color: i === units.length - 1 ? glowColor ?? "var(--primary)" : undefined,
                }}
              >
                {pad2(unit.value)}
              </span>
              {i < units.length - 1 && (
                <span className="text-3xl md:text-5xl font-light text-muted-foreground mx-1 md:mx-2">
                  :
                </span>
              )}
            </span>
          ))}
        </div>
      </div>
    );
  }

  if (style === "circles") {
    const size = 90;
    const strokeWidth = 4;
    const radius = (size - strokeWidth) / 2;
    const circumference = 2 * Math.PI * radius;

    return (
      <div className={`flex flex-wrap gap-4 md:gap-6 ${alignmentClass}`}>
        {units.map((unit) => {
          const progress = unit.value / unit.max;
          const strokeDashoffset = circumference * (1 - progress);
          return (
            <div key={unit.label} className="flex flex-col items-center">
              <div className="relative" style={{ width: size, height: size }}>
                <svg className="absolute inset-0 -rotate-90" width={size} height={size}>
                  <circle
                    cx={size / 2}
                    cy={size / 2}
                    r={radius}
                    fill="none"
                    stroke="var(--muted)"
                    strokeWidth={strokeWidth}
                  />
                  <circle
                    cx={size / 2}
                    cy={size / 2}
                    r={radius}
                    fill="none"
                    stroke={glowColor ?? "var(--primary)"}
                    strokeWidth={strokeWidth}
                    strokeLinecap="round"
                    strokeDasharray={circumference}
                    strokeDashoffset={strokeDashoffset}
                    className="transition-all duration-1000 ease-linear"
                  />
                </svg>
                <div className="absolute inset-0 flex items-center justify-center">
                  <span className="text-2xl md:text-3xl font-bold font-heading tabular-nums">
                    {pad2(unit.value)}
                  </span>
                </div>
              </div>
              <span className="mt-2 text-xs font-medium text-muted-foreground tracking-wider">
                {unit.label}
              </span>
            </div>
          );
        })}
      </div>
    );
  }

  if (style === "underline") {
    return (
      <div className={`flex flex-wrap gap-6 md:gap-10 ${alignmentClass}`}>
        {units.map((unit) => (
          <div key={unit.label} className="flex flex-col items-center">
            <span className="text-4xl md:text-6xl font-bold font-heading tabular-nums">
              {pad2(unit.value)}
            </span>
            <div
              className="w-full h-1 rounded-full mt-2"
              style={{ backgroundColor: glowColor ?? "var(--primary)" }}
            />
            <span className="mt-2 text-xs md:text-sm font-medium text-muted-foreground tracking-wider">
              {unit.label}
            </span>
          </div>
        ))}
      </div>
    );
  }

  // Cards style (default)
  return (
    <div className={`flex flex-wrap gap-3 md:gap-4 ${alignmentClass}`}>
      {units.map((unit, i) => (
        <div key={unit.label} className="flex items-center gap-3 md:gap-4">
          <div className="flex flex-col items-center">
            <div className="relative group">
              <div
                className="absolute -inset-0.5 rounded-xl blur-sm opacity-75 group-hover:opacity-100 transition-opacity"
                style={{
                  background: glowColor
                    ? `linear-gradient(to bottom right, ${withAlpha(glowColor, 50)}, ${withAlpha(glowColor, 25)})`
                    : "linear-gradient(to bottom right, color-mix(in srgb, var(--primary) 50%, transparent), color-mix(in srgb, var(--accent) 50%, transparent))",
                }}
              />
              <div className="relative bg-card rounded-xl px-4 py-3 md:px-6 md:py-4 min-w-[70px] md:min-w-[90px] shadow-lg">
                <span className="block text-3xl md:text-5xl font-bold font-heading tabular-nums text-center transition-all duration-300">
                  {pad2(unit.value)}
                </span>
              </div>
            </div>
            <span className="mt-2 text-xs md:text-sm font-medium text-muted-foreground tracking-wider">
              {unit.label}
            </span>
          </div>
          {i < units.length - 1 && (
            <span className="text-2xl md:text-4xl font-bold text-muted-foreground self-start mt-3 md:mt-4">
              :
            </span>
          )}
        </div>
      ))}
    </div>
  );
}
