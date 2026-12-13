import type { MeetingTypeInput } from "@booking/api-client";
import { zodResolver } from "@hookform/resolvers/zod";
import { Loader2, Plus } from "lucide-react";
import { Controller, useForm } from "react-hook-form";
import { z } from "zod";
import { cn } from "../lib/utils";
import { Alert, AlertDescription } from "./ui/alert";
import { Button } from "./ui/button";
import { Input } from "./ui/input";
import { Label } from "./ui/label";
import { Textarea } from "./ui/textarea";

const durations = [15, 30, 60] as const;

const formSchema = z.object({
  title: z.string().trim().min(1, "Введите название").max(100, "Не больше 100 символов"),
  description: z.string().trim().max(500, "Не больше 500 символов"),
  durationMinutes: z.union([z.literal(15), z.literal(30), z.literal(60)]),
});

type FormValues = z.infer<typeof formSchema>;

interface MeetingTypeFormProps {
  onSubmit: (values: MeetingTypeInput) => Promise<unknown>;
  isPending?: boolean;
  error?: string | null;
}

export function MeetingTypeForm({ onSubmit, isPending = false, error }: MeetingTypeFormProps) {
  const form = useForm<FormValues>({
    resolver: zodResolver(formSchema),
    defaultValues: {
      title: "",
      description: "",
      durationMinutes: 30,
    },
  });

  const submit = form.handleSubmit(async (values) => {
    try {
      await onSubmit(values);
      form.reset();
    } catch {
      // Ошибку показывает родительский компонент через prop error.
    }
  });

  return (
    <form onSubmit={submit} className="space-y-5" noValidate>
      <div className="space-y-2">
        <Label htmlFor="meeting-title">Название</Label>
        <Input
          id="meeting-title"
          placeholder="Например, «Знакомство»"
          aria-invalid={Boolean(form.formState.errors.title)}
          {...form.register("title")}
        />
        {form.formState.errors.title ? (
          <p className="text-destructive text-xs">{form.formState.errors.title.message}</p>
        ) : null}
      </div>

      <div className="space-y-2">
        <Label htmlFor="meeting-description">Описание</Label>
        <Textarea
          id="meeting-description"
          placeholder="Коротко расскажите, для чего этот звонок"
          aria-invalid={Boolean(form.formState.errors.description)}
          {...form.register("description")}
        />
        {form.formState.errors.description ? (
          <p className="text-destructive text-xs">{form.formState.errors.description.message}</p>
        ) : null}
      </div>

      <div className="space-y-2">
        <Label>Длительность</Label>
        <Controller
          control={form.control}
          name="durationMinutes"
          render={({ field }) => (
            <div className="grid grid-cols-3 gap-2">
              {durations.map((duration) => (
                <button
                  key={duration}
                  type="button"
                  aria-pressed={field.value === duration}
                  onClick={() => field.onChange(duration)}
                  className={cn(
                    "rounded-lg border px-3 py-2 text-sm font-medium transition-colors",
                    field.value === duration
                      ? "border-primary bg-primary text-primary-foreground shadow-sm"
                      : "border-border bg-card hover:border-primary/40 hover:bg-accent/60",
                  )}
                >
                  {duration} минут
                </button>
              ))}
            </div>
          )}
        />
        <p className="text-muted-foreground text-xs">
          Слоты начинаются с 09:00 и заканчиваются не позже 18:00 по Москве.
        </p>
      </div>

      {error ? (
        <Alert variant="destructive">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      ) : null}

      <Button type="submit" className="w-full" disabled={isPending}>
        {isPending ? <Loader2 className="animate-spin" /> : <Plus />}
        {isPending ? "Создаём…" : "Создать тип звонка"}
      </Button>
    </form>
  );
}
