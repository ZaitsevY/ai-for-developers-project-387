import type { MeetingType } from "@booking/api-client";
import { ArrowRight, Clock3 } from "lucide-react";
import { Link } from "react-router";
import { pluralizeMinutes } from "../lib/datetime";
import { cn } from "../lib/utils";
import { Badge } from "./ui/badge";
import { Button } from "./ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "./ui/card";

const accents = [
  "bg-sky-500 text-white",
  "bg-violet-500 text-white",
  "bg-emerald-500 text-white",
  "bg-amber-500 text-white",
  "bg-rose-500 text-white",
];

interface MeetingTypeCardProps {
  meetingType: MeetingType;
  index: number;
}

export function MeetingTypeCard({ meetingType, index }: MeetingTypeCardProps) {
  return (
    <Card className="group h-full transition duration-200 hover:-translate-y-0.5 hover:shadow-md">
      <CardHeader>
        <div className="mb-1 flex items-center justify-between gap-3">
          <span
            className={cn(
              "flex size-10 items-center justify-center rounded-xl shadow-sm",
              accents[index % accents.length],
            )}
          >
            <Clock3 className="size-5" />
          </span>
          <Badge variant="secondary">{pluralizeMinutes(meetingType.durationMinutes)}</Badge>
        </div>
        <CardTitle>{meetingType.title}</CardTitle>
        <CardDescription className="min-h-12">
          {meetingType.description || "Без описания"}
        </CardDescription>
      </CardHeader>
      <CardContent className="mt-auto">
        <Button asChild className="w-full justify-between">
          <Link to={`/book/${meetingType.id}`}>
            Выбрать время
            <ArrowRight className="transition-transform group-hover:translate-x-0.5" />
          </Link>
        </Button>
      </CardContent>
    </Card>
  );
}
