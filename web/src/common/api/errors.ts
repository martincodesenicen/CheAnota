import type { ProblemDetails } from './types';

export class ApiError extends Error {
  readonly status: number;
  readonly title: string;
  readonly detail?: string;
  readonly errors: Record<string, string[]>;
  readonly isNetworkError: boolean;

  constructor(params: {
    status: number;
    title: string;
    detail?: string;
    errors?: Record<string, string[]>;
    isNetworkError?: boolean;
  }) {
    super(params.detail || params.title);
    this.name = 'ApiError';
    this.status = params.status;
    this.title = params.title;
    this.detail = params.detail;
    this.errors = params.errors ?? {};
    this.isNetworkError = params.isNetworkError ?? false;
  }
}

export function isApiError(error: unknown): error is ApiError {
  return error instanceof ApiError;
}

export function getFieldError(
  errors: Record<string, string[]> | undefined,
  fieldName: string,
): string | undefined {
  if (!errors) return undefined;
  const target = fieldName.toLowerCase();
  for (const [key, messages] of Object.entries(errors)) {
    if (key.toLowerCase() === target && messages.length > 0) {
      return messages[0];
    }
  }
  return undefined;
}

export function getRootError(errors: Record<string, string[]> | undefined): string | undefined {
  if (!errors) return undefined;
  for (const [key, messages] of Object.entries(errors)) {
    if ((key === '' || key === '$') && messages.length > 0) {
      return messages[0];
    }
  }
  return undefined;
}

export function defaultStatusTitle(status: number): string {
  switch (status) {
    case 400:
      return 'Revisá los datos ingresados.';
    case 401:
      return 'Credenciales inválidas o sesión expirada.';
    case 403:
      return 'No tenés permisos para realizar esta acción.';
    case 404:
      return 'No se encontró el recurso solicitado.';
    case 409:
      return 'Ya existe un registro con esos datos.';
    case 429:
      return 'Demasiadas solicitudes. Esperá unos segundos y reintentá.';
    default:
      return status >= 500
        ? 'El servidor tuvo un problema al procesar la solicitud.'
        : 'No se pudo completar la operación.';
  }
}

export function parseProblemDetails(status: number, body: unknown): ApiError {
  if (body && typeof body === 'object') {
    const problem = body as ProblemDetails;
    const title =
      typeof problem.title === 'string' && problem.title.trim().length > 0
        ? problem.title
        : defaultStatusTitle(status);
    const detail =
      typeof problem.detail === 'string' && problem.detail.trim().length > 0
        ? problem.detail
        : undefined;
    const errors: Record<string, string[]> = {};
    if (problem.errors && typeof problem.errors === 'object') {
      for (const [key, value] of Object.entries(problem.errors)) {
        if (Array.isArray(value)) {
          errors[key] = value.map((item) => String(item));
        }
      }
    }
    return new ApiError({ status, title, detail, errors });
  }

  return new ApiError({ status, title: defaultStatusTitle(status) });
}