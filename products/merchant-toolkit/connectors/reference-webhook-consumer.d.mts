import type { ConfirmedOrderWebhook, WebhookHeaders } from "./webhook-verifier.mjs";

export interface PostgreSqlClient {
  query(sql: string, values?: unknown[]): Promise<{ rows: Array<Record<string, unknown>>; rowCount: number | null }>;
  release(): void;
}

export interface PostgreSqlPool {
  connect(): Promise<PostgreSqlClient>;
}

export interface ConsumedWebhookResult {
  accepted: true;
  duplicate: boolean;
  reason: "event_already_recorded" | "order_already_queued" | "queued_for_fulfillment";
  eventId: string;
  orderId: string;
}

export declare function consumeAjolopesoWebhook(options: {
  headers: WebhookHeaders;
  rawBody: Uint8Array;
  secret: string;
  pool: PostgreSqlPool;
  now?: number;
  toleranceSeconds?: number;
}): Promise<ConsumedWebhookResult>;
