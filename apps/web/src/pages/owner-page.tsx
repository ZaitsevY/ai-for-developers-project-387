import type { MeetingTypeInput } from "@booking/api-client";
import { CalendarClock, CalendarPlus, Clock3, Inbox, UserRound } from "lucide-react";
import { toast } from "sonner";
import { ErrorState } from "../components/error-state";
import { MeetingTypeForm } from "../components/meeting-type-form";
import { Badge } from "../components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "../components/ui/card";
import { Skeleton } from "../components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "../components/ui/tabs";
import {
  formatDateFull,
  formatMoscowDateTime,
  formatMoscowTimeRange,
  getDateLabel,
  pluralizeMinutes,
  toMoscowDateKey,
} from "../lib/datetime";
import { getErrorMessage } from "../lib/errors";
import {
  useCreateMeetingType,
  useMeetingTypes,
  useOwner,
  useUpcomingBookings,
} from "../lib/queries";

export function OwnerPage() {
  const ownerQuery = useOwner();
  const upcomingQuery = useUpcomingBookings();
  const meetingTypesQuery = useMeetingTypes();
  const createMeetingType = useCreateMeetingType();

  async function handleCreateMeetingType(values: MeetingTypeInput) {
    await createMeetingType.mutateAsync(values);
    toast.success("Тип звонка создан");
  }

  return (
    <div className="space-y-8">
      <header className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div className="space-y-2">
          <Badge variant="secondary" className="w-fit gap-1.5">
            <UserRound className="size-3" />
            Кабинет организатора
          </Badge>
          <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">
            {ownerQuery.data ? `Здравствуйте, ${ownerQuery.data.name}` : "Управление календарём"}
          </h1>
          <p className="text-muted-foreground max-w-2xl text-sm">
            Создавайте типы звонков и следите за предстоящими записями. Время отображается по
            Москве.
          </p>
        </div>
      </header>

      <Tabs defaultValue="upcoming">
        <TabsList>
          <TabsTrigger value="upcoming">
            <CalendarClock className="size-4" />
            Предстоящие
          </TabsTrigger>
          <TabsTrigger value="meeting-types">
            <CalendarPlus className="size-4" />
            Типы звонков
          </TabsTrigger>
        </TabsList>

        <TabsContent value="upcoming">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Предстоящие записи</CardTitle>
            </CardHeader>
            <CardContent>
              {upcomingQuery.isPending ? (
                <div className="space-y-3">
                  {Array.from({ length: 3 }, (_, index) => (
                    <Skeleton key={index} className="h-20 w-full rounded-lg" />
                  ))}
                </div>
              ) : upcomingQuery.isError ? (
                <ErrorState
                  message={getErrorMessage(upcomingQuery.error)}
                  onRetry={() => void upcomingQuery.refetch()}
                />
              ) : upcomingQuery.data.length === 0 ? (
                <div className="border-border flex flex-col items-center gap-2 rounded-lg border border-dashed px-6 py-10 text-center">
                  <Inbox className="text-muted-foreground size-7" />
                  <p className="text-sm font-medium">Пока никто не записался</p>
                  <p className="text-muted-foreground text-xs">
                    Новые записи появятся здесь автоматически.
                  </p>
                </div>
              ) : (
                <ul className="space-y-3">
                  {upcomingQuery.data.map((booking) => (
                    <li
                      key={booking.id}
                      className="border-border/70 bg-card flex flex-col gap-3 rounded-lg border px-4 py-3 sm:flex-row sm:items-center sm:justify-between"
                    >
                      <div className="min-w-0 space-y-1">
                        <p className="truncate font-medium">{booking.meetingTypeTitle}</p>
                        {booking.topic ? (
                          <p className="text-muted-foreground truncate text-sm">
                            Тема: {booking.topic}
                          </p>
                        ) : null}
                        <p className="text-muted-foreground text-sm">
                          {formatDateFull(toMoscowDateKey(booking.start))},{" "}
                          {formatMoscowTimeRange(booking.start, booking.end)} МСК
                        </p>
                      </div>
                      <Badge variant="outline" className="w-fit">
                        {pluralizeMinutes(booking.durationMinutes)}
                      </Badge>
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="meeting-types">
          <div className="grid gap-6 lg:grid-cols-[1fr_0.9fr] lg:items-start">
            <Card>
              <CardHeader>
                <CardTitle className="text-base">Создать тип звонка</CardTitle>
              </CardHeader>
              <CardContent>
                <MeetingTypeForm
                  onSubmit={handleCreateMeetingType}
                  isPending={createMeetingType.isPending}
                  error={
                    createMeetingType.isError ? getErrorMessage(createMeetingType.error) : null
                  }
                />
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle className="text-base">Существующие типы</CardTitle>
              </CardHeader>
              <CardContent>
                {meetingTypesQuery.isPending ? (
                  <div className="space-y-3">
                    {Array.from({ length: 3 }, (_, index) => (
                      <Skeleton key={index} className="h-16 w-full rounded-lg" />
                    ))}
                  </div>
                ) : meetingTypesQuery.isError ? (
                  <ErrorState
                    message={getErrorMessage(meetingTypesQuery.error)}
                    onRetry={() => void meetingTypesQuery.refetch()}
                  />
                ) : meetingTypesQuery.data.length === 0 ? (
                  <p className="text-muted-foreground text-sm">
                    Типов звонков пока нет. Создайте первый в форме слева.
                  </p>
                ) : (
                  <ul className="space-y-3">
                    {meetingTypesQuery.data.map((meetingType) => {
                      const createdLabel = getDateLabel(toMoscowDateKey(meetingType.createdAt));
                      return (
                        <li
                          key={meetingType.id}
                          className="border-border/70 bg-card rounded-lg border px-4 py-3"
                        >
                          <div className="flex items-start justify-between gap-3">
                            <div className="min-w-0 space-y-1">
                              <p className="truncate font-medium">{meetingType.title}</p>
                              <p className="text-muted-foreground line-clamp-2 text-sm">
                                {meetingType.description || "Без описания"}
                              </p>
                            </div>
                            <Badge variant="secondary" className="shrink-0">
                              <Clock3 className="size-3" />
                              {pluralizeMinutes(meetingType.durationMinutes)}
                            </Badge>
                          </div>
                          <p className="text-muted-foreground mt-2 text-xs">
                            Создан {createdLabel.full} ·{" "}
                            {formatMoscowDateTime(meetingType.createdAt)}
                          </p>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </CardContent>
            </Card>
          </div>
        </TabsContent>
      </Tabs>

      {ownerQuery.isError ? (
        <ErrorState
          message={getErrorMessage(ownerQuery.error)}
          onRetry={() => void ownerQuery.refetch()}
        />
      ) : null}
    </div>
  );
}
