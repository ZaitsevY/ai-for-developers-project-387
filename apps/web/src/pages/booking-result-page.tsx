import { ArrowRight, CalendarCheck2, CalendarDays, Clock3, User } from "lucide-react";
import { Link, useParams } from "react-router";
import { ErrorState } from "../components/error-state";
import { Badge } from "../components/ui/badge";
import { Button } from "../components/ui/button";
import { Card, CardContent, CardHeader } from "../components/ui/card";
import { Skeleton } from "../components/ui/skeleton";
import {
  formatDateFull,
  formatMoscowDateTime,
  formatMoscowTimeRange,
  getDateLabel,
  pluralizeMinutes,
  toMoscowDateKey,
} from "../lib/datetime";
import { getErrorMessage } from "../lib/errors";
import { useBooking } from "../lib/queries";

export function BookingResultPage() {
  const { bookingId } = useParams<{ bookingId: string }>();
  const bookingQuery = useBooking(bookingId);

  if (bookingQuery.isPending) {
    return (
      <div className="mx-auto max-w-xl">
        <Card>
          <CardHeader>
            <Skeleton className="h-10 w-10 rounded-full" />
            <Skeleton className="mt-2 h-6 w-2/3" />
            <Skeleton className="h-4 w-full" />
          </CardHeader>
          <CardContent className="space-y-3">
            <Skeleton className="h-16 w-full rounded-lg" />
            <Skeleton className="h-9 w-full" />
          </CardContent>
        </Card>
      </div>
    );
  }

  if (bookingQuery.isError) {
    return (
      <div className="mx-auto max-w-xl space-y-4">
        <ErrorState
          title="Запись не найдена"
          message={getErrorMessage(bookingQuery.error)}
          onRetry={() => void bookingQuery.refetch()}
        />
        <Button asChild variant="outline" className="w-full">
          <Link to="/">
            <ArrowRight className="rotate-180" />К списку звонков
          </Link>
        </Button>
      </div>
    );
  }

  const booking = bookingQuery.data;
  const date = toMoscowDateKey(booking.start);
  const label = getDateLabel(date);

  return (
    <div className="mx-auto max-w-xl space-y-5">
      <Card className="overflow-hidden">
        <div className="border-border/70 to-card flex flex-col items-center gap-3 border-b bg-gradient-to-b from-emerald-50 px-6 py-8 text-center">
          <span className="flex size-12 items-center justify-center rounded-full bg-emerald-100 text-emerald-700">
            <CalendarCheck2 className="size-6" />
          </span>
          <div className="space-y-1">
            <h1 className="text-xl font-semibold tracking-tight">Вы записаны!</h1>
            <p className="text-muted-foreground text-sm">
              Запись «{booking.meetingTypeTitle}» создана.
            </p>
          </div>
          <Badge variant="success">{pluralizeMinutes(booking.durationMinutes)}</Badge>
        </div>

        <CardContent className="space-y-4 py-6">
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="border-border/70 bg-card rounded-lg border px-4 py-3">
              <div className="text-muted-foreground flex items-center gap-1.5 text-xs">
                <CalendarDays className="size-3.5" />
                Дата
              </div>
              <p className="mt-1 text-sm font-medium">
                {label.weekday}, {formatDateFull(date)}
              </p>
            </div>
            <div className="border-border/70 bg-card rounded-lg border px-4 py-3">
              <div className="text-muted-foreground flex items-center gap-1.5 text-xs">
                <Clock3 className="size-3.5" />
                Время (МСК)
              </div>
              <p className="mt-1 text-sm font-medium">
                {formatMoscowTimeRange(booking.start, booking.end)}
              </p>
            </div>
          </div>

          <dl className="space-y-2 text-sm">
            {booking.topic ? (
              <div className="flex items-start justify-between gap-4">
                <dt className="text-muted-foreground shrink-0">Тема звонка</dt>
                <dd className="text-right break-words">{booking.topic}</dd>
              </div>
            ) : null}
            <div className="flex items-center justify-between gap-4">
              <dt className="text-muted-foreground">Номер записи</dt>
              <dd className="font-mono text-xs">{booking.id}</dd>
            </div>
            <div className="flex items-center justify-between gap-4">
              <dt className="text-muted-foreground">Создана</dt>
              <dd>{formatMoscowDateTime(booking.createdAt)}</dd>
            </div>
          </dl>

          <div className="flex flex-col gap-2 sm:flex-row">
            <Button asChild className="flex-1">
              <Link to="/">
                <User />
                Записаться ещё
              </Link>
            </Button>
            <Button asChild variant="outline" className="flex-1">
              <Link to="/owner">
                Кабинет организатора
                <ArrowRight />
              </Link>
            </Button>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
