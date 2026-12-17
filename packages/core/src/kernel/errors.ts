import type { ZodIssue } from "zod";

export class ForbiddenError extends Error {
  readonly code = "forbidden";
  constructor(permission: string) {
    super(`Missing permission: ${permission}`);
  }
}
export class NotFoundError extends Error {
  readonly code = "not_found";
}
export class ConflictError extends Error {
  readonly code = "conflict";
}
export class ValidationError extends Error {
  readonly code = "validation";
  constructor(readonly issues: ZodIssue[]) {
    super(issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; "));
  }
}
