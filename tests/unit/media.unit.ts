import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { ALLOWED_IMAGE_TYPES, EXTENSIONS, verifyImage } from "@/server/storage/verify-image";

/**
 * The upload checks on real files, and source guards for the routes. The whole finalize flow (rejecting and deleting a
 * text file named .png, the size and hash checks, the audit rows) was verified by hand on a real Postgres 16 with an
 * in-memory stand-in for R2; R2 itself was not reachable from the build environment.
 */
const bytes = (base64: string) => Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
const PNG = bytes("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==");
const WEBP = bytes("UklGRhoAAABXRUJQVlA4TA0AAAAvAAAAEAcQERGIiP4HAA==");
const TEXT = new TextEncoder().encode("hello, this is not an image at all, only text renamed to .png ".repeat(3));
const read = (path: string) => readFileSync(path, "utf8");
const code = (text: string) => text.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");

describe("verifyImage", () => {
  it("accepts a real PNG and reads its size and hash", async () => {
    const verdict = await verifyImage(PNG, { mimeType: "image/png", byteSize: PNG.byteLength, sha256Hex: null });
    assert.deepEqual(verdict.ok && { w: verdict.width, h: verdict.height, hash: verdict.sha256Hex.length }, { w: 1, h: 1, hash: 64 });
  });

  it("accepts a real WebP", async () => {
    const verdict = await verifyImage(WEBP, { mimeType: "image/webp", byteSize: WEBP.byteLength, sha256Hex: null });
    assert.equal(verdict.ok, true);
  });

  it("rejects text renamed to .png, whatever it was declared as", async () => {
    for (const mimeType of ALLOWED_IMAGE_TYPES) {
      const verdict = await verifyImage(TEXT, { mimeType, byteSize: TEXT.byteLength, sha256Hex: null });
      assert.deepEqual(verdict, { ok: false, reason: "type_mismatch" });
    }
  });

  it("rejects a real PNG declared as another type", async () => {
    assert.deepEqual(await verifyImage(PNG, { mimeType: "image/jpeg", byteSize: PNG.byteLength, sha256Hex: null }), { ok: false, reason: "type_mismatch" });
  });

  it("rejects a size that is not the declared one, and a hash that is not the declared one", async () => {
    assert.deepEqual(await verifyImage(PNG, { mimeType: "image/png", byteSize: PNG.byteLength + 1, sha256Hex: null }), { ok: false, reason: "size_mismatch" });
    assert.deepEqual(await verifyImage(PNG, { mimeType: "image/png", byteSize: PNG.byteLength, sha256Hex: "0".repeat(64) }), { ok: false, reason: "hash_mismatch" });
  });

  it("rejects an empty file and a PNG cut off in its header", async () => {
    assert.equal((await verifyImage(new Uint8Array(0), { mimeType: "image/png", byteSize: 0, sha256Hex: null })).ok, false);
    const cut = PNG.subarray(0, 12);
    assert.equal((await verifyImage(cut, { mimeType: "image/png", byteSize: cut.byteLength, sha256Hex: null })).ok, false);
  });

  it("names its own files: one extension per allowed type", () => {
    assert.deepEqual(Object.keys(EXTENSIONS).sort(), [...ALLOWED_IMAGE_TYPES].sort());
  });
});

describe("source guards", () => {
  for (const route of ["presign", "finalize"]) {
    it(`/api/admin/media/${route} checks the admin first, then the origin, and never caches`, () => {
      const source = code(read(`app/api/admin/media/${route}/route.ts`));
      assert.ok(source.indexOf("requireAdmin()") !== -1 && source.indexOf("requireAdmin()") < source.indexOf("assertAdminOrigin(request)"));
      assert.match(source, /"Cache-Control": "no-store"/);
    });
  }

  it("the signed URL lasts two minutes and is bound to the content type and length", () => {
    const r2 = code(read("server/storage/r2.ts"));
    assert.match(r2, /PRESIGN_EXPIRES_SECONDS = 120/);
    assert.match(r2, /ContentType: input\.contentType/);
    assert.match(r2, /ContentLength: input\.contentLength/);
    assert.match(r2, /region: "auto"/);
  });

  it("R2 is called outside database transactions: the settle step touches only the database", () => {
    const service = code(read("server/services/media.ts"));
    const settle = service.match(/async function settle[\s\S]*?\n}\n/)?.[0] ?? "";
    assert.ok(settle.length > 0);
    assert.doesNotMatch(settle, /headObject|readObject|deleteObject|presignPut/);
    assert.ok(service.indexOf("await adminTx(async (tx, admin) => {\n    await insertPending") < service.indexOf("await presignPut"));
  });

  it("CSP and images config name the R2 endpoint and the public domain", () => {
    const config = read("next.config.ts");
    assert.match(config, /connectSrc: r2Endpoint/);
    assert.match(config, /imgSrc: r2PublicUrl/);
    assert.match(config, /remotePatterns/);
  });
});
