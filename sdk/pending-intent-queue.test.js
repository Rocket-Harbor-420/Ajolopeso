import test from "node:test";
import assert from "node:assert/strict";
import { webcrypto } from "node:crypto";
import { createPaymentIntentTypedData, encodePaymentIntentForTransport } from "./payment-intent.js";
import {
  enqueuePaymentIntent,
  listPendingPaymentIntents,
  removePendingPaymentIntent,
} from "./pending-intent-queue.js";

function memoryIndexedDb() {
  let database;
  const createRequest = (transaction, operation) => {
    transaction.pending += 1;
    const request = {};
    setTimeout(() => {
      try {
        request.result = operation();
        request.onsuccess?.();
      } catch (error) {
        request.error = error;
        request.onerror?.();
        transaction.error = error;
        transaction.onerror?.();
      } finally {
        transaction.pending -= 1;
        finishTransaction(transaction);
      }
    }, 0);
    return request;
  };

  const makeStore = (records, transaction) => ({
    createIndex() {},
    get(id) {
      return createRequest(transaction, () => records.get(id));
    },
    getAll() {
      return createRequest(transaction, () => [...records.values()]);
    },
    add(record) {
      return createRequest(transaction, () => {
        if (records.has(record.id)) throw new Error("ConstraintError");
        records.set(record.id, record);
        return record.id;
      });
    },
    delete(id) {
      return createRequest(transaction, () => {
        records.delete(id);
      });
    },
  });

  function finishTransaction(transaction) {
    if (transaction.pending !== 0 || transaction.finished) return;
    transaction.finished = true;
    setTimeout(() => transaction.oncomplete?.(), 0);
  }

  return {
    open() {
      const request = {};
      setTimeout(() => {
        if (!database) {
          const stores = new Map();
          database = {
            objectStoreNames: { contains: (name) => stores.has(name) },
            createObjectStore(name) {
              const records = new Map();
              stores.set(name, records);
              return makeStore(records, { pending: 0 });
            },
            transaction(name) {
              const transaction = { pending: 0, finished: false };
              return {
                objectStore: () => makeStore(stores.get(name), transaction),
                get oncomplete() { return transaction.oncomplete; },
                set oncomplete(value) { transaction.oncomplete = value; },
                get onerror() { return transaction.onerror; },
                set onerror(value) { transaction.onerror = value; },
                get onabort() { return transaction.onabort; },
                set onabort(value) { transaction.onabort = value; },
                get error() { return transaction.error; },
              };
            },
            close() {},
          };
          request.result = database;
          request.onupgradeneeded?.();
        } else {
          request.result = database;
        }
        request.onsuccess?.();
      }, 0);
      return request;
    },
  };
}

function validPacket() {
  const token = "0x1111111111111111111111111111111111111111";
  const typedData = createPaymentIntentTypedData({
    token,
    payer: "0x2222222222222222222222222222222222222222",
    recipient: "0x3333333333333333333333333333333333333333",
    amountAtomic: "100",
    orderNonce: "4",
    expiresAt: "2000000000",
    orderHash: `0x${"44".repeat(32)}`,
  });
  return encodePaymentIntentForTransport({ token, typedData, signature: `0x${"11".repeat(65)}` });
}

test("queues a packet locally, deduplicates it, and only removes the local copy", async () => {
  const indexedDBImpl = memoryIndexedDb();
  const options = { indexedDBImpl, cryptoImpl: webcrypto, now: 1900000000 };
  const first = await enqueuePaymentIntent(validPacket(), options);
  assert.equal(first.state, "pending");
  assert.equal(first.verification, "unverified");
  assert.equal(first.duplicate, false);

  const duplicate = await enqueuePaymentIntent(validPacket(), options);
  assert.equal(duplicate.id, first.id);
  assert.equal(duplicate.duplicate, true);
  const pending = await listPendingPaymentIntents({ indexedDBImpl, now: 1900000000 });
  assert.equal(pending.length, 1);
  assert.equal(pending[0].expired, false);
  assert.equal(await removePendingPaymentIntent(first.id, { indexedDBImpl }), true);
  assert.equal((await listPendingPaymentIntents({ indexedDBImpl })).length, 0);
});
