# the-payment-app

A small payment backend (Node.js + TypeScript + Express) that serves as the test codebase for the **PR Quality Chain** capstone. It supports users, accounts, and money transfers between accounts, with idempotency and authorization.

> **This is not a production payment system.** There are no real banks, cards, or payment providers. All data lives in memory.

## Setup

Requires Node.js 20+ (tested on 22).

```bash
npm install
npm start            # http://localhost:3000 (set PORT to change it, see .env.example)
npm test             # run the automated tests (Vitest)
npm run typecheck    # TypeScript type check
npm run dev          # restart automatically when files change
```

`PORT` is the only environment variable. It is read from the process environment, so no `.env` loader is needed: `PORT=4000 npm start`.

## Project layout

| File | Responsibility |
|---|---|
| `src/app.ts` | Express app: routes, request parsing, centralized error handler |
| `src/server.ts` | Starts the HTTP server |
| `src/auth.ts` | Bearer-token issuing and authentication middleware |
| `src/accounts.ts` | Account creation, listing, and ownership checks |
| `src/transfers.ts` | Transfer logic: idempotency, balance checks, atomic debit/credit |
| `src/validation.ts` | Amount and string validation |
| `src/store.ts` | In-memory storage |
| `src/errors.ts` | `AppError` (HTTP status + error code) |
| `test/api.test.ts` | API tests (Vitest + Supertest) |

## Money

All amounts are **integer paise** (₹1 = 100 paise), sent as JSON numbers. Using integers avoids floating-point rounding errors. A valid transfer amount is a JSON integer from `1` to `10000000000` (₹10 crore). The API rejects decimals, strings such as `"100"`, zero, negative values, `null`, booleans, and values above the maximum with `400 INVALID_AMOUNT`.

## Authentication

`POST /users` creates a user and returns a random bearer token. Send it on every other request:

```
Authorization: Bearer <token>
```

The server identifies the caller **only** from this token. It ignores any `userId` in the request body. Users can read only their own accounts and can transfer only from their own accounts. They can transfer to any existing account.

## API

Every error has the same shape:

```json
{ "error": { "code": "INSUFFICIENT_FUNDS", "message": "Insufficient balance" } }
```

| Method & path | Auth | Description |
|---|---|---|
| `POST /users` | no | Body `{ "name": "Alice" }` → `201 { user, token }` |
| `POST /accounts` | yes | Body `{ "openingBalance": 10000 }` (optional, default 0) → `201` account |
| `GET /accounts` | yes | Lists the caller's accounts |
| `GET /accounts/:id` | yes | Returns one account and its balance. `403` if another user owns it, `404` if it does not exist |
| `POST /transfers` | yes | Requires the `Idempotency-Key` header. Body `{ fromAccountId, toAccountId, amount }` → `201` transfer |

### Example session

```bash
# Create two users and save their tokens
ALICE=$(curl -s -X POST localhost:3000/users -H 'Content-Type: application/json' -d '{"name":"Alice"}' | jq -r .token)
BOB=$(curl -s -X POST localhost:3000/users -H 'Content-Type: application/json' -d '{"name":"Bob"}' | jq -r .token)

# Open accounts. Alice starts with ₹100.00
A=$(curl -s -X POST localhost:3000/accounts -H "Authorization: Bearer $ALICE" -H 'Content-Type: application/json' -d '{"openingBalance":10000}' | jq -r .id)
B=$(curl -s -X POST localhost:3000/accounts -H "Authorization: Bearer $BOB" | jq -r .id)

# Transfer ₹25.50 from Alice to Bob
curl -i -X POST localhost:3000/transfers \
  -H "Authorization: Bearer $ALICE" \
  -H 'Idempotency-Key: 7f1c2c1e-order-42' \
  -H 'Content-Type: application/json' \
  -d "{\"fromAccountId\":\"$A\",\"toAccountId\":\"$B\",\"amount\":2550}"

# Check the balance
curl -s localhost:3000/accounts/$A -H "Authorization: Bearer $ALICE"
```

### Transfer errors

| Status | Code | When |
|---|---|---|
| 400 | `INVALID_AMOUNT` | The amount is not an integer from 1 to the maximum |
| 400 | `VALIDATION_ERROR` | An account ID or the `Idempotency-Key` header is missing or invalid |
| 400 | `INVALID_JSON` | The request body is not valid JSON |
| 400 | `SAME_ACCOUNT` | The source and destination accounts are the same |
| 401 | `UNAUTHENTICATED` | The token is missing or invalid |
| 403 | `FORBIDDEN` | The caller does not own the source account |
| 404 | `ACCOUNT_NOT_FOUND` | The source or destination account does not exist |
| 422 | `INSUFFICIENT_FUNDS` | The amount is greater than the source balance |
| 422 | `IDEMPOTENCY_KEY_REUSED` | The key was already used with a different payload |
| 500 | `INTERNAL_ERROR` | An unexpected failure occurred. Balances are rolled back |

### Idempotency rules

- Keys are scoped **per user**, so two users may use the same key independently.
- If a request repeats a key with the **same payload** (`fromAccountId`, `toAccountId`, `amount`), the API returns the original transfer with `201` and the header `Idempotent-Replayed: true`. No money moves.
- If a request repeats a key with a **different payload**, the API rejects it with `422 IDEMPOTENCY_KEY_REUSED`.
- Only **successful** transfers use up a key. If a request fails validation, has insufficient funds, or hits an internal error, the client can retry it with the same key.

### Atomicity

`executeTransfer` debits the source account, then credits the destination. If anything fails between the two steps, it restores both balances before returning the error, so no transfer is ever half-applied. The tests use the `afterDebit` hook to inject a failure at that point.

## Known limitations

- **In-memory storage.** Restarting the server deletes all data. There is no persistence, history query, or audit log.
- **Concurrency.** Transfers are atomic because `executeTransfer` is synchronous and Node.js runs it on a single thread, so no other request can run in the middle of a transfer. This guarantee disappears with several processes or an asynchronous database. A real deployment would need a database transaction with row locks.
- **Demo authentication.** Tokens are random strings stored in memory. They never expire, cannot be revoked, and have no passwords or login step. Anyone who holds a token is that user. Use HTTPS and a real identity provider in any real system.
- **Opening balances.** `openingBalance` creates money from nothing so that demos are easy. There are no deposit or withdrawal endpoints.
- Single currency (INR). No rate limiting, pagination, or reversals.
