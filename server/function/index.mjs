// 2gist API on Neon Functions.
// Postgres over Neon's SQL HTTP endpoint, JWT verification with WebCrypto
// against the branch JWKS, live queries sealed with @neon/realtime/server.
// Authorization is enforced here, per endpoint, before any data access.
import { createRealtime, rawSql } from "@neon/realtime/server";

const ALLOWED_ORIGINS = [
  "http://localhost:4173",
  "http://localhost:5173",
  "http://127.0.0.1:4173",
  "http://127.0.0.1:5173",
  "https://2gist.vercel.app",
];
const DEFAULT_JWKS_URL =
  "https://ep-weathered-leaf-bhjtwu7z.neonauth.c-10.eu-central-1.aws.neon.tech/neondb/auth/.well-known/jwks.json";
const DEFAULT_ISSUER =
  "https://ep-weathered-leaf-bhjtwu7z.neonauth.c-10.eu-central-1.aws.neon.tech/neondb/auth";

const MSG_SELECT =
  "select m.id, m.conversation_id, m.sender_id, m.body, m.reply_to_id, m.edited_at, m.created_at, m.attachment_kind, m.attachment_key, m.attachment_size, " +
  "json_build_object('id', p.id, 'display_name', p.display_name, 'username', p.username, 'avatar_url', p.avatar_url) as sender, " +
  "coalesce((select json_agg(json_build_object('message_id', r.message_id, 'user_id', r.user_id, 'emoji', r.emoji)) from public.message_reactions r where r.message_id = m.id), '[]'::json) as message_reactions, " +
  "case when rm.id is null then null else json_build_object('id', rm.id, 'body', rm.body, 'sender_id', rm.sender_id, 'sender', json_build_object('id', rp.id, 'display_name', rp.display_name)) end as reply_to " +
  "from public.messages m " +
  "join public.profiles p on p.id = m.sender_id " +
  "left join public.messages rm on rm.id = m.reply_to_id " +
  "left join public.profiles rp on rp.id = rm.sender_id";

function dbNameFromUrl() {
  try {
    return new URL(process.env.DATABASE_URL).pathname.slice(1) || "neondb";
  } catch {
    return "neondb";
  }
}

const realtime = process.env.NEON_REALTIME_SECRET
  ? createRealtime({ secret: process.env.NEON_REALTIME_SECRET, db: dbNameFromUrl() })
  : null;

let jwksCache = null;

function sqlEndpoint() {
  const url = new URL(process.env.DATABASE_URL);
  const host = url.hostname.replace(/-pooler\./, ".");
  return "https://" + host + "/sql";
}

async function sql(query, params = []) {
  const res = await fetch(sqlEndpoint(), {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "Neon-Connection-String": process.env.DATABASE_URL,
    },
    body: JSON.stringify({ query, params }),
  });
  const data = await res.json().catch(() => null);
  if (!res.ok) {
    const hint = data && (data.message || data.error || res.statusText);
    throw new Error("database error: " + hint);
  }
  const rows = (data && data.rows) || [];
  const fields = (data && data.fields) || [];
  return rows.map((row) => {
    if (!Array.isArray(row)) return row;
    const obj = {};
    fields.forEach((field, i) => {
      obj[field.name] = row[i];
    });
    return obj;
  });
}

function b64urlToBytes(text) {
  const b64 = text.replace(/-/g, "+").replace(/_/g, "/");
  const padded = b64 + "=".repeat((4 - (b64.length % 4)) % 4);
  return Uint8Array.from(atob(padded), (c) => c.charCodeAt(0));
}

async function verifyToken(token) {
  const parts = token.split(".");
  if (parts.length !== 3) throw new Error("bad token");
  const header = JSON.parse(new TextDecoder().decode(b64urlToBytes(parts[0])));
  const jwksUrl = process.env.NEON_AUTH_JWKS_URL || DEFAULT_JWKS_URL;
  if (!jwksCache) {
    const res = await fetch(jwksUrl);
    if (!res.ok) throw new Error("jwks unavailable");
    jwksCache = await res.json();
  }
  const keys = jwksCache.keys || [];
  const jwk = keys.find((k) => k.kid === header.kid) || keys[0];
  if (!jwk) throw new Error("no signing key");
  const key = await crypto.subtle.importKey("jwk", jwk, { name: "Ed25519" }, false, ["verify"]);
  const valid = await crypto.subtle.verify(
    { name: "Ed25519" },
    key,
    b64urlToBytes(parts[2]),
    new TextEncoder().encode(parts[0] + "." + parts[1]),
  );
  if (!valid) throw new Error("bad signature");
  const payload = JSON.parse(new TextDecoder().decode(b64urlToBytes(parts[1])));
  const now = Math.floor(Date.now() / 1000);
  if (payload.exp && payload.exp < now) throw new Error("token expired");
  const issuer = process.env.NEON_AUTH_ISSUER || new URL(jwksUrl).origin;
  if (payload.iss && payload.iss !== issuer) throw new Error("bad issuer");
  return payload;
}

async function authUser(request) {
  const header = request.headers.get("authorization") || "";
  const queryToken = new URL(request.url).searchParams.get("token");
  const token = header.startsWith("Bearer ") ? header.slice(7) : queryToken;
  if (!token) return null;
  try {
    const payload = await verifyToken(token);
    const id = payload.sub || payload.id || payload.user_id;
    if (!id) return null;
    return {
      id,
      email: payload.email || null,
      name: payload.name || null,
      picture: payload.picture || payload.image || null,
    };
  } catch {
    return null;
  }
}

function json(request, body, status = 200) {
  const origin = request.headers.get("origin") || "";
  const headers = { "Content-Type": "application/json" };
  if (ALLOWED_ORIGINS.includes(origin)) {
    headers["Access-Control-Allow-Origin"] = origin;
    headers["Access-Control-Allow-Headers"] = "Authorization, Content-Type";
    headers["Access-Control-Allow-Methods"] = "GET, POST, PATCH, DELETE, OPTIONS";
  }
  return Response.json(body, { status, headers });
}

function err(request, status, message) {
  return json(request, { error: { message } }, status);
}

async function bodyJson(request) {
  return request.json().catch(() => ({}));
}

async function ensureProfile(user) {
  let rows = await sql("select * from public.profiles where id = $1::uuid", [user.id]);
  if (!rows[0]) {
    await sql("select public.create_profile_for_user($1::uuid, $2, $3, $4)", [
      user.id,
      user.email,
      user.name,
      user.picture,
    ]);
    rows = await sql("select * from public.profiles where id = $1::uuid", [user.id]);
  }
  return rows[0] || null;
}

async function isMember(conversationId, userId) {
  const rows = await sql("select public.is_member($1::uuid, $2::uuid) as ok", [
    conversationId,
    userId,
  ]);
  return rows[0] && rows[0].ok === true;
}

async function getMessageRow(id) {
  const rows = await sql(MSG_SELECT + " where m.id = $1::uuid", [id]);
  return rows[0] || null;
}

