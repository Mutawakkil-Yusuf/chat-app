// Self-contained check for the Function's Web Push crypto (no network).
// Verifies the VAPID JWT signature and that aes128gcm payloads produced by
// encryptPushPayload decrypt correctly with an independent RFC 8291 mirror.
// Run: npm run test:server
import assert from 'node:assert/strict'
import {
  createDecipheriv,
  createECDH,
  createHmac,
  createPublicKey,
  verify as cryptoVerify,
} from 'node:crypto'

const ecdh = createECDH('prime256v1')
ecdh.generateKeys()
process.env.VAPID_PUBLIC_KEY = ecdh.getPublicKey().toString('base64url')
process.env.VAPID_PRIVATE_KEY = ecdh.getPrivateKey().toString('base64url')

const { __webpush } = await import('./index.mjs')
const { buildVapidJwt, encryptPushPayload } = __webpush

// VAPID JWT: three parts, signature verifies against the public key.
const jwt = await buildVapidJwt('https://fcm.googleapis.com', 'mailto:test@example.com')
const parts = jwt.split('.')
assert.equal(parts.length, 3, 'JWT must have three parts')

const pubBytes = Buffer.from(process.env.VAPID_PUBLIC_KEY, 'base64url')
const publicKey = createPublicKey({
  key: {
    kty: 'EC',
    crv: 'P-256',
    x: pubBytes.subarray(1, 33).toString('base64url'),
    y: pubBytes.subarray(33, 65).toString('base64url'),
  },
  format: 'jwk',
})

function rawSignatureToDer(raw) {
  const encodePart = (part) => {
    let value = part
    while (value.length > 1 && value[0] === 0 && (value[1] & 0x80) === 0)
      value = value.subarray(1)
    if (value[0] & 0x80) value = Buffer.concat([Buffer.from([0]), value])
    return Buffer.concat([Buffer.from([0x02, value.length]), value])
  }
  const body = Buffer.concat([
    encodePart(raw.subarray(0, 32)),
    encodePart(raw.subarray(32, 64)),
  ])
  return Buffer.concat([Buffer.from([0x30, body.length]), body])
}

const signatureOk = cryptoVerify(
  'sha256',
  Buffer.from(`${parts[0]}.${parts[1]}`),
  publicKey,
  rawSignatureToDer(Buffer.from(parts[2], 'base64url')),
)
assert.equal(signatureOk, true, 'VAPID JWT signature must verify')
const claims = JSON.parse(Buffer.from(parts[1], 'base64url').toString())
assert.equal(claims.aud, 'https://fcm.googleapis.com')
assert.equal(claims.sub, 'mailto:test@example.com')

// aes128gcm round trip with a fresh subscriber keypair.
const subscriber = createECDH('prime256v1')
subscriber.generateKeys()
const subscriberPub = subscriber.getPublicKey()
const authSecret = Buffer.from(crypto.getRandomValues(new Uint8Array(16)))
const message = JSON.stringify({
  title: 'Ada',
  body: 'hello gist',
  url: '/chats/abc',
  tag: 'abc',
})

const body = Buffer.from(
  await encryptPushPayload(
    message,
    subscriberPub.toString('base64url'),
    authSecret.toString('base64url'),
  ),
)
const salt = body.subarray(0, 16)
assert.equal(body.readUInt32BE(16), 4096, 'record size must be 4096')
const keyLength = body[20]
assert.equal(keyLength, 65, 'ephemeral public key must be 65 bytes')
const serverPub = body.subarray(21, 21 + keyLength)
const ciphertext = body.subarray(21 + keyLength)

const hmac = (key, data) => createHmac('sha256', key).update(data).digest()
const shared = subscriber.computeSecret(serverPub)
const prkKey = hmac(authSecret, shared)
const lenUser = Buffer.alloc(4)
lenUser.writeUInt32BE(subscriberPub.length)
const lenServer = Buffer.alloc(4)
lenServer.writeUInt32BE(serverPub.length)
const context = Buffer.concat([
  Buffer.from('WebPushInfo\0'),
  lenUser,
  subscriberPub,
  lenServer,
  serverPub,
])
const ikm = hmac(prkKey, Buffer.concat([context, Buffer.from([1])]))
const prk = hmac(salt, ikm)
const cek = hmac(
  prk,
  Buffer.concat([Buffer.from('Content-Encoding: aes128gcm\0'), Buffer.from([1])]),
).subarray(0, 16)
const nonce = hmac(
  prk,
  Buffer.concat([Buffer.from('Content-Encoding: nonce\0'), Buffer.from([1])]),
).subarray(0, 12)

const decipher = createDecipheriv('aes-128-gcm', cek, nonce)
decipher.setAuthTag(ciphertext.subarray(ciphertext.length - 16))
const plaintext = Buffer.concat([
  decipher.update(ciphertext.subarray(0, ciphertext.length - 16)),
  decipher.final(),
])
assert.equal(plaintext[plaintext.length - 1], 2, 'final padding octet must be 0x02')
assert.equal(plaintext.subarray(0, plaintext.length - 1).toString(), message)

console.log('webpush.check: PASS (VAPID JWT signature + aes128gcm round trip)')
