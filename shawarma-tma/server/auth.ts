import { parse, validate } from '@tma.js/init-data-node';
import { env } from 'node:process';

export type AuthUser = {
  id: number;
  firstName: string;
  isAdmin: boolean;
};

export class HttpError extends Error {
  constructor(public status: number, message: string) {
    super(message);
    this.name = 'HttpError';
  }
}

const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);

export function mockAuthAllowed(req: Request): boolean {
  let hostname: string;

  try {
    hostname = new URL(req.url).hostname;
  } catch {
    return false;
  }

  return env.ALLOW_MOCK_AUTH === '1'
    && (env.VERCEL_ENV ?? 'development') === 'development'
    && LOCAL_HOSTS.has(hostname);
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function getAdminIds(): Set<number> {
  return new Set(
    (env.ADMIN_IDS ?? '')
      .split(',')
      .map((value: string) => Number(value.trim()))
      .filter((id: number) => Number.isSafeInteger(id) && id > 0),
  );
}

function makeUser(id: number, firstName: string): AuthUser {
  return { id, firstName, isAdmin: getAdminIds().has(id) };
}

export function authenticate(req: Request): AuthUser {
  const authorization = req.headers.get('Authorization') ?? '';
  const separator = authorization.indexOf(' ');

  if (separator < 1) throw new HttpError(401, 'Нет авторизации');

  const scheme = authorization.slice(0, separator);
  const value = authorization.slice(separator + 1).trim();

  if (scheme === 'mock') {
    if (!mockAuthAllowed(req)) throw new HttpError(401, 'Нет авторизации');

    let mockUser: unknown;
    try {
      mockUser = JSON.parse(value);
    } catch {
      try {
        mockUser = JSON.parse(decodeURIComponent(value));
      } catch {
        throw new HttpError(401, 'Нет авторизации');
      }
    }

    if (
      !isObject(mockUser)
      || typeof mockUser.id !== 'number'
      || !Number.isSafeInteger(mockUser.id)
      || typeof mockUser.first_name !== 'string'
    ) {
      throw new HttpError(401, 'Нет авторизации');
    }

    return makeUser(mockUser.id, mockUser.first_name);
  }

  if (scheme === 'tma') {
    const botToken = env.BOT_TOKEN;
    if (!botToken) throw new HttpError(500, 'Сервер не настроен');

    try {
      validate(value, botToken, { expiresIn: 86400 });
      const telegramUser = parse(value).user;
      if (!telegramUser) throw new HttpError(401, 'Нет авторизации');
      return makeUser(telegramUser.id, telegramUser.first_name);
    } catch (error) {
      if (error instanceof HttpError) throw error;
      throw new HttpError(401, 'Нет авторизации');
    }
  }

  throw new HttpError(401, 'Нет авторизации');
}

export function requireAdmin(req: Request): AuthUser {
  const user = authenticate(req);
  if (!user.isAdmin) throw new HttpError(403, 'Недостаточно прав');
  return user;
}
