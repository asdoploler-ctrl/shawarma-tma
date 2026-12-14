import { authHeader } from './telegram';

export class ApiError extends Error {
  readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

export async function api<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  const authorization = authHeader();
  if (authorization) headers.set('Authorization', authorization);
  if (!headers.has('Content-Type')) headers.set('Content-Type', 'application/json');

  const response = await fetch(path, { ...init, headers });
  if (!response.ok) {
    let message = `Ошибка запроса (${response.status})`;
    try {
      const data = await response.json() as { error?: unknown };
      if (typeof data.error === 'string') message = data.error;
    } catch { /* ответ может быть не JSON */ }
    throw new ApiError(message, response.status);
  }
  return response.json() as Promise<T>;
}

export type ApiUser = { id: number; firstName: string; isAdmin: boolean };
