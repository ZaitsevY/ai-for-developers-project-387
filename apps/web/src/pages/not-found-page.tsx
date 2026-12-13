import { Compass } from "lucide-react";
import { Link } from "react-router";
import { Button } from "../components/ui/button";
import { Card, CardContent } from "../components/ui/card";

export function NotFoundPage() {
  return (
    <div className="mx-auto max-w-lg">
      <Card>
        <CardContent className="flex flex-col items-center gap-4 py-12 text-center">
          <span className="bg-accent text-accent-foreground flex size-12 items-center justify-center rounded-full">
            <Compass className="size-6" />
          </span>
          <div className="space-y-1">
            <h1 className="text-xl font-semibold tracking-tight">Страница не найдена</h1>
            <p className="text-muted-foreground text-sm">
              Возможно, ссылка устарела или содержит опечатку.
            </p>
          </div>
          <Button asChild>
            <Link to="/">На главную</Link>
          </Button>
        </CardContent>
      </Card>
    </div>
  );
}
