import qrcode from "./vendor/qrcode-generator.mjs";
import { decodePaymentIntentFromTransport } from "./payment-intent.js";

const TRANSPORT_PREFIX = "AJOP1:";
const MAX_QR_BYTES = 2200;

function checkedTransport(payload) {
  if (typeof payload !== "string" || !payload.startsWith(TRANSPORT_PREFIX)) {
    throw new Error("Paste an AJOP1 signed payment-intent packet.");
  }
  if (new TextEncoder().encode(payload).byteLength > MAX_QR_BYTES) {
    throw new Error(`Payment-intent packet is too large for this QR profile (maximum ${MAX_QR_BYTES} bytes).`);
  }
  return payload;
}

function abortError(signal) {
  return signal?.reason instanceof Error ? signal.reason : new DOMException("Operation cancelled.", "AbortError");
}

function throwIfAborted(signal) {
  if (signal?.aborted) throw abortError(signal);
}

function waitForNextScan(signal, delayMs) {
  return new Promise((resolve, reject) => {
    const finish = (callback, value) => {
      clearTimeout(timer);
      signal?.removeEventListener("abort", onAbort);
      callback(value);
    };
    const onAbort = () => finish(reject, abortError(signal));
    const timer = setTimeout(() => finish(resolve), delayMs);
    signal?.addEventListener("abort", onAbort, { once: true });
    if (signal?.aborted) onAbort();
  });
}

/** Build a self-contained QR image locally; the payment packet is not sent to a QR service. */
export function createPaymentIntentQrDataUrl(payload, {
  cellSize = 5,
  margin = 4,
  errorCorrectionLevel = "M",
} = {}) {
  checkedTransport(payload);
  if (!Number.isInteger(cellSize) || cellSize < 1 || cellSize > 16) throw new Error("QR cellSize must be an integer from 1 to 16.");
  if (!Number.isInteger(margin) || margin < 2 || margin > 16) throw new Error("QR margin must be an integer from 2 to 16.");
  if (!["L", "M", "Q", "H"].includes(errorCorrectionLevel)) throw new Error("QR error-correction level must be L, M, Q, or H.");

  try {
    const code = qrcode(0, errorCorrectionLevel);
    code.addData(payload, "Byte");
    code.make();
    return code.createDataURL(cellSize, margin);
  } catch (error) {
    throw new Error(`Could not encode the payment intent as QR: ${error?.message || "unsupported payload"}`);
  }
}

/** Render a generated, local data URL into a caller-provided element. */
export function renderPaymentIntentQr(container, payload, options) {
  if (!container || typeof container.replaceChildren !== "function") throw new Error("Provide a DOM element for the QR image.");
  const image = document.createElement("img");
  image.alt = "Ajolopeso signed payment intent. It remains pending and is not proof of payment.";
  image.decoding = "sync";
  image.src = createPaymentIntentQrDataUrl(payload, options);
  image.style.maxWidth = "100%";
  image.style.height = "auto";
  container.replaceChildren(image);
  return image;
}

/** Open the device camera, scan one AJOP1 QR packet, then stop the camera. */
export async function scanPaymentIntentQr(video, { signal, scanIntervalMs = 180 } = {}) {
  if (!video || typeof video.play !== "function") throw new Error("Provide a video element for the QR camera preview.");
  if (!globalThis.BarcodeDetector) throw new Error("This browser does not support built-in QR scanning. Try NFC or a QR scanner app.");
  if (!globalThis.navigator?.mediaDevices?.getUserMedia) throw new Error("Camera access is unavailable in this browser context.");
  if (!Number.isInteger(scanIntervalMs) || scanIntervalMs < 80 || scanIntervalMs > 1000) throw new Error("scanIntervalMs must be between 80 and 1000.");

  throwIfAborted(signal);
  const detector = new BarcodeDetector({ formats: ["qr_code"] });
  const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: "environment" } }, audio: false });
  video.srcObject = stream;
  try {
    await video.play();
    while (true) {
      throwIfAborted(signal);
      if (video.readyState >= 2) {
        const detections = await detector.detect(video);
        const hit = detections.find((item) => typeof item.rawValue === "string" && item.rawValue.startsWith(TRANSPORT_PREFIX));
        if (hit) return { ...decodePaymentIntentFromTransport(hit.rawValue), transportPayload: hit.rawValue };
      }
      await waitForNextScan(signal, scanIntervalMs);
    }
  } finally {
    stream.getTracks().forEach((track) => track.stop());
    video.srcObject = null;
  }
}

/** Write an AJOP1 packet to an NFC tag. This transfers data only; it does not settle payment. */
export async function writePaymentIntentToNfc(payload, { signal } = {}) {
  checkedTransport(payload);
  if (!globalThis.NDEFReader) throw new Error("This browser or device does not support Web NFC.");
  throwIfAborted(signal);
  const writer = new NDEFReader();
  await writer.write({ records: [{ recordType: "text", data: payload }] }, signal ? { signal } : undefined);
  return { state: "pending", transport: "nfc" };
}

function textFromNdefRecord(record) {
  if (typeof record.data === "string") return record.data;
  const data = record.data;
  if (data instanceof DataView) {
    return new TextDecoder(record.encoding || "utf-8").decode(new Uint8Array(data.buffer, data.byteOffset, data.byteLength));
  }
  if (data instanceof ArrayBuffer) return new TextDecoder(record.encoding || "utf-8").decode(data);
  return "";
}

/** Scan NFC until an AJOP1 packet is found or the supplied AbortSignal is cancelled. */
export async function readPaymentIntentFromNfc({ signal } = {}) {
  if (!globalThis.NDEFReader) throw new Error("This browser or device does not support Web NFC.");
  throwIfAborted(signal);
  const reader = new NDEFReader();
  const scanController = new AbortController();

  return new Promise((resolve, reject) => {
    let settled = false;
    const cleanup = () => {
      reader.removeEventListener("reading", onReading);
      reader.removeEventListener("readingerror", onReadingError);
      signal?.removeEventListener("abort", onAbort);
      scanController.abort();
    };
    const finish = (callback, value) => {
      if (settled) return;
      settled = true;
      cleanup();
      callback(value);
    };
    const onReading = (event) => {
      for (const record of event.message?.records || []) {
        if (record.recordType !== "text") continue;
        const payload = textFromNdefRecord(record);
        if (!payload.startsWith(TRANSPORT_PREFIX)) continue;
        try {
          finish(resolve, { ...decodePaymentIntentFromTransport(payload), transportPayload: payload });
        } catch (error) {
          finish(reject, error);
        }
        return;
      }
    };
    const onReadingError = () => finish(reject, new Error("The NFC tag could not be read."));
    const onAbort = () => finish(reject, abortError(signal));

    reader.addEventListener("reading", onReading);
    reader.addEventListener("readingerror", onReadingError);
    signal?.addEventListener("abort", onAbort, { once: true });
    if (signal?.aborted) {
      onAbort();
      return;
    }
    reader.scan({ signal: scanController.signal }).catch((error) => finish(reject, error));
  });
}