// ---------------------------------------------------------------------------
// Launch extras helpers: owner gate, DB-count rate limits, blocks, Web Push.
// ---------------------------------------------------------------------------

const OWNER_EMAIL = (process.env.OWNER_EMAIL || "mutawakkil280@gmail.com").toLowerCase();
const REPORT_REASONS = ["spam", "harassment", "threats", "sexual", "other"];
const REPORT_STATUSES = ["open", "reviewed", "actioned", "dismissed"];

function isOwner(user) {
  return !!user && typeof user.email === "string" && user.email.toLowerCase() === OWNER_EMAIL;
}

async function countWhere(query, params) {
  const rows = await sql(query, params);
  return rows[0] ? Number(rows[0].n || 0) : 0;
}

// Returns true when any check is at its limit. Counts run before the write.
async function rateLimited(checks) {
  for (const c of checks) {
    if ((await countWhere(c.query, c.params)) >= c.limit) return true;
  }
  return false;
}

const msgRateChecks = (userId) => [
  {
    query:
      "select count(*)::int as n from public.messages where sender_id = $1::uuid and created_at > now() - interval '1 minute'",
    params: [userId],
    limit: 30,
  },
  {
    query:
      "select count(*)::int as n from public.messages where sender_id = $1::uuid and created_at > now() - interval '1 hour'",
    params: [userId],
    limit: 300,
  },
];

const convRateCheck = (userId) => ({
  query:
    "select count(*)::int as n from public.conversations where created_by = $1::uuid and created_at > now() - interval '1 hour'",
  params: [userId],
  limit: 30,
});

async function isBlockedBetween(a, b) {
  const rows = await sql(
    "select exists (select 1 from public.blocks where (blocker_id = $1::uuid and blocked_id = $2::uuid) or (blocker_id = $2::uuid and blocked_id = $1::uuid)) as ok",
    [a, b],
  );
  return !!(rows[0] && rows[0].ok === true);
}

function bytesToB64url(bytes) {
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function concatBytes(...parts) {
  const total = parts.reduce((n, p) => n + p.length, 0);
  const out = new Uint8Array(total);
  let off = 0;
  for (const p of parts) {
    out.set(p, off);
    off += p.length;
  }
  return out;
}

async function hmacSha256(keyBytes, dataBytes) {
  const key = await crypto.subtle.importKey("raw", keyBytes, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return new Uint8Array(await crypto.subtle.sign("HMAC", key, dataBytes));
}

async function importVapidPrivateKey() {
  const pub = b64urlToBytes(process.env.VAPID_PUBLIC_KEY || "");
  const d = b64urlToBytes(process.env.VAPID_PRIVATE_KEY || "");
  if (pub.length !== 65 || d.length !== 32) return null;
  const jwk = {
    kty: "EC",
    crv: "P-256",
    x: bytesToB64url(pub.slice(1, 33)),
    y: bytesToB64url(pub.slice(33, 65)),
    d: bytesToB64url(d),
  };
  return crypto.subtle.importKey("jwk", jwk, { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"]);
}

async function buildVapidJwt(audience, subject) {
  const key = await importVapidPrivateKey();
  if (!key) return null;
  const now = Math.floor(Date.now() / 1000);
  const enc = new TextEncoder();
  const header = bytesToB64url(enc.encode(JSON.stringify({ typ: "JWT", alg: "ES256" })));
  const payload = bytesToB64url(
    enc.encode(JSON.stringify({ aud: audience, exp: now + 12 * 3600, sub: subject })),
  );
  const sig = new Uint8Array(
    await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, key, enc.encode(header + "." + payload)),
  );
  return header + "." + payload + "." + bytesToB64url(sig);
}

// RFC 8291 aes128gcm encryption, single record. Exported for offline tests.
async function encryptPushPayload(payloadText, userPubB64, userAuthB64) {
  const userPub = b64urlToBytes(userPubB64);
  const authSecret = b64urlToBytes(userAuthB64);
  const eph = await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, ["deriveBits"]);
  const responder = await crypto.subtle.importKey(
    "raw",
    userPub,
    { name: "ECDH", namedCurve: "P-256" },
    false,
    [],
  );
  const shared = new Uint8Array(
    await crypto.subtle.deriveBits({ name: "ECDH", public: responder }, eph.privateKey, 256),
  );
  const ephPub = new Uint8Array(await crypto.subtle.exportKey("raw", eph.publicKey));
  const prkKey = await hmacSha256(authSecret, shared);
  const lenU = new Uint8Array(4);
  new DataView(lenU.buffer).setUint32(0, userPub.length);
  const lenS = new Uint8Array(4);
  new DataView(lenS.buffer).setUint32(0, ephPub.length);
  const context = concatBytes(new TextEncoder().encode("WebPushInfo\0"), lenU, userPub, lenS, ephPub);
  const ikm = await hmacSha256(prkKey, concatBytes(context, new Uint8Array([1])));
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const prk = await hmacSha256(salt, ikm);
  const cek = (
    await hmacSha256(
      prk,
      concatBytes(new TextEncoder().encode("Content-Encoding: aes128gcm\0"), new Uint8Array([1])),
    )
  ).slice(0, 16);
  const nonce = (
    await hmacSha256(
      prk,
      concatBytes(new TextEncoder().encode("Content-Encoding: nonce\0"), new Uint8Array([1])),
    )
  ).slice(0, 12);
  const plain = concatBytes(new TextEncoder().encode(payloadText), new Uint8Array([2]));
  const aesKey = await crypto.subtle.importKey("raw", cek, { name: "AES-GCM" }, false, ["encrypt"]);
  const cipher = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv: nonce }, aesKey, plain));
  const recSize = new Uint8Array(4);
  new DataView(recSize.buffer).setUint32(0, 4096);
  return concatBytes(salt, recSize, new Uint8Array([ephPub.length]), ephPub, cipher);
}

async function sendPush(sub, payloadObj) {
  const subject = process.env.VAPID_SUBJECT || "mailto:" + OWNER_EMAIL;
  const audience = new URL(sub.endpoint).origin;
  const jwt = await buildVapidJwt(audience, subject);
  if (!jwt) return 0;
  const body = await encryptPushPayload(JSON.stringify(payloadObj), sub.p256dh, sub.auth);
  const res = await fetch(sub.endpoint, {
    method: "POST",
    headers: {
      Authorization: "vapid t=" + jwt + ", k=" + (process.env.VAPID_PUBLIC_KEY || ""),
      "Content-Encoding": "aes128gcm",
      "Content-Type": "application/json",
      TTL: "3600",
    },
    body,
  });
  if (res.status === 404 || res.status === 410) {
    await sql("delete from public.push_subscriptions where endpoint = $1", [sub.endpoint]).catch(() => {});
  }
  return res.status;
}

