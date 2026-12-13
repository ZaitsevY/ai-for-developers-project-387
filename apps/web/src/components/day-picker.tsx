import type { DayAvailability } from "@booking/api-client";
import { cn } from "../lib/utils";
import { getDateLabel } from "../lib/datetime";

interface DayPickerProps {
  days: DayAvailability[];
  selectedDate: string | null;
  onSelect: (date: string) => void;
}

export function DayPicker({ days, selectedDate, onSelect }: DayPickerProps) {
  return (
    <div className="flex gap-2 overflow-x-auto pb-2" role="group" aria-label="Выберите день">
      {days.map((day) => {
        const label = getDateLabel(day.date);
        const selected = day.date === selectedDate;
        const hasSlots = day.slots.length > 0;

        return (
          <button
            key={day.date}
            type="button"
            aria-pressed={selected}
            aria-label={`${label.full}, свободных слотов: ${day.slots.length}`}
            onClick={() => onSelect(day.date)}
            className={cn(
              "flex min-w-[4.6rem] shrink-0 flex-col items-center gap-0.5 rounded-xl border px-3 py-2.5 text-center transition-all",
              selected
                ? "border-primary bg-primary text-primary-foreground shadow-sm"
                : "border-border bg-card hover:border-primary/40 hover:bg-accent/60",
              !hasSlots && !selected && "text-muted-foreground",
            )}
          >
            <span
              className={cn(
                "text-[0.7rem] uppercase",
                selected ? "opacity-80" : "text-muted-foreground",
              )}
            >
              {label.weekday}
            </span>
            <span className="text-xl leading-none font-semibold">{label.day}</span>
            <span className="text-[0.7rem]">{label.month}</span>
            <span
              className={cn(
                "mt-1 rounded-full px-1.5 py-0.5 text-[0.65rem] leading-none",
                selected ? "bg-primary-foreground/20" : "bg-muted",
                !hasSlots && !selected && "bg-transparent",
              )}
            >
              {hasSlots ? `${day.slots.length} сл.` : "нет"}
            </span>
          </button>
        );
      })}
    </div>
  );
}
