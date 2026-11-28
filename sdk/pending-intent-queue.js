import { decodePaymentIntentFromTransport } from "./payment-intent.js";

const DATABASE_NAME = "ajolopeso-offline-intents";
const DATABASE_VERSION = 1;
const STORE_NAME = "intents";

function getIndexedDb(indexedDBImpl) {
  if (!indexedDBImpl?.open) throw new Error("This browser does not provide IndexedDB for a local pending-intent queue.");
  return indexedDBImpl;
}

function openDatabase(indexedDBImpl) {
  return new Promise((resolve, reject) => {
    const request = getIndexedDb(indexedDBImpl).open(DATABASE_NAME, DATABASE_VERSION);
    request.onupgradeneeded = () => {
      const database = request.result;
      if (!database.objectStoreNames.contains(STORE_NAME)) {
        const store = database.createObjectStore(STORE_NAME, { keyPath: "id" });
        store.createIndex("receivedAt", "receivedAt");
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error("Could not open the local pending-intent queue."));
    request.onblocked = () => reject(new Error("The local pending-intent database is blocked by another tab."));
  });
}

async function packetId(payload, cryptoImpl) {
  if (!cryptoImpl?.subtle?.digest) throw new Error("Web Crypto is unavailable; cannot create a stable intent ID.");
  const digest = await cryptoImpl.subtle.digest("SHA-256", new TextEncoder().encode(payload));
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

function asPayload(input) {
  if (typeof input === "string") return input;
  if (typeof input?.transportPayload === "string") return input.transportPayload;
  throw new Error("Provide an AJOP1 packet or a scanned result containing transportPayload.");
}

/** Persist a signed packet locally. This does not verify its signer or settle payment. */
export async function enqueuePaymentIntent(input, {
  indexedDBImpl = globalThis.indexedDB,
  cryptoImpl = globalThis.crypto,
  now = Math.floor(Date.now() / 1000),
} = {}) {
  const payload = asPayload(input);
  const decoded = decodePaymentIntentFromTransport(payload, { now });
  const id = await packetId(payload, cryptoImpl);
  const database = await openDatabase(indexedDBImpl);

  try {
    return await new Promise((resolve, reject) => {
      const transaction = database.transaction(STORE_NAME, "readwrite");
      const store = transaction.objectStore(STORE_NAME);
      const existingRequest = store.get(id);
      let result;

      existingRequest.onsuccess = () => {
        if (existingRequest.result) {
          result = { ...existingRequest.result, duplicate: true };
          return;
        }
        result = {
          id,
          payload,
          state: "pending",
          verification: "unverified",
          receivedAt: new Date(now * 1000).toISOString(),
          expiresAt: Number(decoded.typedData.message.expiresAt),
          chainId: decoded.chainId,
          token: decoded.token,
          payer: decoded.typedData.message.payer,
          recipient: decoded.typedData.message.recipient,
          amountAtomic: String(decoded.typedData.message.amount),
          orderNonce: String(decoded.typedData.message.orderNonce),
          orderHash: decoded.typedData.message.orderHash,
        };
        store.add(result);
      };
      existingRequest.onerror = () => reject(existingRequest.error || new Error("Could not read the local pending-intent queue."));
      transaction.oncomplete = () => resolve({ ...result, duplicate: Boolean(result?.duplicate) });
      transaction.onerror = () => reject(transaction.error || new Error("Could not save the payment intent locally."));
      transaction.onabort = () => reject(transaction.error || new Error("Saving the payment intent was cancelled."));
    });
  } finally {
    database.close();
  }
}

/** List locally queued packets. Expired entries stay visible until removed by the user. */
export async function listPendingPaymentIntents({
  indexedDBImpl = globalThis.indexedDB,
  now = Math.floor(Date.now() / 1000),
  includeExpired = true,
} = {}) {
  const database = await openDatabase(indexedDBImpl);
  try {
    const records = await new Promise((resolve, reject) => {
      const transaction = database.transaction(STORE_NAME, "readonly");
      const request = transaction.objectStore(STORE_NAME).getAll();
      request.onsuccess = () => resolve(request.result || []);
      request.onerror = () => reject(request.error || new Error("Could not list the local pending-intent queue."));
      transaction.onerror = () => reject(transaction.error || new Error("Could not read the local pending-intent queue."));
    });
    return records
      .filter((record) => record.state === "pending" && (includeExpired || record.expiresAt > now))
      .map((record) => ({ ...record, expired: record.expiresAt <= now }))
      .sort((left, right) => left.receivedAt.localeCompare(right.receivedAt));
  } finally {
    database.close();
  }
}

/** Remove a local queue entry; deleting it does not mean the payment was settled. */
export async function removePendingPaymentIntent(id, { indexedDBImpl = globalThis.indexedDB } = {}) {
  if (typeof id !== "string" || !/^[0-9a-f]{64}$/.test(id)) throw new Error("Intent ID must be a 32-byte lowercase hex digest.");
  const database = await openDatabase(indexedDBImpl);
  try {
    return await new Promise((resolve, reject) => {
      const transaction = database.transaction(STORE_NAME, "readwrite");
      const store = transaction.objectStore(STORE_NAME);
      const read = store.get(id);
      let existed = false;
      read.onsuccess = () => {
        existed = Boolean(read.result);
        if (existed) store.delete(id);
      };
      read.onerror = () => reject(read.error || new Error("Could not read the local pending-intent queue."));
      transaction.oncomplete = () => resolve(existed);
      transaction.onerror = () => reject(transaction.error || new Error("Could not remove the local queue entry."));
      transaction.onabort = () => reject(transaction.error || new Error("Removing the local queue entry was cancelled."));
    });
  } finally {
    database.close();
  }
}
