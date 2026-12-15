export class ApiError extends Error {
  code: string;
  fields: Record<string, string> | null;

  constructor(code: string, message: string, fields: Record<string, string> | null = null) {
    super(message);
    this.name = 'ApiError';
    this.code = code;
    this.fields = fields;
  }
}

export function isApiError(error: unknown): error is ApiError {
  return error instanceof ApiError;
}

export function getErrorMessage(error: unknown): string {
  if (error instanceof ApiError) {
    return error.message;
  }
  if (error instanceof Error && error.message) {
    return error.message;
  }
  return 'Ocorreu um erro inesperado. Tente novamente.';
}