async function notifyConversation(conversationId, senderId, senderName, text) {
  if (!process.env.VAPID_PRIVATE_KEY || !process.env.VAPID_PUBLIC_KEY) return;
  try {
    const subs = await sql(
      "select ps.endpoint, ps.p256dh, ps.auth from public.push_subscriptions ps " +
        "join public.conversation_members cm on cm.user_id = ps.user_id " +
        "where cm.conversation_id = $1::uuid and cm.user_id <> $2::uuid",
      [conversationId, senderId],
    );
    const payload = {
      title: senderName || "2gist",
      body: (text || "").slice(0, 120),
      url: "/chats/" + conversationId,
      tag: conversationId,
    };
    await Promise.allSettled(subs.map((s) => sendPush(s, payload)));
  } catch {
    // Push is best effort. The message itself is already saved.
  }
}

export const __webpush = { encryptPushPayload, buildVapidJwt };

// ---------------------------------------------------------------------------
// Media storage: private Neon Object Storage bucket, proxied through here.
// Uploads are raw request bodies; downloads re-check conversation
// membership against the message that references the object.
// ---------------------------------------------------------------------------

const STORAGE = {
  endpoint: (process.env.STORAGE_ENDPOINT || "").replace(/\/$/, ""),
  region: process.env.STORAGE_REGION || "eu-central-1",
  bucket: process.env.STORAGE_BUCKET || "2gist-media",
  accessKey: process.env.STORAGE_ACCESS_KEY_ID || "",
  secretKey: process.env.STORAGE_SECRET_KEY || "",
};

function storageReady() {
  return Boolean(STORAGE.endpoint && STORAGE.accessKey && STORAGE.secretKey);
}

async function sha256Hex(bytes) {
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

async function hmacBytes(keyBytes, data) {
  const key = await crypto.subtle.importKey(
    "raw",
    keyBytes,
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const sig = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(data));
  return new Uint8Array(sig);
}

async function signStorageRequest(method, key, bodyBytes, contentType) {
  const now = new Date();
  const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, "");
  const dateStamp = amzDate.slice(0, 8);
  const payloadHash = bodyBytes ? await sha256Hex(bodyBytes) : "UNSIGNED-PAYLOAD";
  const headers = {
    host: new URL(STORAGE.endpoint).host,
    "x-amz-content-sha256": payloadHash,
    "x-amz-date": amzDate,
  };
  if (contentType) headers["content-type"] = contentType;
  const headerKeys = Object.keys(headers).sort();
  const canonicalHeaders = headerKeys.map((k) => `${k}:${headers[k]}\n`).join("");
  const signedHeaders = headerKeys.join(";");
  const canonicalRequest = [
    method,
    `/${STORAGE.bucket}/${key}`,
    "",
    canonicalHeaders,
    signedHeaders,
    payloadHash,
  ].join("\n");
  const scope = `${dateStamp}/${STORAGE.region}/s3/aws4_request`;
  const stringToSign = [
    "AWS4-HMAC-SHA256",
    amzDate,
    scope,
    await sha256Hex(new TextEncoder().encode(canonicalRequest)),
  ].join("\n");
  let signingKey = await hmacBytes(
    new TextEncoder().encode("AWS4" + STORAGE.secretKey),
    dateStamp,
  );
  signingKey = await hmacBytes(signingKey, STORAGE.region);
  signingKey = await hmacBytes(signingKey, "s3");
  signingKey = await hmacBytes(signingKey, "aws4_request");
  const signatureBytes = await hmacBytes(signingKey, stringToSign);
  const signature = Array.from(signatureBytes)
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
  return {
    ...headers,
    Authorization: `AWS4-HMAC-SHA256 Credential=${STORAGE.accessKey}/${scope}, SignedHeaders=${signedHeaders}, Signature=${signature}`,
  };
}

async function storagePut(key, bytes, contentType) {
  const res = await fetch(`${STORAGE.endpoint}/${STORAGE.bucket}/${key}`, {
    method: "PUT",
    headers: await signStorageRequest("PUT", key, bytes, contentType),
    body: bytes,
  });
  if (!res.ok) throw new Error(`storage put failed (${res.status})`);
}

async function storageGet(key) {
  const res = await fetch(`${STORAGE.endpoint}/${STORAGE.bucket}/${key}`, {
    method: "GET",
    headers: await signStorageRequest("GET", key, null, null),
  });
  if (!res.ok) return null;
  return { body: res.body, contentType: res.headers.get("content-type") };
}

