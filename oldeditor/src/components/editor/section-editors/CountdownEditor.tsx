/**
 * @file CountdownEditor.tsx
 * @description Editor UI for configuring countdown timer sections
 */

import { format } from "date-fns";
import { CalendarIcon } from "lucide-react";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { cn } from "@/lib/public/utils";

interface CountdownEditorProps {
  targetDate?: string;
  targetTime?: string;
  expiredText?: string;
  style?: "cards" | "simple" | "flip" | "minimal" | "circles" | "underline";
  alignment?: "left" | "center" | "right";
  onChange: (field: string, value: string) => void;
}

export const CountdownEditor = ({
  targetDate,
  targetTime = "00:00",
  expiredText = "Event Started!",
  style = "cards",
  alignment = "center",
  onChange,
}: CountdownEditorProps) => {
  const selectedDate = targetDate ? new Date(targetDate) : undefined;

  const handleDateSelect = (date: Date | undefined) => {
    if (date) {
      // Format as YYYY-MM-DD
      const formatted = format(date, "yyyy-MM-dd");
      onChange("countdownTargetDate", formatted);
    }
  };

  return (
    <div className="space-y-4">
      {/* Target Date */}
      <div className="space-y-2">
        <Label>Target Date</Label>
        <Popover>
          <PopoverTrigger asChild>
            <Button
              variant="outline"
              className={cn(
                "w-full justify-start text-left font-normal",
                !selectedDate && "text-muted-foreground"
              )}
            >
              <CalendarIcon className="mr-2 h-4 w-4" />
              {selectedDate ? format(selectedDate, "PPP") : "Pick a date"}
            </Button>
          </PopoverTrigger>
          <PopoverContent className="w-auto p-0" align="start">
            <Calendar
              mode="single"
              selected={selectedDate}
              onSelect={handleDateSelect}
              initialFocus
              className="pointer-events-auto"
            />
          </PopoverContent>
        </Popover>
      </div>

      {/* Target Time */}
      <div className="space-y-2">
        <Label htmlFor="countdown-time">Target Time</Label>
        <Input
          id="countdown-time"
          type="time"
          value={targetTime}
          onChange={(e) => onChange("countdownTargetTime", e.target.value)}
        />
        <p className="text-xs text-muted-foreground">
          Optional: defaults to midnight (00:00)
        </p>
      </div>

      {/* Expired Message */}
      <div className="space-y-2">
        <Label htmlFor="expired-text">Expired Message</Label>
        <Textarea
          id="expired-text"
          value={expiredText}
          onChange={(e) => onChange("countdownExpiredText", e.target.value)}
          placeholder="Event Started!"
          rows={2}
        />
        <p className="text-xs text-muted-foreground">
          Message shown when countdown reaches zero
        </p>
      </div>

      {/* Display Style - 2 column grid */}
      <div className="space-y-2">
        <Label>Display Style</Label>
        <RadioGroup
          value={style}
          onValueChange={(value) => onChange("countdownStyle", value)}
          className="grid grid-cols-2 gap-2"
        >
          <div className="flex items-center space-x-2">
            <RadioGroupItem value="cards" id="style-cards" />
            <Label htmlFor="style-cards" className="font-normal cursor-pointer">
              Cards
            </Label>
          </div>
          <div className="flex items-center space-x-2">
            <RadioGroupItem value="simple" id="style-simple" />
            <Label htmlFor="style-simple" className="font-normal cursor-pointer">
              Simple
            </Label>
          </div>
          <div className="flex items-center space-x-2">
            <RadioGroupItem value="flip" id="style-flip" />
            <Label htmlFor="style-flip" className="font-normal cursor-pointer">
              Flip
            </Label>
          </div>
          <div className="flex items-center space-x-2">
            <RadioGroupItem value="minimal" id="style-minimal" />
            <Label htmlFor="style-minimal" className="font-normal cursor-pointer">
              Minimal
            </Label>
          </div>
          <div className="flex items-center space-x-2">
            <RadioGroupItem value="circles" id="style-circles" />
            <Label htmlFor="style-circles" className="font-normal cursor-pointer">
              Circles
            </Label>
          </div>
          <div className="flex items-center space-x-2">
            <RadioGroupItem value="underline" id="style-underline" />
            <Label htmlFor="style-underline" className="font-normal cursor-pointer">
              Underline
            </Label>
          </div>
        </RadioGroup>
      </div>

      {/* Alignment */}
      <div className="space-y-2">
        <Label>Alignment</Label>
        <RadioGroup
          value={alignment}
          onValueChange={(value) => onChange("countdownAlignment", value)}
          className="flex gap-4"
        >
          <div className="flex items-center space-x-2">
            <RadioGroupItem value="left" id="align-left" />
            <Label htmlFor="align-left" className="font-normal cursor-pointer">
              Left
            </Label>
          </div>
          <div className="flex items-center space-x-2">
            <RadioGroupItem value="center" id="align-center" />
            <Label htmlFor="align-center" className="font-normal cursor-pointer">
              Center
            </Label>
          </div>
          <div className="flex items-center space-x-2">
            <RadioGroupItem value="right" id="align-right" />
            <Label htmlFor="align-right" className="font-normal cursor-pointer">
              Right
            </Label>
          </div>
        </RadioGroup>
      </div>
    </div>
  );
};
