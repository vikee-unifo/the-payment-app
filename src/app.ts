import { randomUUID } from 'node:crypto';
import express, { type ErrorRequestHandler } from 'express';
import { createAccount, getOwnedAccount, listAccounts } from './accounts';
import { issueToken, requireAuth } from './auth';
import { AppError } from './errors';
import { Store } from './store';
import { executeTransfer, type TransferHooks } from './transfers';
import { parseAmount, parseString } from './validation';

export function createApp({ store = new Store(), hooks = {} as TransferHooks } = {}) {
  const app = express();
  app.use(express.json());
  const auth = requireAuth(store);

  app.post('/users', (req, res) => {
    const name = parseString(req.body?.name, 'name');
    const user = { id: randomUUID(), name };
    store.users.set(user.id, user);
    res.status(201).json({ user, token: issueToken(store, user.id) });
  });

  app.post('/accounts', auth, (req, res) => {
    const openingBalance = parseAmount(req.body?.openingBalance ?? 0, 'openingBalance', 0);
    res.status(201).json(createAccount(store, res.locals.userId, openingBalance));
  });

  app.get('/accounts', auth, (req, res) => {
    res.json(listAccounts(store, res.locals.userId));
  });

  app.get('/accounts/:id', auth, (req, res) => {
    res.json(getOwnedAccount(store, res.locals.userId, String(req.params.id)));
  });

  app.post('/transfers', auth, (req, res) => {
    const idempotencyKey = parseString(req.get('idempotency-key'), 'Idempotency-Key header');
    const input = {
      fromAccountId: parseString(req.body?.fromAccountId, 'fromAccountId'),
      toAccountId: parseString(req.body?.toAccountId, 'toAccountId'),
      amount: parseAmount(req.body?.amount, 'amount'),
    };
    const { transfer, replayed } = executeTransfer(store, res.locals.userId, idempotencyKey, input, hooks);
    res.status(201).set('Idempotent-Replayed', String(replayed)).json(transfer);
  });

  app.use(() => {
    throw new AppError(404, 'NOT_FOUND', 'Route not found');
  });

  const errorHandler: ErrorRequestHandler = (err, req, res, _next) => {
    if (err instanceof AppError) {
      res.status(err.status).json({ error: { code: err.code, message: err.message } });
    } else if (err?.type === 'entity.parse.failed') {
      res.status(400).json({ error: { code: 'INVALID_JSON', message: 'Request body is not valid JSON' } });
    } else {
      console.error(err);
      res.status(500).json({ error: { code: 'INTERNAL_ERROR', message: 'Internal server error' } });
    }
  };
  app.use(errorHandler);

  return app;
}
