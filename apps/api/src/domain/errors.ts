export type ProblemCode =
  | "VALIDATION_ERROR"
  | "MEETING_TYPE_NOT_FOUND"
  | "BOOKING_NOT_FOUND"
  | "SLOT_TAKEN"
  | "OUTSIDE_WINDOW"
  | "OUTSIDE_WORKING_HOURS"
  | "INVALID_SLOT_ALIGNMENT"
  | "INVALID_DURATION"
  | "NOT_FOUND"
  | "INTERNAL_ERROR";

export interface ProblemDetails {
  type: string;
  title: string;
  status: number;
  detail?: string;
  code: ProblemCode;
}

function problemType(code: ProblemCode): string {
  return `https://call-booking.local/problems/${code.toLowerCase().replaceAll("_", "-")}`;
}

export class ApiProblem extends Error {
  readonly status: number;
  readonly code: ProblemCode;
  readonly problemTitle: string;
  readonly detail?: string;

  constructor(status: number, code: ProblemCode, problemTitle: string, detail?: string) {
    super(detail ?? problemTitle);
    this.name = "ApiProblem";
    this.status = status;
    this.code = code;
    this.problemTitle = problemTitle;
    this.detail = detail;
  }

  toProblemDetails(): ProblemDetails {
    return {
      type: problemType(this.code),
      title: this.problemTitle,
      status: this.status,
      ...(this.detail ? { detail: this.detail } : {}),
      code: this.code,
    };
  }

  static validation(detail: string): ApiProblem {
    return new ApiProblem(400, "VALIDATION_ERROR", "Некорректный запрос", detail);
  }

  static meetingTypeNotFound(id: string): ApiProblem {
    return new ApiProblem(
      404,
      "MEETING_TYPE_NOT_FOUND",
      "Тип звонка не найден",
      `Тип звонка ${id} не существует`,
    );
  }

  static bookingNotFound(id: string): ApiProblem {
    return new ApiProblem(
      404,
      "BOOKING_NOT_FOUND",
      "Запись не найдена",
      `Запись ${id} не существует`,
    );
  }

  static slotTaken(): ApiProblem {
    return new ApiProblem(
      409,
      "SLOT_TAKEN",
      "Слот уже занят",
      "Выбранное время пересекается с другой записью",
    );
  }

  static outsideWindow(from: string, to: string): ApiProblem {
    return new ApiProblem(
      400,
      "OUTSIDE_WINDOW",
      "Дата вне окна записи",
      `Записаться можно с ${from} по ${to} включительно`,
    );
  }

  static outsideWorkingHours(): ApiProblem {
    return new ApiProblem(
      400,
      "OUTSIDE_WORKING_HOURS",
      "Время вне рабочих часов",
      "Запись возможна только с 09:00 до 18:00 по Москве",
    );
  }

  static invalidSlotAlignment(): ApiProblem {
    return new ApiProblem(
      400,
      "INVALID_SLOT_ALIGNMENT",
      "Некорректное время начала",
      "Начало должно совпадать с сеткой слотов выбранной длительности",
    );
  }

  static invalidDuration(): ApiProblem {
    return new ApiProblem(
      400,
      "INVALID_DURATION",
      "Некорректная длительность",
      "Допустимые длительности: 15, 30 или 60 минут",
    );
  }

  static routeNotFound(): ApiProblem {
    return new ApiProblem(
      404,
      "NOT_FOUND",
      "Маршрут не найден",
      "Такого API-маршрута не существует",
    );
  }

  static internal(): ApiProblem {
    return new ApiProblem(500, "INTERNAL_ERROR", "Внутренняя ошибка", "Попробуйте ещё раз позже");
  }
}
