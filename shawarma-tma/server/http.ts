import { HttpError } from './auth.js';

export function json(data: unknown, status = 200): Response {
  return Response.json(data, { status });
}

export function withErrors(
  handler: (req: Request) => Response | Promise<Response>,
): (req: Request) => Promise<Response> {
  return async (req) => {
    try {
      return await handler(req);
    } catch (error) {
      if (error instanceof HttpError) return json({ error: error.message }, error.status);
      console.error('[api] unexpected error', error);
      return json({ error: 'Внутренняя ошибка сервера' }, 500);
    }
  };
}

export async function readJson(req: Request): Promise<Record<string, unknown>> {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    throw new HttpError(400, 'Некорректный JSON');
  }
  if (typeof body !== 'object' || body === null || Array.isArray(body)) {
    throw new HttpError(400, 'Ожидается JSON-объект');
  }
  return body as Record<string, unknown>;
}

export function positiveId(value: string | null): number {
  const id = Number(value);
  if (!Number.isSafeInteger(id) || id <= 0) throw new HttpError(400, 'Неверный идентификатор');
  return id;
}
