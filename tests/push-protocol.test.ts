/**
 * Phase 4c 휴대폰 알림 — 프로토콜 시험(바깥 통신 없음).
 *
 * 이 컴퓨터 안의 HTTP 서버가 푸시 서비스 역할을 한다(이 시험에서만 허용 목록에 127.0.0.1 을 넣는다).
 * 1) 받은 본문을 브라우저 쪽 키로 풀어(RFC 8291 · RFC 8188 aes128gcm) 보낸 알림과 같은지 본다.
 * 2) Authorization 의 VAPID 서명(RFC 8292, ES256)을 공개 키로 확인하고 aud · sub · exp 를 본다.
 * 3) TTL 24시간 · Urgency high · Topic 헤더를 본다.
 */
import assert from "node:assert/strict";
import { createECDH, createDecipheriv, createPublicKey, hkdfSync, randomBytes, verify } from "node:crypto";
import { createServer, type IncomingMessage } from "node:http";
import type { AddressInfo } from "node:net";
import test from "node:test";
import { generateVAPIDKeys } from "web-push";
import { pushTopic, quotePushMessage } from "../src/lib/push/content";
import type { EndpointPolicy } from "../src/lib/push/endpoint";
import { PUSH_TTL_SECONDS, sendToDevices } from "../src/lib/push/send";

type Received = { headers: IncomingMessage["headers"]; body: Buffer; path: string };

const b64u = (s: string) => Buffer.from(s, "base64url");

/** RFC 8291: 받은 본문(aes128gcm)을 브라우저(구독) 쪽 개인 키와 auth 로 푼다 */
function decrypt(body: Buffer, uaPrivate: Buffer, uaPublic: Buffer, authSecret: Buffer): string {
  const salt = body.subarray(0, 16);
  const rs = body.readUInt32BE(16);
  const idlen = body[20];
  const asPublic = body.subarray(21, 21 + idlen);
  const ciphertext = body.subarray(21 + idlen);
  assert.equal(idlen, 65, "keyid 는 서버 임시 공개 키(65바이트)");
  assert.ok(rs >= 18);
  const ecdh = createECDH("prime256v1");
  ecdh.setPrivateKey(uaPrivate);
  const shared = ecdh.computeSecret(asPublic);
  const keyInfo = Buffer.concat([Buffer.from("WebPush: info\0"), uaPublic, asPublic]);
  const ikm = Buffer.from(hkdfSync("sha256", shared, authSecret, keyInfo, 32));
  const cek = Buffer.from(hkdfSync("sha256", ikm, salt, Buffer.from("Content-Encoding: aes128gcm\0"), 16));
  const nonce = Buffer.from(hkdfSync("sha256", ikm, salt, Buffer.from("Content-Encoding: nonce\0"), 12));
  const tag = ciphertext.subarray(ciphertext.length - 16);
  const decipher = createDecipheriv("aes-128-gcm", cek, nonce);
  decipher.setAuthTag(tag);
  const plain = Buffer.concat([decipher.update(ciphertext.subarray(0, ciphertext.length - 16)), decipher.final()]);
  // 마지막 레코드: 내용 + 0x02 + 0 채움
  let end = plain.length - 1;
  while (end >= 0 && plain[end] === 0) end--;
  assert.equal(plain[end], 2, "마지막 레코드 구분 바이트(0x02)");
  return plain.subarray(0, end).toString("utf8");
}

