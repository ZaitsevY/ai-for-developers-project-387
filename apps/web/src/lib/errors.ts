import { ApiError } from "@booking/api-client";

function isApiError(error: unknown): error is ApiError {
  return error instanceof ApiError;
}

export function getErrorMessage(error: unknown): string {
  if (isApiError(error)) {
    return error.problem?.detail ?? error.problem?.title ?? error.message;
  }
  if (error instanceof Error && error.message) {
    return error.message;
  }
  return "Не удалось выполнить запрос. Попробуйте ещё раз.";
}

export function isSlotTaken(error: unknown): boolean {
  return isApiError(error) && error.problem?.code === "SLOT_TAKEN";
}
