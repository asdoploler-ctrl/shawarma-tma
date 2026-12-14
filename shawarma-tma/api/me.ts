import { authenticate } from '../server/auth.js';
import { json, withErrors } from '../server/http.js';

export const GET = withErrors((req) => json({ user: authenticate(req) }));
