import type { DecodedPaymentIntent } from "./payment-intent.js";

export interface PaymentIntentTransportResult extends DecodedPaymentIntent {
  transportPayload: string;
}

export declare function createPaymentIntentQrDataUrl(payload: string, options?: { cellSize?: number; margin?: number; errorCorrectionLevel?: "L" | "M" | "Q" | "H" }): string;
export declare function renderPaymentIntentQr(container: Pick<Element, "replaceChildren">, payload: string, options?: { cellSize?: number; margin?: number; errorCorrectionLevel?: "L" | "M" | "Q" | "H" }): HTMLImageElement;
export declare function scanPaymentIntentQr(video: HTMLVideoElement, options?: { signal?: AbortSignal; scanIntervalMs?: number }): Promise<PaymentIntentTransportResult>;
export declare function writePaymentIntentToNfc(payload: string, options?: { signal?: AbortSignal }): Promise<{ state: "pending"; transport: "nfc" }>;
export declare function readPaymentIntentFromNfc(options?: { signal?: AbortSignal }): Promise<PaymentIntentTransportResult>;