export default {
  async fetch(request) {
    const url = new URL(request.url);
    const path = url.pathname;

    if (request.method === "OPTIONS") {
      const origin = request.headers.get("origin") || "";
      const headers = {};
      if (ALLOWED_ORIGINS.includes(origin)) {
        headers["Access-Control-Allow-Origin"] = origin;
        headers["Access-Control-Allow-Headers"] = "Authorization, Content-Type";
        headers["Access-Control-Allow-Methods"] = "GET, POST, PATCH, DELETE, OPTIONS";
      }
      return new Response(null, { status: 204, headers });
    }

    try {
      if (path === "/health") {
        let db = false;
        try {
          await sql("select 1 as x");
          db = true;
        } catch {
          db = false;
        }
        return json(request, { ok: true, service: "2gist-api", phase: "api-v6", db });
      }

      // Client error reports are accepted before sign-in so landing-page
      // crashes are captured too. Payloads are capped and hourly volume
      // is capped globally; excess reports are dropped with a 201.
      if (path === "/api/client-errors" && request.method === "POST") {
        const body = await bodyJson(request);
        const message = typeof body.message === "string" ? body.message.slice(0, 500) : "";
        if (!message) return err(request, 400, "message is required");
        const recent = await countWhere(
          "select count(*)::int as n from public.client_errors where created_at > now() - interval '1 hour'",
          [],
        );
        if (recent < 600) {
          let userId = null;
          try {
            const maybeUser = await authUser(request);
            if (maybeUser) userId = maybeUser.id;
          } catch {
            // Anonymous report. Fine.
          }
          await sql(
            "insert into public.client_errors (user_id, message, stack, url) values ($1::uuid, $2, $3, $4)",
            [
              userId,
              message,
              typeof body.stack === "string" ? body.stack.slice(0, 2000) : null,
              typeof body.url === "string" ? body.url.slice(0, 500) : null,
            ],
          );
        }
        return json(request, { ok: true }, 201);
      }

      const user = await authUser(request);
      if (!user) return err(request, 401, "Sign in required");
      await ensureProfile(user);

      if (path === "/api/events" && request.method === "GET") {
        const encoder = new TextEncoder();
        let timer = null;
        let cancelled = false;
        let inFlight = false;
        let lastSentAt = Date.now();
        let lastTypingHash = "";
        let lastPresenceHash = "";
        let lastReactionsHash = "";
        let tickCount = 0;
        const stream = new ReadableStream({
          start(controller) {
            const send = (payload) => {
              try {
                controller.enqueue(encoder.encode("data: " + JSON.stringify(payload) + "\n\n"));
                lastSentAt = Date.now();
              } catch {
                cancelled = true;
              }
            };
            const tick = async () => {
              if (cancelled || inFlight) return;
              inFlight = true;
              try {
                // Persisted data (messages, members, reactions) arrives via
                // sealed live queries. This stream only carries ephemeral
                // signals, so the tick stays cheap: typing + presence every
                // cycle, reactions (fallback hint) every third cycle.
                tickCount += 1;
                const typingRows = await sql(
                  "select ts.conversation_id, ts.user_id, ts.display_name from public.typing_signals ts " +
                    "join public.conversation_members cm on cm.conversation_id = ts.conversation_id and cm.user_id = $1::uuid " +
                    "where ts.user_id <> $1::uuid and ts.expires_at > now() order by ts.conversation_id, ts.display_name",
                  [user.id],
                );
                const typingHash = JSON.stringify(typingRows);
                if (typingHash !== lastTypingHash) {
                  lastTypingHash = typingHash;
                  const byConversation = {};
                  for (const row of typingRows) {
                    if (!byConversation[row.conversation_id]) byConversation[row.conversation_id] = [];
                    byConversation[row.conversation_id].push({
                      userId: row.user_id,
                      displayName: row.display_name,
                    });
                  }
                  send({ type: "typing", byConversation });
                }
                const presenceRows = await sql(
                  "select p.id, p.last_seen_at from public.profiles p where p.id = $1::uuid or exists (select 1 from public.conversation_members cm1 join public.conversation_members cm2 on cm1.conversation_id = cm2.conversation_id where cm1.user_id = $1::uuid and cm2.user_id = p.id)",
                  [user.id],
                );
                const presenceHash = JSON.stringify(presenceRows);
                if (presenceHash !== lastPresenceHash) {
                  lastPresenceHash = presenceHash;
                  send({ type: "presence", users: presenceRows });
                }
                if (tickCount % 3 === 0) {
                  const reactionRows = await sql(
                    "select r.message_id, r.user_id, r.emoji from public.message_reactions r " +
                      "join public.messages m on m.id = r.message_id " +
                      "join public.conversation_members cm on cm.conversation_id = m.conversation_id and cm.user_id = $1::uuid " +
                      "order by r.message_id, r.user_id, r.emoji limit 2000",
                    [user.id],
                  );
                  const reactionsHash = JSON.stringify(reactionRows);
                  if (reactionsHash !== lastReactionsHash) {
                    lastReactionsHash = reactionsHash;
                    send({ type: "reactions" });
                  }
                }
                if (Date.now() - lastSentAt > 15000) {
                  controller.enqueue(encoder.encode(": ping\n\n"));
                  lastSentAt = Date.now();
                }
              } catch {
                // Transient DB errors should not kill the stream.
              } finally {
                inFlight = false;
              }
            };
            send({ type: "ready" });
            void tick();
            timer = setInterval(() => void tick(), 2000);
          },
          cancel() {
            cancelled = true;
            if (timer) clearInterval(timer);
          },
        });
        const origin = request.headers.get("origin") || "";
        const headers = {
          "Content-Type": "text/event-stream",
          "Cache-Control": "no-cache, no-transform",
          Connection: "keep-alive",
        };
        if (ALLOWED_ORIGINS.includes(origin)) {
          headers["Access-Control-Allow-Origin"] = origin;
          headers["Access-Control-Allow-Headers"] = "Authorization, Content-Type";
        }
        return new Response(stream, { headers });
      }

      if (path === "/api/me" && request.method === "GET") {
        const profile = await ensureProfile(user);
        if (!profile) return err(request, 500, "Profile could not be loaded");
        return json(request, profile);
      }

      if (path === "/api/me/heartbeat" && request.method === "POST") {
        await sql("update public.profiles set last_seen_at = now() where id = $1::uuid", [user.id]);
        return json(request, { ok: true });
      }

      if (path === "/api/presence" && request.method === "GET") {
        const rows = await sql(
          "select p.id, p.last_seen_at from public.profiles p where p.id = $1::uuid or exists (select 1 from public.conversation_members cm1 join public.conversation_members cm2 on cm1.conversation_id = cm2.conversation_id where cm1.user_id = $1::uuid and cm2.user_id = p.id)",
          [user.id],
        );
        return json(request, { users: rows });
      }

      if (path === "/api/blocks" && request.method === "GET") {
        const rows = await sql(
          "select b.blocked_id, b.created_at, p.username, p.display_name, p.avatar_url " +
            "from public.blocks b join public.profiles p on p.id = b.blocked_id " +
            "where b.blocker_id = $1::uuid order by b.created_at desc",
          [user.id],
        );
        return json(request, { blocks: rows });
      }

      if (path === "/api/blocks" && request.method === "POST") {
        const body = await bodyJson(request);
        const targetId = typeof body.userId === "string" ? body.userId : "";
        if (!targetId || targetId === user.id) return err(request, 400, "Pick someone else to block");
        if (
          await rateLimited([
            {
              query:
                "select count(*)::int as n from public.blocks where blocker_id = $1::uuid and created_at > now() - interval '1 hour'",
              params: [user.id],
              limit: 30,
            },
          ])
        ) {
          return err(request, 429, "Slow down a moment");
        }
        await sql(
          "insert into public.blocks (blocker_id, blocked_id) values ($1::uuid, $2::uuid) on conflict do nothing",
          [user.id, targetId],
        );
        return json(request, { ok: true }, 201);
      }

      const unblockMatch = path.match(/^\/api\/blocks\/([^/]+)$/);
      if (unblockMatch && request.method === "DELETE") {
        await sql("delete from public.blocks where blocker_id = $1::uuid and blocked_id = $2::uuid", [
          user.id,
          unblockMatch[1],
        ]);
        return json(request, { ok: true });
      }

      if (path === "/api/reports" && request.method === "POST") {
        const body = await bodyJson(request);
        const targetType =
          body.targetType === "message" ? "message" : body.targetType === "user" ? "user" : null;
        const reason = typeof body.reason === "string" ? body.reason : "";
        if (!targetType) return err(request, 400, "targetType must be message or user");
        if (!REPORT_REASONS.includes(reason)) return err(request, 400, "Pick a reason");
        const note = typeof body.note === "string" ? body.note.slice(0, 500) : null;
        let messageId = null;
        let targetUserId = null;
        if (targetType === "message") {
          if (typeof body.messageId !== "string" || !body.messageId) {
            return err(request, 400, "messageId is required");
          }
          messageId = body.messageId;
          const rows = await sql("select sender_id from public.messages where id = $1::uuid", [messageId]);
          if (!rows[0]) return err(request, 404, "Message not found");
          targetUserId = rows[0].sender_id;
          if (targetUserId === user.id) return err(request, 400, "You cannot report your own message");
        } else {
          if (typeof body.userId !== "string" || !body.userId) return err(request, 400, "userId is required");
          targetUserId = body.userId;
          if (targetUserId === user.id) return err(request, 400, "You cannot report yourself");
          const rows = await sql("select 1 as x from public.profiles where id = $1::uuid", [targetUserId]);
          if (!rows[0]) return err(request, 404, "User not found");
        }
        if (
          await rateLimited([
            {
              query:
                "select count(*)::int as n from public.reports where reporter_id = $1::uuid and created_at > now() - interval '1 hour'",
              params: [user.id],
              limit: 10,
            },
          ])
        ) {
          return err(request, 429, "Slow down a moment");
        }
        const rows = await sql(
          "insert into public.reports (reporter_id, target_type, target_message_id, target_user_id, reason, note) " +
            "values ($1::uuid, $2, $3::uuid, $4::uuid, $5, $6) returning id",
          [user.id, targetType, messageId, targetUserId, reason, note],
        );
        return json(request, { id: rows[0].id }, 201);
      }

      if (path === "/api/reports" && request.method === "GET") {
        if (!isOwner(user)) return err(request, 403, "Only the owner can view reports");
        const rows = await sql(
          "select r.id, r.target_type, r.target_message_id, r.target_user_id, r.reason, r.note, r.status, r.created_at, " +
            "json_build_object('id', rp.id, 'display_name', rp.display_name) as reporter, " +
            "json_build_object('id', tp.id, 'display_name', tp.display_name) as target_user, " +
            "m.body as message_body from public.reports r " +
            "join public.profiles rp on rp.id = r.reporter_id " +
            "left join public.profiles tp on tp.id = r.target_user_id " +
            "left join public.messages m on m.id = r.target_message_id " +
            "order by case when r.status = 'open' then 0 else 1 end, r.created_at desc limit 100",
        );
        return json(request, { reports: rows });
      }

      const reportMatch = path.match(/^\/api\/reports\/([^/]+)$/);
      if (reportMatch && request.method === "PATCH") {
        if (!isOwner(user)) return err(request, 403, "Only the owner can update reports");
        const body = await bodyJson(request);
        const status = typeof body.status === "string" ? body.status : "";
        if (!REPORT_STATUSES.includes(status)) return err(request, 400, "Bad status");
        await sql("update public.reports set status = $2 where id = $1::uuid", [reportMatch[1], status]);
        return json(request, { ok: true });
      }

      if (path === "/api/push/subscribe" && request.method === "POST") {
        const body = await bodyJson(request);
        const endpoint = typeof body.endpoint === "string" ? body.endpoint.slice(0, 1000) : "";
        const p256dh =
          body.keys && typeof body.keys.p256dh === "string" ? body.keys.p256dh.slice(0, 200) : "";
        const auth = body.keys && typeof body.keys.auth === "string" ? body.keys.auth.slice(0, 100) : "";
        if (!endpoint.startsWith("https://") || !p256dh || !auth) {
          return err(request, 400, "Bad subscription");
        }
        await sql(
          "insert into public.push_subscriptions (user_id, endpoint, p256dh, auth, last_seen_at) " +
            "values ($1::uuid, $2, $3, $4, now()) " +
            "on conflict (endpoint) do update set user_id = excluded.user_id, p256dh = excluded.p256dh, auth = excluded.auth, last_seen_at = now()",
          [user.id, endpoint, p256dh, auth],
        );
        return json(request, { ok: true }, 201);
      }

      if (path === "/api/push/subscribe" && request.method === "DELETE") {
        const body = await bodyJson(request);
        const endpoint = typeof body.endpoint === "string" ? body.endpoint : "";
        if (endpoint) {
          await sql("delete from public.push_subscriptions where endpoint = $1 and user_id = $2::uuid", [
            endpoint,
            user.id,
          ]);
        }
        return json(request, { ok: true });
      }

      if (path === "/api/push/test" && request.method === "POST") {
        const subs = await sql(
          "select endpoint, p256dh, auth from public.push_subscriptions where user_id = $1::uuid",
          [user.id],
        );
        if (subs.length === 0) return err(request, 404, "No push subscription on this account yet");
        const payload = {
          title: "2gist",
          body: "Push notifications work. Come gist.",
          url: "/chats",
          tag: "push-test",
        };
        const results = await Promise.allSettled(subs.map((s) => sendPush(s, payload)));
        const sent = results.filter(
          (r) => r.status === "fulfilled" && r.value >= 200 && r.value < 300,
        ).length;
        return json(request, { ok: sent > 0, sent });
      }

      if (path === "/api/admin/export" && request.method === "GET") {
        if (!isOwner(user)) return err(request, 403, "Only the owner can export data");
        const dump = { exported_at: new Date().toISOString(), service: "2gist" };
        const tables = [
          "profiles",
          "conversations",
          "conversation_members",
          "messages",
          "message_reactions",
          "blocks",
          "reports",
        ];
        for (const t of tables) {
          dump[t] = await sql("select * from public." + t + " limit 100000");
        }
        dump.client_errors = await sql(
          "select id, user_id, message, url, created_at from public.client_errors order by created_at desc limit 500",
        );
        const origin = request.headers.get("origin") || "";
        const headers = {
          "Content-Type": "application/json",
          "Content-Disposition": 'attachment; filename="2gist-backup.json"',
        };
        if (ALLOWED_ORIGINS.includes(origin)) {
          headers["Access-Control-Allow-Origin"] = origin;
          headers["Access-Control-Allow-Headers"] = "Authorization, Content-Type";
        }
        return new Response(JSON.stringify(dump), { headers });
      }

      if (path === "/api/client-errors" && request.method === "GET") {
        if (!isOwner(user)) return err(request, 403, "Only the owner can view errors");
        const rows = await sql(
          "select e.id, e.user_id, e.message, e.stack, e.url, e.created_at, p.display_name as user_name " +
            "from public.client_errors e left join public.profiles p on p.id = e.user_id " +
            "order by e.created_at desc limit 50",
        );
        return json(request, { errors: rows });
      }

      if (path === "/api/profile" && request.method === "PATCH") {
        const body = await bodyJson(request);
        const sets = [];
        const params = [];
        const add = (column, value) => {
          params.push(value);
          sets.push(column + " = $" + params.length);
        };
        if (typeof body.displayName === "string") add("display_name", body.displayName.slice(0, 80));
        if (typeof body.username === "string") {
          if (!/^[a-zA-Z0-9_]{3,24}$/.test(body.username)) {
            return err(request, 400, "Usernames use 3 to 24 letters, numbers, or underscores");
          }
          add("username", body.username);
        }
        if (typeof body.avatarUrl === "string") add("avatar_url", body.avatarUrl.slice(0, 2000) || null);
        if (typeof body.bio === "string") add("bio", body.bio.slice(0, 280) || null);
        if (sets.length === 0) return err(request, 400, "Nothing to update");
        params.push(user.id);
        const rows = await sql(
          "update public.profiles set " + sets.join(", ") + " where id = $" + params.length + "::uuid returning *",
          params,
        );
        return json(request, rows[0]);
      }

      if (path === "/api/conversations" && request.method === "GET") {
        const rows = await sql("select * from public.get_my_conversations($1::uuid)", [user.id]);
        return json(request, { conversations: rows });
      }

      if (path === "/api/conversations/direct" && request.method === "POST") {
        const body = await bodyJson(request);
        if (!body.otherUserId) return err(request, 400, "otherUserId is required");
        if (body.otherUserId === user.id) return err(request, 400, "Pick someone else");
        if (await isBlockedBetween(user.id, body.otherUserId)) {
          return err(request, 403, "You can't message this person right now");
        }
        if (await rateLimited([convRateCheck(user.id)])) {
          return err(request, 429, "Slow down a moment");
        }
        const rows = await sql("select public.start_direct_conversation($1::uuid, $2::uuid) as id", [
          user.id,
          body.otherUserId,
        ]);
        return json(request, { id: rows[0].id }, 201);
      }

      if (path === "/api/conversations/group" && request.method === "POST") {
        const body = await bodyJson(request);
        const memberIds = Array.isArray(body.memberIds) ? body.memberIds : [];
        if (memberIds.length > 50) return err(request, 400, "Too many members");
        if (await rateLimited([convRateCheck(user.id)])) {
          return err(request, 429, "Slow down a moment");
        }
        const rows = await sql(
          "select public.create_group_conversation($1::uuid, $2, $3::uuid[]) as id",
          [user.id, typeof body.title === "string" ? body.title : null, memberIds],
        );
        return json(request, { id: rows[0].id }, 201);
      }

      if (path === "/api/live/seal" && request.method === "POST") {
        if (!realtime) return err(request, 503, "Realtime is not configured");
        const body = await bodyJson(request);
        const kind = body.kind;
        if (kind === "conversations") {
          const query = rawSql(
            "SELECT c.id, c.kind, c.title, c.last_message_at FROM public.conversations c INNER JOIN public.conversation_members cm ON cm.conversation_id = c.id WHERE cm.user_id = $1 ORDER BY c.last_message_at DESC",
            [user.id],
          );
          return json(request, await realtime.seal({ query }));
        }
        const conversationId = body.conversationId;
        if (typeof conversationId !== "string" || !conversationId) {
          return err(request, 400, "conversationId is required");
        }
        if (!(await isMember(conversationId, user.id))) {
          return err(request, 403, "You are not in this conversation");
        }
        const query =
          kind === "messages"
            ? rawSql(
                "SELECT m.id, m.conversation_id, m.sender_id, m.body, m.reply_to_id, m.edited_at, m.created_at, coalesce((SELECT json_agg(json_build_object('message_id', r.message_id, 'user_id', r.user_id, 'emoji', r.emoji) ORDER BY r.created_at, r.user_id, r.emoji) FROM public.message_reactions r WHERE r.message_id = m.id), '[]'::json) AS reactions FROM public.messages m INNER JOIN public.conversation_members cm ON cm.conversation_id = m.conversation_id WHERE cm.user_id = $1 AND m.conversation_id = $2 AND NOT EXISTS (SELECT 1 FROM public.blocks b WHERE b.blocker_id = $1 AND b.blocked_id = m.sender_id) ORDER BY m.created_at DESC LIMIT 50",
                [user.id, conversationId],
              )
            : kind === "members"
              ? rawSql(
                  "SELECT cm.user_id, cm.conversation_id, cm.role, cm.last_read_at FROM public.conversation_members cm WHERE cm.conversation_id = $1 AND EXISTS (SELECT 1 FROM public.conversation_members mine WHERE mine.conversation_id = cm.conversation_id AND mine.user_id = $2)",
                  [conversationId, user.id],
                )
              : null;
        if (!query) return err(request, 400, "kind must be messages, members, or conversations");
        return json(request, await realtime.seal({ query }));
      }

      const mediaMatch = path.match(/^\/api\/media\/(.+)$/);
      if (mediaMatch && request.method === "GET") {
        if (!storageReady()) return err(request, 503, "Media storage is not configured");
        const key = decodeURIComponent(mediaMatch[1]);
        const rows = await sql(
          "select conversation_id from public.messages where attachment_key = $1 limit 1",
          [key],
        );
        if (!rows[0]) return err(request, 404, "Media not found");
        if (!(await isMember(rows[0].conversation_id, user.id))) {
          return err(request, 403, "You are not in this conversation");
        }
        const object = await storageGet(key);
        if (!object) return err(request, 404, "Media not found");
        const origin = request.headers.get("origin") || "";
        const headers = {
          "Content-Type": object.contentType || "application/octet-stream",
          "Cache-Control": "private, max-age=3600",
        };
        if (ALLOWED_ORIGINS.includes(origin)) {
          headers["Access-Control-Allow-Origin"] = origin;
          headers["Access-Control-Allow-Headers"] = "Authorization, Content-Type";
        }
        return new Response(object.body, { headers });
      }

      const memberMatch = path.match(/^\/api\/conversations\/([^/]+)\/members\/([^/]+)$/);
      if (memberMatch && request.method === "DELETE") {
        const conversationId = memberMatch[1];
        const targetUserId = memberMatch[2];
        if (!(await isMember(conversationId, user.id))) {
          return err(request, 403, "You are not in this conversation");
        }
        const targetRows = await sql(
          "select role from public.conversation_members where conversation_id = $1::uuid and user_id = $2::uuid",
          [conversationId, targetUserId],
        );
        if (!targetRows[0]) return err(request, 404, "Member not found");
        const isSelf = targetUserId === user.id;
        if (!isSelf) {
          const ownerRows = await sql("select public.is_conversation_owner($1::uuid, $2::uuid) as ok", [
            conversationId,
            user.id,
          ]);
          if (!(ownerRows[0] && ownerRows[0].ok === true)) {
            return err(request, 403, "Only the group owner can remove members");
          }
        } else if (targetRows[0].role === "owner") {
          const countRows = await sql(
            "select count(*)::int as n from public.conversation_members where conversation_id = $1::uuid",
            [conversationId],
          );
          if (Number(countRows[0]?.n || 0) > 1) {
            return err(request, 400, "Transfer ownership before leaving this group");
          }
        }
        await sql("delete from public.conversation_members where conversation_id = $1::uuid and user_id = $2::uuid", [
          conversationId,
          targetUserId,
        ]);
        if (isSelf) {
          const remaining = await sql(
            "select count(*)::int as n from public.conversation_members where conversation_id = $1::uuid",
            [conversationId],
          );
          if (Number(remaining[0]?.n || 0) === 0) {
            await sql("delete from public.conversations where id = $1::uuid", [conversationId]);
          }
        }
        return json(request, { ok: true });
      }

      const convMatch = path.match(/^\/api\/conversations\/([^/]+)\/(messages|members|read|typing|meta|media)$/);
      if (convMatch) {
        const conversationId = convMatch[1];
        const part = convMatch[2];
        if (!(await isMember(conversationId, user.id))) {
          return err(request, 403, "You are not in this conversation");
        }
        if (part === "members" && request.method === "GET") {
          const rows = await sql(
            "select cm.user_id, cm.role, cm.last_read_at, " +
              "json_build_object('id', p.id, 'username', p.username, 'display_name', p.display_name, 'avatar_url', p.avatar_url, 'last_seen_at', p.last_seen_at) as profile " +
              "from public.conversation_members cm join public.profiles p on p.id = cm.user_id " +
              "where cm.conversation_id = $1::uuid order by cm.joined_at",
            [conversationId],
          );
          return json(request, { members: rows });
        }
        if (part === "read" && request.method === "POST") {
          await sql(
            "update public.conversation_members set last_read_at = now() where conversation_id = $1::uuid and user_id = $2::uuid",
            [conversationId, user.id],
          );
          return json(request, { ok: true });
        }
        if (part === "meta" && request.method === "PATCH") {
          const body = await bodyJson(request);
          const convRows = await sql("select kind from public.conversations where id = $1::uuid", [
            conversationId,
          ]);
          if (!convRows[0] || convRows[0].kind !== "group") {
            return err(request, 400, "Only groups have editable settings");
          }
          const ownerRows = await sql("select public.is_conversation_owner($1::uuid, $2::uuid) as ok", [
            conversationId,
            user.id,
          ]);
          if (!(ownerRows[0] && ownerRows[0].ok === true)) {
            return err(request, 403, "Only the group owner can change this");
          }
          let updated = false;
          if (typeof body.title === "string") {
            const title = body.title.trim();
            if (!title || title.length > 80) {
              return err(request, 400, "Title must be 1 to 80 characters");
            }
            await sql("update public.conversations set title = $2 where id = $1::uuid", [
              conversationId,
              title,
            ]);
            updated = true;
          }
          if (typeof body.ownerId === "string" && body.ownerId && body.ownerId !== user.id) {
            const memberRows = await sql(
              "select 1 as x from public.conversation_members where conversation_id = $1::uuid and user_id = $2::uuid",
              [conversationId, body.ownerId],
            );
            if (!memberRows[0]) return err(request, 400, "The new owner must be in this group");
            await sql(
              "update public.conversation_members set role = 'member' where conversation_id = $1::uuid and user_id = $2::uuid",
              [conversationId, user.id],
            );
            await sql(
              "update public.conversation_members set role = 'owner' where conversation_id = $1::uuid and user_id = $2::uuid",
              [conversationId, body.ownerId],
            );
            updated = true;
          }
          if (!updated) return err(request, 400, "Nothing to update");
          return json(request, { ok: true });
        }
        if (part === "members" && request.method === "POST") {
          const body = await bodyJson(request);
          const targetUserId = typeof body.userId === "string" ? body.userId : "";
          if (!targetUserId) return err(request, 400, "userId is required");
          const ownerRows = await sql("select public.is_conversation_owner($1::uuid, $2::uuid) as ok", [
            conversationId,
            user.id,
          ]);
          if (!(ownerRows[0] && ownerRows[0].ok === true)) {
            return err(request, 403, "Only the group owner can add members");
          }
          const profileRows = await sql("select 1 as x from public.profiles where id = $1::uuid", [
            targetUserId,
          ]);
          if (!profileRows[0]) return err(request, 404, "User not found");
          const countRows = await sql(
            "select count(*)::int as n from public.conversation_members where conversation_id = $1::uuid",
            [conversationId],
          );
          if (Number(countRows[0]?.n || 0) >= 100) return err(request, 400, "This group is full");
          const inserted = await sql(
            "insert into public.conversation_members (conversation_id, user_id) values ($1::uuid, $2::uuid) on conflict do nothing returning user_id",
            [conversationId, targetUserId],
          );
          return json(request, { ok: true, alreadyMember: !inserted[0] }, inserted[0] ? 201 : 200);
        }
        if (part === "media" && request.method === "POST") {
          if (!storageReady()) return err(request, 503, "Media storage is not configured");
          const kind = url.searchParams.get("kind") === "audio" ? "audio" : "image";
          const contentType = (request.headers.get("content-type") || "")
            .split(";")[0]
            .trim()
            .toLowerCase();
          const allowed =
            kind === "image"
              ? ["image/jpeg", "image/png", "image/webp", "image/gif"]
              : [
                  "audio/webm",
                  "audio/mp4",
                  "audio/ogg",
                  "audio/mpeg",
                  "audio/aac",
                  "audio/wav",
                  "audio/x-wav",
                  "audio/wave",
                ];
          if (!allowed.includes(contentType)) {
            return err(request, 400, "Unsupported media type");
          }
          const maxBytes = kind === "image" ? 8 * 1024 * 1024 : 16 * 1024 * 1024;
          const bytes = new Uint8Array(await request.arrayBuffer());
          if (bytes.length === 0) return err(request, 400, "Empty file");
          if (bytes.length > maxBytes) return err(request, 413, "That file is too large");
          const recentMedia = await countWhere(
            "select count(*)::int as n from public.messages where sender_id = $1::uuid and attachment_key is not null and created_at > now() - interval '1 hour'",
            [user.id],
          );
          if (recentMedia >= 60) return err(request, 429, "Slow down a moment");
          const ext = contentType
            .split("/")[1]
            .replace("jpeg", "jpg")
            .replace("x-wav", "wav")
            .replace("wave", "wav")
            .split("+")[0];
          const key = `${conversationId}/${crypto.randomUUID()}.${ext}`;
          await storagePut(key, bytes, contentType);
          return json(request, { key, kind, size: bytes.length }, 201);
        }
        if (part === "typing" && request.method === "POST") {
          const body = await bodyJson(request);
          const displayName = typeof body.displayName === "string" ? body.displayName.slice(0, 80) : "";
          if (!displayName) return err(request, 400, "displayName is required");
          await sql(
            "insert into public.typing_signals (conversation_id, user_id, display_name, expires_at, updated_at) values ($1::uuid, $2::uuid, $3, now() + interval '6 seconds', now()) on conflict (conversation_id, user_id) do update set display_name = excluded.display_name, expires_at = excluded.expires_at, updated_at = now()",
            [conversationId, user.id, displayName],
          );
          return json(request, { ok: true });
        }
        if (part === "typing" && request.method === "GET") {
          const rows = await sql(
            "select user_id, display_name from public.typing_signals where conversation_id = $1::uuid and user_id <> $2::uuid and expires_at > now()",
            [conversationId, user.id],
          );
          return json(request, { typing: rows });
        }
        if (part === "messages" && request.method === "GET") {
          const before = url.searchParams.get("before");
          const limit = Math.min(50, Math.max(1, Number.parseInt(url.searchParams.get("limit") || "30", 10) || 30));
          const rows = await sql(
            MSG_SELECT +
              " where m.conversation_id = $1::uuid and ($2::timestamptz is null or m.created_at < $2::timestamptz) " +
              "and not exists (select 1 from public.blocks b where b.blocker_id = $4::uuid and b.blocked_id = m.sender_id) " +
              "order by m.created_at desc limit $3::int",
            [conversationId, before, limit, user.id],
          );
          return json(request, { messages: rows });
        }
        if (part === "messages" && request.method === "POST") {
          const body = await bodyJson(request);
          const text = typeof body.body === "string" ? body.body.trim() : "";
          const attachmentKey = typeof body.attachmentKey === "string" ? body.attachmentKey : null;
          const attachmentKind =
            body.attachmentKind === "image" || body.attachmentKind === "audio"
              ? body.attachmentKind
              : null;
          if (attachmentKey && !attachmentKind) {
            return err(request, 400, "attachmentKind is required");
          }
          if (!attachmentKey && !text) {
            return err(request, 400, "Message must have text or an attachment");
          }
          if (text.length > 4000) {
            return err(request, 400, "Message must be 1 to 4000 characters");
          }
          if (attachmentKey && !attachmentKey.startsWith(conversationId + "/")) {
            return err(request, 400, "Attachment does not belong to this conversation");
          }
          if (await rateLimited(msgRateChecks(user.id))) {
            return err(request, 429, "You are sending too fast. Wait a moment.");
          }
          const convRows = await sql("select kind from public.conversations where id = $1::uuid", [
            conversationId,
          ]);
          if (convRows[0] && convRows[0].kind === "direct") {
            const otherRows = await sql(
              "select cm.user_id from public.conversation_members cm where cm.conversation_id = $1::uuid and cm.user_id <> $2::uuid limit 1",
              [conversationId, user.id],
            );
            if (otherRows[0] && (await isBlockedBetween(user.id, otherRows[0].user_id))) {
              return err(request, 403, "You can't message this person right now");
            }
          }
          const replyToId = body.replyToId || null;
          const rows = await sql(
            "insert into public.messages (conversation_id, sender_id, body, reply_to_id, attachment_key, attachment_kind) " +
              "select $1::uuid, $2::uuid, $3, $4::uuid, $5, $6 " +
              "where public.is_member($1::uuid, $2::uuid) and ($4::uuid is null or exists (select 1 from public.messages rm where rm.id = $4::uuid and rm.conversation_id = $1::uuid)) " +
              "returning id",
            [conversationId, user.id, text, replyToId, attachmentKey, attachmentKind],
          );
          if (!rows[0]) return err(request, 403, "You are not in this conversation");
          const message = await getMessageRow(rows[0].id);
          void notifyConversation(
            conversationId,
            user.id,
            message && message.sender ? message.sender.display_name : null,
            text || (attachmentKind === "audio" ? "Sent a voice message" : "Sent a photo"),
          );
          return json(request, { message }, 201);
        }
        return err(request, 405, "Method not allowed");
      }

      const msgMatch = path.match(/^\/api\/messages\/([^/]+)(\/reactions)?$/);
      if (msgMatch) {
        const messageId = msgMatch[1];
        const existing = await sql("select sender_id from public.messages where id = $1::uuid", [messageId]);
        if (!existing[0]) return err(request, 404, "Message not found");
        if (msgMatch[2] && request.method === "POST") {
          const body = await bodyJson(request);
          const emoji = typeof body.emoji === "string" ? body.emoji : "";
          if (!emoji || emoji.length > 16) return err(request, 400, "emoji is required");
          if (
            await rateLimited([
              {
                query:
                  "select count(*)::int as n from public.message_reactions where user_id = $1::uuid and created_at > now() - interval '1 minute'",
                params: [user.id],
                limit: 60,
              },
            ])
          ) {
            return err(request, 429, "You are reacting too fast. Wait a moment.");
          }
          const memberRows = await sql("select public.is_message_member($1::uuid, $2::uuid) as ok", [
            messageId,
            user.id,
          ]);
          if (!(memberRows[0] && memberRows[0].ok === true)) return err(request, 403, "You are not in this conversation");
          const mine = await sql(
            "select 1 as x from public.message_reactions where message_id = $1::uuid and user_id = $2::uuid and emoji = $3",
            [messageId, user.id, emoji],
          );
          if (mine[0]) {
            await sql("delete from public.message_reactions where message_id = $1::uuid and user_id = $2::uuid and emoji = $3", [
              messageId,
              user.id,
              emoji,
            ]);
          } else {
            await sql("insert into public.message_reactions (message_id, user_id, emoji) values ($1::uuid, $2::uuid, $3)", [
              messageId,
              user.id,
              emoji,
            ]);
          }
          const reactions = await sql(
            "select json_agg(json_build_object('message_id', r.message_id, 'user_id', r.user_id, 'emoji', r.emoji)) as reactions from public.message_reactions r where r.message_id = $1::uuid",
            [messageId],
          );
          return json(request, { reactions: (reactions[0] && reactions[0].reactions) || [] });
        }
        if (existing[0].sender_id !== user.id) return err(request, 403, "Only your own messages can change");
        if (request.method === "PATCH") {
          const body = await bodyJson(request);
          const text = typeof body.body === "string" ? body.body.trim() : "";
          if (!text || text.length > 4000) return err(request, 400, "Message must be 1 to 4000 characters");
          await sql("update public.messages set body = $3, edited_at = now() where id = $1::uuid and sender_id = $2::uuid", [
            messageId,
            user.id,
            text,
          ]);
          return json(request, { message: await getMessageRow(messageId) });
        }
        if (request.method === "DELETE") {
          await sql("delete from public.messages where id = $1::uuid and sender_id = $2::uuid", [messageId, user.id]);
          return json(request, { ok: true });
        }
        return err(request, 405, "Method not allowed");
      }

      if (path === "/api/search/users" && request.method === "GET") {
        const q = (url.searchParams.get("q") || "").trim();
        if (q.length < 2) return json(request, { users: [] });
        const like = "%" + q + "%";
        const rows = await sql(
          "select id, username, display_name, avatar_url, last_seen_at from public.profiles " +
            "where id <> $1::uuid and (display_name ilike $2 or username ilike $2) " +
            "and not exists (select 1 from public.blocks b where (b.blocker_id = $1::uuid and b.blocked_id = profiles.id) or (b.blocker_id = profiles.id and b.blocked_id = $1::uuid)) " +
            "order by display_name limit 20",
          [user.id, like],
        );
        return json(request, { users: rows });
      }

      if (path === "/api/search/messages" && request.method === "GET") {
        const q = (url.searchParams.get("q") || "").trim();
        if (q.length < 2) return json(request, { messages: [] });
        const rows = await sql(
          "select m.id, m.conversation_id, m.body, m.created_at, " +
            "json_build_object('id', p.id, 'display_name', p.display_name) as sender " +
            "from public.messages m " +
            "join public.profiles p on p.id = m.sender_id " +
            "join public.conversation_members cm on cm.conversation_id = m.conversation_id and cm.user_id = $2::uuid " +
            "where to_tsvector('simple', m.body) @@ plainto_tsquery('simple', $1::text) " +
            "and not exists (select 1 from public.blocks b where b.blocker_id = $2::uuid and b.blocked_id = m.sender_id) " +
            "order by m.created_at desc limit 30",
          [q, user.id],
        );
        return json(request, { messages: rows });
      }

      return err(request, 404, "Not found");
    } catch (error) {
      return err(request, 500, String(error && error.message ? error.message : error).slice(0, 300));
    }
  },
};
