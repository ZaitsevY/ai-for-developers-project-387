import { CalendarDays, Clock3, ShieldCheck } from "lucide-react";
import { ErrorState } from "../components/error-state";
import { MeetingTypeCard } from "../components/meeting-type-card";
import { Badge } from "../components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "../components/ui/card";
import { Skeleton } from "../components/ui/skeleton";
import { getErrorMessage } from "../lib/errors";
import { useMeetingTypes, useOwner } from "../lib/queries";

const features = [
  {
    icon: CalendarDays,
    title: "14 дней вперёд",
    description: "Календарь открыт на две недели начиная с завтрашнего дня.",
  },
  {
    icon: Clock3,
    title: "09:00–18:00 МСК",
    description: "Свободные слоты формируются по длительности типа звонка.",
  },
  {
    icon: ShieldCheck,
    title: "Без регистрации",
    description: "Достаточно выбрать тип звонка и удобное время.",
  },
];

export function HomePage() {
  const ownerQuery = useOwner();
  const meetingTypesQuery = useMeetingTypes();

  return (
    <div className="space-y-12">
      <section className="grid gap-8 lg:grid-cols-[1.3fr_0.7fr] lg:items-center">
        <div className="space-y-5">
          <Badge variant="secondary" className="w-fit gap-1.5">
            <span className="size-1.5 rounded-full bg-emerald-500" />
            Запись открыта
          </Badge>
          <h1 className="max-w-2xl text-3xl leading-tight font-semibold tracking-tight text-balance sm:text-4xl">
            Выберите тип звонка и удобное время
          </h1>
          <p className="text-muted-foreground max-w-xl text-base leading-relaxed">
            Запись без регистрации: выберите тип звонка, посмотрите свободные слоты на ближайшие две
            недели и забронируйте время. Время указано по Москве.
          </p>
          {ownerQuery.data ? (
            <p className="text-muted-foreground text-sm">
              Организатор:{" "}
              <span className="text-foreground font-medium">{ownerQuery.data.name}</span> ·{" "}
              {ownerQuery.data.timeZone}
            </p>
          ) : null}
        </div>

        <Card className="from-primary/10 via-card to-card bg-gradient-to-br">
          <CardHeader>
            <CardTitle className="text-base">Как это работает</CardTitle>
          </CardHeader>
          <CardContent>
            <ol className="space-y-3 text-sm">
              {[
                "Выберите тип звонка и длительность.",
                "Отметьте свободный слот в календаре.",
                "Подтвердите запись — и всё готово.",
              ].map((step, index) => (
                <li key={step} className="flex items-start gap-3">
                  <span className="bg-primary/10 text-primary flex size-6 shrink-0 items-center justify-center rounded-full text-xs font-semibold">
                    {index + 1}
                  </span>
                  <span className="text-muted-foreground leading-relaxed">{step}</span>
                </li>
              ))}
            </ol>
          </CardContent>
        </Card>
      </section>

      <section className="space-y-4" aria-labelledby="meeting-types-heading">
        <div className="space-y-1">
          <h2 id="meeting-types-heading" className="text-xl font-semibold tracking-tight">
            Типы звонков
          </h2>
          <p className="text-muted-foreground text-sm">
            Выберите подходящий тип звонка, чтобы перейти к календарю.
          </p>
        </div>

        {meetingTypesQuery.isPending ? (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {Array.from({ length: 4 }, (_, index) => (
              <Card key={index}>
                <CardHeader>
                  <Skeleton className="size-10 rounded-xl" />
                  <Skeleton className="mt-3 h-5 w-2/3" />
                  <Skeleton className="h-4 w-full" />
                  <Skeleton className="h-4 w-4/5" />
                </CardHeader>
                <CardContent>
                  <Skeleton className="h-9 w-full" />
                </CardContent>
              </Card>
            ))}
          </div>
        ) : meetingTypesQuery.isError ? (
          <ErrorState
            message={getErrorMessage(meetingTypesQuery.error)}
            onRetry={() => void meetingTypesQuery.refetch()}
          />
        ) : meetingTypesQuery.data.length === 0 ? (
          <Card>
            <CardContent className="text-muted-foreground py-8 text-center text-sm">
              Пока нет доступных типов звонков. Загляните позже или создайте тип в кабинете
              организатора.
            </CardContent>
          </Card>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {meetingTypesQuery.data.map((meetingType, index) => (
              <MeetingTypeCard key={meetingType.id} meetingType={meetingType} index={index} />
            ))}
          </div>
        )}
      </section>

      <section className="grid gap-4 sm:grid-cols-3" aria-label="Правила записи">
        {features.map((feature) => (
          <Card key={feature.title}>
            <CardHeader>
              <span className="bg-accent text-accent-foreground flex size-9 items-center justify-center rounded-lg">
                <feature.icon className="size-4" />
              </span>
              <CardTitle className="text-base">{feature.title}</CardTitle>
            </CardHeader>
            <CardContent>
              <p className="text-muted-foreground text-sm leading-relaxed">{feature.description}</p>
            </CardContent>
          </Card>
        ))}
      </section>
    </div>
  );
}
