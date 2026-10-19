import { randomBytes } from 'node:crypto';
import type { RequestHandler } from 'express';
import { AppError } from './errors';
import type { Store } from './store';

// Demo authentication: each user gets a random opaque bearer token when created.
// The authenticated user id comes only from the token, never from the request body.

export function issueToken(store: Store, userId: string): string {
  const token = randomBytes(24).toString('hex');
  store.tokens.set(token, userId);
  return token;
}

export function requireAuth(store: Store): RequestHandler {
  return (req, res, next) => {
    const match = /^Bearer (\S+)$/.exec(req.get('authorization') ?? '');
    const userId = match && store.tokens.get(match[1]);
    if (!userId) {
      throw new AppError(401, 'UNAUTHENTICATED', 'Missing or invalid bearer token');
    }
    res.locals.userId = userId;
    next();
  };
}
