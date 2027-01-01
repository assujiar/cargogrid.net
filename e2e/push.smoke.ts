/**
 * Smoke test for admin push notifications. No network and no database: requests
 * to the "push service" are redirected to a local server, which decrypts them
 * the way a browser would.
 *
 *   npm run test:push
 */

import assert from "node:assert/strict";
import crypto from "node:crypto";
import http from "node:http";
import https from "node:https";
import type { AddressInfo } from "node:net";
import { createRequire } from "node:module";
import { generateVAPIDKeys } from "web-push";
import { buildMessages, type PushEvent } from "../src/lib/push/message";
import { deliver } from "../src/lib/push/server";

const ece = createRequire(import.meta.url)("http_ece");

async function main() {
  // --- Text ------------------------------------------------------------------
  const lead: PushEvent = { id: "e1", kind: "inquiry_new", data: { id: "i1", name: "Budi", company: "PT Maju", role: "Direktur" } };
  assert.deepEqual(buildMessages([lead]), [
    { title: "Lead baru: PT Maju", body: "Budi · Direktur", url: "/admin?inquiry=i1", tag: "e1" },
  ]);

  const [tool] = buildMessages([{ id: "e2", kind: "tool_lead_new", data: { id: "t1", name: "Sari", company: "CV Laju", phone: "0812", tool: "kalkulator-cbm" } }]);
  assert.match(tool.body, /0812/);
  assert.equal(tool.url, "/admin", "a calculator lead is not an inquiry and must not link to one");

  const [long] = buildMessages([{ ...lead, data: { company: "x".repeat(5000), name: "y\n\ny" } }]);
  assert.ok(long.title.length < 80);
  assert.equal(long.body, "y y");

  const burst = buildMessages(Array.from({ length: 5 }, (_, i) => ({ ...lead, id: `b${i}`, data: { company: `PT ${i}` } })));
  assert.equal(burst.length, 1, "a burst collapses into one summary");
  assert.match(burst[0].title, /^5 aktivitas/);
  assert.match(burst[0].body, /dan 2 lainnya$/);

  // --- Delivery ----------------------------------------------------------------
  const receiver = crypto.createECDH("prime256v1");
  receiver.generateKeys();
  const authSecret = crypto.randomBytes(16);
  const received: { headers: http.IncomingHttpHeaders; message: unknown }[] = [];

  const server = http.createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on("data", (c) => chunks.push(c));
    req.on("end", () => {
      const status = req.url === "/gone" ? 410 : req.url === "/broken" ? 500 : 201;
      if (status === 201) {
        const plain = ece.decrypt(Buffer.concat(chunks), { version: "aes128gcm", privateKey: receiver, authSecret: authSecret.toString("base64url") });
        received.push({ headers: req.headers, message: JSON.parse(plain.toString()) });
      }
      res.writeHead(status).end();
    });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address() as AddressInfo;
  const realRequest = https.request;
  (https as { request: unknown }).request = (options: http.RequestOptions, callback: (res: http.IncomingMessage) => void) =>
    http.request({ ...options, protocol: "http:", hostname: "127.0.0.1", host: "127.0.0.1", port, agent: undefined }, callback);

  const target = (id: string) => ({
    id, endpoint: `https://push.example/${id}`,
    p256dh: receiver.getPublicKey().toString("base64url"), auth: authSecret.toString("base64url"),
  });

  delete process.env.VAPID_PUBLIC_KEY;
  assert.deepEqual((await deliver([target("fine")], buildMessages([lead]))).failed, ["fine"], "no keys: nothing is sent, nothing is deleted");

  const keys = generateVAPIDKeys();
  process.env.VAPID_PUBLIC_KEY = keys.publicKey;
  process.env.VAPID_PRIVATE_KEY = keys.privateKey;
  const report = await deliver(["fine", "gone", "broken"].map(target), buildMessages([lead]));
  assert.deepEqual(report, { ok: ["fine"], gone: ["gone"], failed: ["broken"] });
  assert.equal(received.length, 1);
  assert.deepEqual(received[0].message, buildMessages([lead])[0]);
  assert.equal(received[0].headers.urgency, "high");
  assert.match(String(received[0].headers.authorization), /^(vapid t=|WebPush )/);

  https.request = realRequest;
  server.close();
  console.log("push smoke: OK");
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
