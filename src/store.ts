// In-memory storage. All data is lost when the process exits.
// All money values are integer minor units (paise).

export type User = { id: string; name: string };
export type Account = { id: string; ownerId: string; balance: number; createdAt: string };
export type Transfer = {
  id: string;
  fromAccountId: string;
  toAccountId: string;
  amount: number;
  createdAt: string;
};
export type IdempotencyRecord = { requestHash: string; transferId: string };

export class Store {
  users = new Map<string, User>();
  /** API token -> user id */
  tokens = new Map<string, string>();
  accounts = new Map<string, Account>();
  transfers = new Map<string, Transfer>();
  /** `${userId}:${idempotencyKey}` -> record of the transfer it produced */
  idempotency = new Map<string, IdempotencyRecord>();
}
