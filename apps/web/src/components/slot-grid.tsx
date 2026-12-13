import type { Slot } from "@booking/api-client";
import { CalendarX2 } from "lucide-react";
import { formatMoscowTime } from "../lib/datetime";
import { cn } from "../lib/utils";

interface SlotGridProps {
  slots: Slot[];
  selectedStart: string | null;
  onSelect: (slot: Slot) => void;
}

export function SlotGrid({ slots, selectedStart, onSelect }: SlotGridProps) {
  if (slots.length === 0) {
    return (
      <div className="border-border bg-card/60 flex flex-col items-center justify-center gap-2 rounded-xl border border-dashed px-6 py-10 text-center">
        <CalendarX2 className="text-muted-foreground size-7" />
        <p className="text-sm font-medium">На этот день свободных слотов нет</p>
        <p className="text-muted-foreground text-xs">Выберите другой день в ленте выше.</p>
      </div>
    );
  }

  return (
    <div
      className="grid grid-cols-2 gap-2 sm:grid-cols-4"
      role="group"
      aria-label="Свободные слоты"
    >
      {slots.map((slot) => {
        const selected = slot.start === selectedStart;

        return (
          <button
            key={slot.start}
            type="button"
            aria-pressed={selected}
            onClick={() => onSelect(slot)}
            className={cn(
              "flex flex-col items-center rounded-lg border px-3 py-2.5 transition-all",
              selected
                ? "border-primary bg-primary text-primary-foreground shadow-sm"
                : "border-border bg-card hover:border-primary/40 hover:bg-accent/60",
            )}
          >
            <span className="text-base leading-tight font-semibold">
              {formatMoscowTime(slot.start)}
            </span>
            <span
              className={cn("text-[0.7rem]", selected ? "opacity-75" : "text-muted-foreground")}
            >
              до {formatMoscowTime(slot.end)}
            </span>
          </button>
        );
      })}
    </div>
  );
}