/** RFC 8292: Authorization: vapid t=<JWT>, k=<공개 키> */
function checkVapid(header: string, publicKey: string, audience: string, subject: string) {
  const m = header.match(/^vapid t=([A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+), k=([A-Za-z0-9_-]+)$/);
  assert.ok(m, `Authorization 모양: ${header.slice(0, 20)}…`);
  const [, jwt, k] = m;
  assert.equal(k, publicKey, "k 는 서버 공개 키");
  const [h, p, s] = jwt.split(".");
  assert.deepEqual(JSON.parse(b64u(h).toString()), { typ: "JWT", alg: "ES256" });
  const claims = JSON.parse(b64u(p).toString()) as { aud: string; exp: number; sub: string };
  assert.equal(claims.aud, audience);
  assert.equal(claims.sub, subject);
  const now = Math.floor(Date.now() / 1000);
  assert.ok(claims.exp > now && claims.exp <= now + 24 * 60 * 60, "exp 는 24시간 안");
  const pub = b64u(publicKey);
  const key = createPublicKey({
    key: { kty: "EC", crv: "P-256", x: pub.subarray(1, 33).toString("base64url"), y: pub.subarray(33, 65).toString("base64url") },
    format: "jwk",
  });
  assert.ok(verify("sha256", Buffer.from(`${h}.${p}`), { key, dsaEncoding: "ieee-p1363" }, b64u(s)), "ES256 서명이 맞아야 한다");
  // 다른 키로는 맞지 않아야 한다
  const other = b64u(generateVAPIDKeys().publicKey);
  const otherKey = createPublicKey({
    key: { kty: "EC", crv: "P-256", x: other.subarray(1, 33).toString("base64url"), y: other.subarray(33, 65).toString("base64url") },
    format: "jwk",
  });
  assert.equal(verify("sha256", Buffer.from(`${h}.${p}`), { key: otherKey, dsaEncoding: "ieee-p1363" }, b64u(s)), false);
}

test("가짜 푸시 서비스: 본문을 풀면 보낸 알림과 같고, VAPID 서명이 맞다", async (t) => {
  const received: Received[] = [];
  const server = createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on("data", (c: Buffer) => chunks.push(c));
    req.on("end", () => {
      received.push({ headers: req.headers, body: Buffer.concat(chunks), path: req.url ?? "" });
      res.statusCode = req.url?.endsWith("/gone") ? 410 : 201;
      res.end();
    });
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  t.after(() => server.close());
  const { port } = server.address() as AddressInfo;
  const origin = `http://127.0.0.1:${port}`;
  // 이 시험에서만: 127.0.0.1 · http 허용
  const policy: EndpointPolicy = { hosts: { "127.0.0.1": "fcm" }, suffixes: {}, allowHttp: true };

  // 브라우저(구독) 쪽 키
  const ua = createECDH("prime256v1");
  ua.generateKeys();
  const uaPublic = ua.getPublicKey();
  const authSecret = randomBytes(16);
  const vapid = generateVAPIDKeys();
  const subject = "https://wannabhomecare.com";

  const message = quotePushMessage(
    { id: "3f2b8a1c-9d4e-4f6a-8b7c-1d2e3f4a5b6c", service: "aircon", cleanType: null, sido: "서울", sigungu: "중구", area: "24평" },
    2,
  );
  const results = await sendToDevices(
    [
      { id: "ok", endpoint: `${origin}/push/abc`, p256dh: uaPublic.toString("base64url"), auth: authSecret.toString("base64url") },
      { id: "gone", endpoint: `${origin}/push/gone`, p256dh: uaPublic.toString("base64url"), auth: authSecret.toString("base64url") },
    ],
    message,
    { vapid: { subject, ...vapid }, policy, log: () => undefined },
  );
  assert.deepEqual(
    results.map((r) => [r.id, r.outcome, r.status]),
    [
      ["ok", "accepted", 201],
      ["gone", "gone", 410],
    ],
  );
  assert.equal(received.length, 2);
  const got = received.find((r) => r.path === "/push/abc")!;
  assert.equal(got.headers["content-encoding"], "aes128gcm");
  assert.equal(got.headers["content-type"], "application/octet-stream");
  assert.equal(got.headers.ttl, String(PUSH_TTL_SECONDS));
  assert.equal(got.headers.ttl, "86400");
  assert.equal(got.headers.urgency, "high");
  assert.equal(got.headers.topic, pushTopic(message.tag));
  checkVapid(String(got.headers.authorization), vapid.publicKey, origin, subject);

  const plain = decrypt(got.body, ua.getPrivateKey(), uaPublic, authSecret);
  assert.deepEqual(JSON.parse(plain), message);
  // 본문이 평문으로 지나가지 않는다
  assert.ok(!got.body.includes(Buffer.from("새 견적 문의")));
});
