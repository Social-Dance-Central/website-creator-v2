/**
 * @file CountdownSection.tsx
 * @description Displays an animated countdown timer to a target date/time.
 * Features multiple display styles including cards, flip, circles, and more.
 */

import { useState, useEffect } from "react";

interface CountdownSectionProps {
  targetDate?: string;
  targetTime?: string;
  expiredText?: string;
  style?: "cards" | "simple" | "flip" | "minimal" | "circles" | "underline";
  alignment?: "left" | "center" | "right";
  glowColor?: string;
}

interface TimeLeft {
  days: number;
  hours: number;
  minutes: number;
  seconds: number;
}

export const CountdownSection = ({
  targetDate,
  targetTime = "00:00",
  expiredText = "Event Started!",
  style = "cards",
  alignment = "center",
  glowColor,
}: CountdownSectionProps) => {
  const [timeLeft, setTimeLeft] = useState<TimeLeft | null>(null);
  const [isExpired, setIsExpired] = useState(false);

  useEffect(() => {
    if (!targetDate) return;

    const calculateTimeLeft = () => {
      const targetDateTime = new Date(`${targetDate}T${targetTime}:00`);
      const now = new Date();
      const difference = targetDateTime.getTime() - now.getTime();

      if (difference <= 0) {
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

    return () => clearInterval(timer);
  }, [targetDate, targetTime]);

  if (!targetDate) {
    return (
      <div className="text-center text-muted-foreground py-8">
        Set a target date to display the countdown
      </div>
    );
  }

  const alignmentClass = {
    left: "justify-start",
    center: "justify-center",
    right: "justify-end",
  }[alignment];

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
    { value: timeLeft.days, label: "DAYS", max: 365 },
    { value: timeLeft.hours, label: "HOURS", max: 24 },
    { value: timeLeft.minutes, label: "MINUTES", max: 60 },
    { value: timeLeft.seconds, label: "SECONDS", max: 60 },
  ];

  // Simple style - inline text
  if (style === "simple") {
    return (
      <div className={`flex ${alignmentClass}`}>
        <div className="flex items-center gap-2 text-2xl md:text-4xl font-bold font-heading">
          {units.map((unit, i) => (
            <span key={unit.label} className="flex items-center gap-2">
              <span className="tabular-nums">{String(unit.value).padStart(2, "0")}</span>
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

  // Flip style - classic flip clock look
  if (style === "flip") {
    return (
      <div className={`flex flex-wrap gap-4 md:gap-6 ${alignmentClass}`}>
        {units.map((unit, i) => {
          const digits = String(unit.value).padStart(2, "0").split("");
          return (
            <div key={unit.label} className="flex items-center gap-4 md:gap-6">
              <div className="flex flex-col items-center">
                <div className="flex gap-1">
                  {digits.map((digit, idx) => (
                    <div key={idx} className="relative">
                      {/* Flip card */}
                      <div className="relative bg-card rounded-lg overflow-hidden shadow-lg"
                        style={{ 
                          boxShadow: glowColor 
                            ? `0 4px 20px ${glowColor}30` 
                            : '0 4px 20px hsl(var(--primary) / 0.2)'
                        }}
                      >
                        {/* Top half */}
                        <div className="px-3 py-2 md:px-5 md:py-3 bg-card border-b border-border/30">
                          <span className="text-3xl md:text-5xl font-bold font-heading tabular-nums">
                            {digit}
                          </span>
                        </div>
                        {/* Bottom half with slight gradient for 3D effect */}
                        <div className="absolute inset-x-0 bottom-0 h-1/2 bg-gradient-to-b from-transparent to-black/10 pointer-events-none" />
                        {/* Center line */}
                        <div className="absolute inset-x-0 top-1/2 h-px bg-border/50" />
                      </div>
                    </div>
                  ))}
                </div>
                <span className="mt-2 text-xs md:text-sm font-medium text-muted-foreground tracking-wider">
                  {unit.label}
                </span>
              </div>
              {/* Colon separator */}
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

  // Minimal style - ultra clean numbers only
  if (style === "minimal") {
    return (
      <div className={`flex ${alignmentClass}`}>
        <div className="flex items-baseline gap-1 md:gap-2">
          {units.map((unit, i) => (
            <span key={unit.label} className="flex items-baseline">
              <span 
                className="text-5xl md:text-7xl font-bold font-heading tabular-nums"
                style={{ color: i === units.length - 1 ? glowColor || 'hsl(var(--primary))' : undefined }}
              >
                {String(unit.value).padStart(2, "0")}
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

  // Circles style - SVG progress rings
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
                {/* Background circle */}
                <svg className="absolute inset-0 -rotate-90" width={size} height={size}>
                  <circle
                    cx={size / 2}
                    cy={size / 2}
                    r={radius}
                    fill="none"
                    stroke="hsl(var(--muted))"
                    strokeWidth={strokeWidth}
                  />
                  {/* Progress circle */}
                  <circle
                    cx={size / 2}
                    cy={size / 2}
                    r={radius}
                    fill="none"
                    stroke={glowColor || "hsl(var(--primary))"}
                    strokeWidth={strokeWidth}
                    strokeLinecap="round"
                    strokeDasharray={circumference}
                    strokeDashoffset={strokeDashoffset}
                    className="transition-all duration-1000 ease-linear"
                  />
                </svg>
                {/* Number in center */}
                <div className="absolute inset-0 flex items-center justify-center">
                  <span className="text-2xl md:text-3xl font-bold font-heading tabular-nums">
                    {String(unit.value).padStart(2, "0")}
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

  // Underline style - bold numbers with accent underline
  if (style === "underline") {
    return (
      <div className={`flex flex-wrap gap-6 md:gap-10 ${alignmentClass}`}>
        {units.map((unit) => (
          <div key={unit.label} className="flex flex-col items-center">
            <span className="text-4xl md:text-6xl font-bold font-heading tabular-nums">
              {String(unit.value).padStart(2, "0")}
            </span>
            {/* Accent underline */}
            <div 
              className="w-full h-1 rounded-full mt-2"
              style={{ backgroundColor: glowColor || "hsl(var(--primary))" }}
            />
            <span className="mt-2 text-xs md:text-sm font-medium text-muted-foreground tracking-wider">
              {unit.label}
            </span>
          </div>
        ))}
      </div>
    );
  }

  // Cards style (default) - with glow border
  return (
    <div className={`flex flex-wrap gap-3 md:gap-4 ${alignmentClass}`}>
      {units.map((unit, i) => (
        <div key={unit.label} className="flex items-center gap-3 md:gap-4">
          <div className="flex flex-col items-center">
            <div className="relative group">
              {/* Card with gradient border effect using user's glow color */}
              <div 
                className="absolute -inset-0.5 rounded-xl blur-sm opacity-75 group-hover:opacity-100 transition-opacity"
                style={{
                  background: glowColor 
                    ? `linear-gradient(to bottom right, ${glowColor}80, ${glowColor}40)`
                    : 'linear-gradient(to bottom right, hsl(var(--primary) / 0.5), hsl(var(--accent) / 0.5))'
                }}
              />
              <div className="relative bg-card rounded-xl px-4 py-3 md:px-6 md:py-4 min-w-[70px] md:min-w-[90px] shadow-lg">
                <span className="block text-3xl md:text-5xl font-bold font-heading tabular-nums text-center transition-all duration-300">
                  {String(unit.value).padStart(2, "0")}
                </span>
              </div>
            </div>
            <span className="mt-2 text-xs md:text-sm font-medium text-muted-foreground tracking-wider">
              {unit.label}
            </span>
          </div>
          {/* Colon separator */}
          {i < units.length - 1 && (
            <span className="text-2xl md:text-4xl font-bold text-muted-foreground self-start mt-3 md:mt-4">
              :
            </span>
          )}
        </div>
      ))}
    </div>
  );
};
