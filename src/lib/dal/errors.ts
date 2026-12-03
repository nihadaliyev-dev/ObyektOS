/**
 * Typed errors thrown by the auth layer and DAL. Server Actions translate them into
 * Azerbaijani messages for the UI via `toActionError()`.
 */
export class DalError extends Error {
  constructor(
    message: string,
    readonly code: "UNAUTHORIZED" | "FORBIDDEN" | "NOT_FOUND" | "CONFLICT" | "INVALID_STATE",
    readonly messageAz: string,
  ) {
    super(message);
    this.name = new.target.name;
  }
}

export class UnauthorizedError extends DalError {
  constructor() {
    super("Not signed in", "UNAUTHORIZED", "Sessiyanın vaxtı bitib. Zəhmət olmasa yenidən daxil olun.");
  }
}

export class ForbiddenError extends DalError {
  constructor(permission?: string) {
    super(`Missing permission${permission ? `: ${permission}` : ""}`, "FORBIDDEN", "Bu əməliyyat üçün icazəniz yoxdur.");
  }
}

export class NotFoundError extends DalError {
  constructor(entity: string) {
    super(`${entity} not found`, "NOT_FOUND", "Məlumat tapılmadı və ya ona giriş icazəniz yoxdur.");
  }
}

export class ConflictError extends DalError {
  constructor(message: string, messageAz: string) {
    super(message, "CONFLICT", messageAz);
  }
}

export class InvalidStateError extends DalError {
  constructor(message: string, messageAz: string) {
    super(message, "INVALID_STATE", messageAz);
  }
}

export function isDalError(error: unknown): error is DalError {
  return error instanceof DalError;
}
