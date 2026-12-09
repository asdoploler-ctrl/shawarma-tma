const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);

export function mockAuthAllowed(req: Request): boolean {
  const vercelEnv = process.env.VERCEL_ENV ?? 'development';
  const local = LOCAL_HOSTS.has(new URL(req.url).hostname);
  return process.env.ALLOW_MOCK_AUTH === '1' && vercelEnv === 'development' && local;
}
// в authenticate(): if (scheme === 'mock' && mockAuthAllowed(req)) { ...взять пользователя из заголовка... }