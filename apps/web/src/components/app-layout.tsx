import { CalendarClock, LayoutDashboard } from "lucide-react";
import { Link, NavLink, Outlet } from "react-router";
import { cn } from "../lib/utils";

export function AppLayout() {
  return (
    <div className="flex min-h-dvh flex-col">
      <header className="border-border/70 bg-background/80 sticky top-0 z-40 border-b backdrop-blur-md">
        <div className="mx-auto flex h-16 w-full max-w-6xl items-center justify-between gap-4 px-4 sm:px-6">
          <Link to="/" className="group flex items-center gap-2.5">
            <span className="bg-primary text-primary-foreground flex size-9 items-center justify-center rounded-xl shadow-sm transition-transform group-hover:-rotate-6">
              <CalendarClock className="size-5" />
            </span>
            <span className="leading-tight">
              <span className="block text-sm font-semibold">Календарь звонков</span>
              <span className="text-muted-foreground hidden text-xs sm:block">
                Запись без регистрации
              </span>
            </span>
          </Link>

          <nav className="flex items-center gap-1 text-sm">
            <NavLink
              to="/"
              end
              className={({ isActive }) =>
                cn(
                  "text-muted-foreground hover:bg-accent hover:text-foreground rounded-md px-3 py-2 font-medium transition-colors",
                  isActive && "bg-accent text-foreground",
                )
              }
            >
              Записаться
            </NavLink>
            <NavLink
              to="/owner"
              className={({ isActive }) =>
                cn(
                  "text-muted-foreground hover:bg-accent hover:text-foreground inline-flex items-center gap-1.5 rounded-md px-3 py-2 font-medium transition-colors",
                  isActive && "bg-accent text-foreground",
                )
              }
            >
              <LayoutDashboard className="size-4" />
              <span className="hidden sm:inline">Кабинет организатора</span>
              <span className="sm:hidden">Кабинет</span>
            </NavLink>
          </nav>
        </div>
      </header>

      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-8 sm:px-6 sm:py-10">
        <Outlet />
      </main>

      <footer className="border-border/70 border-t py-6">
        <div className="text-muted-foreground mx-auto flex w-full max-w-6xl flex-col gap-1 px-4 text-xs sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <span>Учебный проект: запись на звонок на TypeScript</span>
          <span>Время указано по Москве (Europe/Moscow)</span>
        </div>
      </footer>
    </div>
  );
}
