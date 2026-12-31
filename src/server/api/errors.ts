export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly details?: unknown,
  ) {
    super(message);
  }
}

export const notFound = (what: string) => new ApiError(404, "not_found", `${what} not found.`);
export const unauthorized = () => new ApiError(401, "unauthorized", "Sign in to do this.");
export const forbidden = (message = "You don't have permission to do this.") => new ApiError(403, "forbidden", message);
export const badRequest = (message: string, details?: unknown) => new ApiError(400, "bad_request", message, details);
export const conflict = (message: string) => new ApiError(409, "conflict", message);
