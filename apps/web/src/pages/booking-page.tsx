import { createBookingInputTopicMax, type Slot } from "@booking/api-client";
import { ArrowLeft, CalendarCheck2, Clock3, Loader2 } from "lucide-react";
import { useId, useState } from "react";
import { Link, useNavigate, useParams } from "react-router";
import { toast } from "sonner";
import { DayPicker } from "../components/day-picker";
import { ErrorState } from "../components/error-state";
import { SlotGrid } from "../components/slot-grid";
import { Badge } from "../components/ui/badge";
import { Button } from "../components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "../components/ui/card";
import { Input } from "../components/ui/input";
import { Label } from "../components/ui/label";
import { Skeleton } from "../components/ui/skeleton";
import { formatDateFull, formatMoscowTimeRange, pluralizeMinutes } from "../lib/datetime";
import { getErrorMessage, isSlotTaken } from "../lib/errors";
import { useAvailability, useCreateBooking, useMeetingType } from "../lib/queries";

export function BookingPage() {
  const { meetingTypeId } = useParams<{ meetingTypeId: string }>();
  const navigate = useNavigate();
  const topicInputId = useId();
  const topicHintId = useId();
  const topicErrorId = useId();

  const meetingTypeQuery = useMeetingType(meetingTypeId);
  const availabilityQuery = useAvailability(meetingTypeId);
  const createBooking = useCreateBooking();

  const [selectedDate, setSelectedDate] = useState<string | null>(null);
  const [selectedSlot, setSelectedSlot] = useState<Slot | null>(null);
  const [topic, setTopic] = useState("");

  const days = availabilityQuery.data?.days ?? [];
  const fallbackDay = days.find((day) => day.slots.length > 0) ?? days[0];
  const activeDay = days.find((day) => day.date === selectedDate) ?? fallbackDay;
  const activeDate = activeDay?.date ?? null;

  const trimmedTopic = topic.trim();
  const isTopicTooLong = [...trimmedTopic].length > createBookingInputTopicMax;

  function handleConfirm() {
    if (!meetingTypeId || !selectedSlot || isTopicTooLong) {
      return;
    }

    createBooking.mutate(
      {
        meetingTypeId,
        start: selectedSlot.start,
        ...(trimmedTopic ? { topic: trimmedTopic } : {}),
      },
      {
        onSuccess: (booking) => {
          toast.success("Вы записаны на звонок");
          void navigate(`/booking/${booking.id}`, { replace: true });
        },
        onError: (error) => {
          if (isSlotTaken(error)) {
            toast.error("Этот слот только что заняли. Пожалуйста, выберите другое время.");
            setSelectedSlot(null);
            void availabilityQuery.refetch();
            return;
          }
          toast.error(getErrorMessage(error));
        },
      },
    );
  }

  if (meetingTypeQuery.isError) {
    return (
      <ErrorState
        title="Тип звонка не найден"
        message={getErrorMessage(meetingTypeQuery.error)}
        onRetry={() => void meetingTypeQuery.refetch()}
      />
    );
  }

  return (
    <div className="space-y-6">
      <Button asChild variant="ghost" size="sm" className="-ml-2 w-fit">
        <Link to="/">
          <ArrowLeft />
          Все типы звонков
        </Link>
      </Button>

      <div className="grid gap-6 lg:grid-cols-[1.5fr_0.5fr] lg:items-start">
        <div className="space-y-6">
          <header className="space-y-2">
            {meetingTypeQuery.isPending ? (
              <>
                <Skeleton className="h-7 w-56" />
                <Skeleton className="h-4 w-80" />
              </>
            ) : (
              <>
                <div className="flex flex-wrap items-center gap-2">
                  <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">
                    {meetingTypeQuery.data?.title}
                  </h1>
                  {meetingTypeQuery.data ? (
                    <Badge variant="secondary">
                      {pluralizeMinutes(meetingTypeQuery.data.durationMinutes)}
                    </Badge>
                  ) : null}
                </div>
                {meetingTypeQuery.data?.description ? (
                  <p className="text-muted-foreground max-w-2xl text-sm leading-relaxed">
                    {meetingTypeQuery.data.description}
                  </p>
                ) : null}
              </>
            )}
          </header>

          <Card>
            <CardHeader>
              <CardTitle className="text-base">Выберите день</CardTitle>
            </CardHeader>
            <CardContent>
              {availabilityQuery.isPending ? (
                <div className="flex gap-2 overflow-hidden">
                  {Array.from({ length: 7 }, (_, index) => (
                    <Skeleton key={index} className="h-24 min-w-[4.6rem] rounded-xl" />
                  ))}
                </div>
              ) : availabilityQuery.isError ? (
                <ErrorState
                  message={getErrorMessage(availabilityQuery.error)}
                  onRetry={() => void availabilityQuery.refetch()}
                />
              ) : availabilityQuery.data.days.length === 0 ? (
                <p className="text-muted-foreground text-sm">
                  Календарь пока пуст. Попробуйте обновить страницу позже.
                </p>
              ) : (
                <DayPicker
                  days={availabilityQuery.data.days}
                  selectedDate={activeDate}
                  onSelect={(date) => {
                    setSelectedDate(date);
                    setSelectedSlot(null);
                  }}
                />
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-base">
                {activeDay
                  ? `Свободное время · ${formatDateFull(activeDay.date)}`
                  : "Свободное время"}
              </CardTitle>
            </CardHeader>
            <CardContent>
              {availabilityQuery.isPending ? (
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                  {Array.from({ length: 8 }, (_, index) => (
                    <Skeleton key={index} className="h-14 rounded-lg" />
                  ))}
                </div>
              ) : activeDay ? (
                <SlotGrid
                  slots={activeDay.slots}
                  selectedStart={selectedSlot?.start ?? null}
                  onSelect={setSelectedSlot}
                />
              ) : (
                <p className="text-muted-foreground text-sm">Выберите день в календаре.</p>
              )}
            </CardContent>
          </Card>
        </div>

        <Card className="lg:sticky lg:top-24">
          <CardHeader>
            <CardTitle className="text-base">Ваша запись</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <dl className="space-y-3 text-sm">
              <div className="flex items-start gap-2.5">
                <CalendarCheck2 className="text-muted-foreground mt-0.5 size-4 shrink-0" />
                <div>
                  <dt className="text-muted-foreground">Дата</dt>
                  <dd className="font-medium">
                    {selectedDate ? formatDateFull(selectedDate) : "Не выбрана"}
                  </dd>
                </div>
              </div>
              <div className="flex items-start gap-2.5">
                <Clock3 className="text-muted-foreground mt-0.5 size-4 shrink-0" />
                <div>
                  <dt className="text-muted-foreground">Время (МСК)</dt>
                  <dd className="font-medium">
                    {selectedSlot
                      ? formatMoscowTimeRange(selectedSlot.start, selectedSlot.end)
                      : "Не выбрано"}
                  </dd>
                </div>
              </div>
            </dl>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <Label htmlFor={topicInputId}>Тема звонка</Label>
                <span id={topicHintId} className="text-muted-foreground text-xs">
                  Необязательно
                </span>
              </div>
              <Input
                id={topicInputId}
                value={topic}
                onChange={(event) => setTopic(event.target.value)}
                placeholder="Например, обсудить проект"
                aria-invalid={isTopicTooLong || undefined}
                aria-describedby={isTopicTooLong ? `${topicHintId} ${topicErrorId}` : topicHintId}
              />
              {isTopicTooLong ? (
                <p id={topicErrorId} className="text-destructive text-xs">
                  Не больше {createBookingInputTopicMax} символов
                </p>
              ) : null}
            </div>

            <Button
              className="w-full"
              size="lg"
              disabled={!selectedSlot || createBooking.isPending || isTopicTooLong}
              onClick={handleConfirm}
            >
              {createBooking.isPending ? <Loader2 className="animate-spin" /> : null}
              {createBooking.isPending ? "Бронируем…" : "Подтвердить запись"}
            </Button>
            <p className="text-muted-foreground text-xs leading-relaxed">
              Нажимая кнопку, вы бронируете выбранное время. Отмена не предусмотрена — при ошибке
              выберите другой слот.
            </p>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
