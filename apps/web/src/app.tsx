import { Loader2 } from "lucide-react";
import { lazy, Suspense } from "react";
import { Route, Routes } from "react-router";
import { AppLayout } from "./components/app-layout";

const HomePage = lazy(() =>
  import("./pages/home-page").then((module) => ({ default: module.HomePage })),
);
const BookingPage = lazy(() =>
  import("./pages/booking-page").then((module) => ({ default: module.BookingPage })),
);
const BookingResultPage = lazy(() =>
  import("./pages/booking-result-page").then((module) => ({
    default: module.BookingResultPage,
  })),
);
const OwnerPage = lazy(() =>
  import("./pages/owner-page").then((module) => ({ default: module.OwnerPage })),
);
const NotFoundPage = lazy(() =>
  import("./pages/not-found-page").then((module) => ({ default: module.NotFoundPage })),
);

function PageFallback() {
  return (
    <div className="flex min-h-[40vh] items-center justify-center">
      <Loader2 className="text-muted-foreground size-6 animate-spin" />
      <span className="sr-only">Загрузка страницы</span>
    </div>
  );
}

export function AppRoutes() {
  return (
    <Suspense fallback={<PageFallback />}>
      <Routes>
        <Route element={<AppLayout />}>
          <Route index element={<HomePage />} />
          <Route path="book/:meetingTypeId" element={<BookingPage />} />
          <Route path="booking/:bookingId" element={<BookingResultPage />} />
          <Route path="owner" element={<OwnerPage />} />
          <Route path="*" element={<NotFoundPage />} />
        </Route>
      </Routes>
    </Suspense>
  );
}
