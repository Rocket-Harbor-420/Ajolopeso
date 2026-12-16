import test from "node:test";
import assert from "node:assert/strict";
import { canonicalSourceBytes } from "./production-source-manifest.mjs";

test("source hashes use identical UTF-8 bytes across Windows and Unix checkouts", () => {
  assert.deepEqual(canonicalSourceBytes(Buffer.from("á\r\nb\r\n")), Buffer.from("á\nb\n"));
  assert.deepEqual(canonicalSourceBytes(Buffer.from("á\nb\n")), Buffer.from("á\nb\n"));
});

test("source hashing rejects invalid UTF-8 rather than modifying binary content", () => {
  assert.throws(() => canonicalSourceBytes(Buffer.from([0xff])), /invalid UTF-8/);
});
