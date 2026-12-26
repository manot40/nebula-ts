import { createCipheriv, createDecipheriv, createECDH, hkdfSync, randomBytes } from 'node:crypto';
import { asciiBytes, concatBytes } from './bytes';
import { getRegionKeys } from './config';

const CBC_IV_SIZE = 16;
const AEAD_IV_SIZE = 12;
const AEAD_TAG_SIZE = 16;

export interface EcdhKeyPair {
  publicKey: Uint8Array;
  privateKey: Uint8Array;
}

export interface RegionCryptoKeys {
  metaKey: Uint8Array;
  garbleKey: Uint8Array;
}

export function generateBytes(size: number): Uint8Array {
  return new Uint8Array(randomBytes(size));
}

export function regionKeys(region: string): RegionCryptoKeys {
  const keys = getRegionKeys(region);
  return {
    metaKey: asciiBytes(keys.serverMetaKey),
    garbleKey: asciiBytes(keys.serverGarbleKey),
  };
}

function aesCbcAlgorithm(key: Uint8Array): string {
  switch (key.length) {
    case 16:
      return 'aes-128-cbc';
    case 24:
      return 'aes-192-cbc';
    case 32:
      return 'aes-256-cbc';
    default:
      throw new Error(`Unsupported AES-CBC key length: ${key.length}`);
  }
}

function aesGcmAlgorithm(key: Uint8Array): string {
  switch (key.length) {
    case 16:
      return 'aes-128-gcm';
    case 24:
      return 'aes-192-gcm';
    case 32:
      return 'aes-256-gcm';
    default:
      throw new Error(`Unsupported AES-GCM key length: ${key.length}`);
  }
}

function checkIv(iv: Uint8Array, expectedSize: number): void {
  if (iv.length !== expectedSize) {
    throw new Error(`Invalid IV length: expected ${expectedSize}, got ${iv.length}`);
  }
}

// AES-CBC (PKCS#5/PKCS#7 padding via OpenSSL default)

export function encryptCBC(
  messageData: Uint8Array,
  metaKey: Uint8Array,
  iv: Uint8Array = generateBytes(CBC_IV_SIZE)
): Uint8Array {
  checkIv(iv, CBC_IV_SIZE);
  const cipher = createCipheriv(aesCbcAlgorithm(metaKey), metaKey, iv);
  return concatBytes(iv, cipher.update(messageData), cipher.final());
}

export function decryptCBC(messageData: Uint8Array, metaKey: Uint8Array): Uint8Array {
  if (messageData.length < CBC_IV_SIZE * 2) {
    throw new Error('Invalid AES-CBC payload');
  }
  const iv = messageData.subarray(0, CBC_IV_SIZE);
  const data = messageData.subarray(CBC_IV_SIZE);
  const decipher = createDecipheriv(aesCbcAlgorithm(metaKey), metaKey, iv);
  return concatBytes(decipher.update(data), decipher.final());
}

// AES-GCM (AAD = IV)

interface AeadCipher {
  update(data: Uint8Array): Uint8Array;
  final(): Uint8Array;
  setAAD(data: Uint8Array): unknown;
  getAuthTag(): Uint8Array;
}

interface AeadDecipher {
  update(data: Uint8Array): Uint8Array;
  final(): Uint8Array;
  setAAD(data: Uint8Array): unknown;
  setAuthTag(tag: Uint8Array): unknown;
}

export function encryptGCM(
  messageData: Uint8Array,
  key: Uint8Array,
  iv: Uint8Array = generateBytes(AEAD_IV_SIZE)
): Uint8Array {
  checkIv(iv, AEAD_IV_SIZE);
  const cipher = createCipheriv(aesGcmAlgorithm(key), key, iv) as unknown as AeadCipher;
  cipher.setAAD(iv);
  return concatBytes(iv, cipher.update(messageData), cipher.final(), new Uint8Array(cipher.getAuthTag()));
}

export function decryptGCM(messageData: Uint8Array, key: Uint8Array): Uint8Array {
  if (messageData.length < AEAD_IV_SIZE + AEAD_TAG_SIZE) {
    throw new Error('Invalid AES-GCM payload');
  }
  const iv = messageData.subarray(0, AEAD_IV_SIZE);
  const tag = messageData.subarray(messageData.length - AEAD_TAG_SIZE);
  const ciphertext = messageData.subarray(AEAD_IV_SIZE, messageData.length - AEAD_TAG_SIZE);

  const decipher = createDecipheriv(aesGcmAlgorithm(key), key, iv) as unknown as AeadDecipher;
  decipher.setAuthTag(tag);
  decipher.setAAD(iv);
  return concatBytes(decipher.update(ciphertext), decipher.final());
}

// ChaCha20-Poly1305 (RFC 8439, AAD = IV)
// Bun 1.5's node:crypto does not expose ChaCha20-Poly1305, so this is a
// faithful pure-TS RFC 8439 implementation validated against Java golden vectors.

function checkChaChaKey(key: Uint8Array): void {
  if (key.length !== 32) {
    throw new Error(`Unsupported ChaCha20 key length: ${key.length}`);
  }
}

function rotl32(value: number, shift: number): number {
  return ((value << shift) | (value >>> (32 - shift))) >>> 0;
}

function readLe32(bytes: Uint8Array, offset: number): number {
  return (
    (bytes[offset]! | (bytes[offset + 1]! << 8) | (bytes[offset + 2]! << 16) | (bytes[offset + 3]! << 24)) >>>
    0
  );
}

function writeLe32(bytes: Uint8Array, offset: number, value: number): void {
  bytes[offset] = value & 0xff;
  bytes[offset + 1] = (value >>> 8) & 0xff;
  bytes[offset + 2] = (value >>> 16) & 0xff;
  bytes[offset + 3] = (value >>> 24) & 0xff;
}

function quarterRound(state: Uint32Array, a: number, b: number, c: number, d: number): void {
  state[a] = (state[a]! + state[b]!) >>> 0;
  state[d] = rotl32((state[d]! ^ state[a]!) >>> 0, 16);

  state[c] = (state[c]! + state[d]!) >>> 0;
  state[b] = rotl32((state[b]! ^ state[c]!) >>> 0, 12);

  state[a] = (state[a]! + state[b]!) >>> 0;
  state[d] = rotl32((state[d]! ^ state[a]!) >>> 0, 8);

  state[c] = (state[c]! + state[d]!) >>> 0;
  state[b] = rotl32((state[b]! ^ state[c]!) >>> 0, 7);
}

function chacha20Block(key: Uint8Array, counter: number, nonce: Uint8Array): Uint8Array {
  const state = new Uint32Array(16);
  state[0] = 0x61707865;
  state[1] = 0x3320646e;
  state[2] = 0x79622d32;
  state[3] = 0x6b206574;

  for (let i = 0; i < 8; i++) {
    state[4 + i] = readLe32(key, i * 4);
  }
  state[12] = counter >>> 0;
  for (let i = 0; i < 3; i++) {
    state[13 + i] = readLe32(nonce, i * 4);
  }

  const working = new Uint32Array(state);
  for (let i = 0; i < 10; i++) {
    quarterRound(working, 0, 4, 8, 12);
    quarterRound(working, 1, 5, 9, 13);
    quarterRound(working, 2, 6, 10, 14);
    quarterRound(working, 3, 7, 11, 15);

    quarterRound(working, 0, 5, 10, 15);
    quarterRound(working, 1, 6, 11, 12);
    quarterRound(working, 2, 7, 8, 13);
    quarterRound(working, 3, 4, 9, 14);
  }

  const out = new Uint8Array(64);
  for (let i = 0; i < 16; i++) {
    writeLe32(out, i * 4, (working[i]! + state[i]!) >>> 0);
  }
  return out;
}

function chacha20Xor(
  key: Uint8Array,
  nonce: Uint8Array,
  initialCounter: number,
  input: Uint8Array
): Uint8Array {
  const output = new Uint8Array(input.length);
  let blockCounter = initialCounter >>> 0;

  for (let offset = 0; offset < input.length; offset += 64) {
    const block = chacha20Block(key, blockCounter, nonce);
    const length = Math.min(64, input.length - offset);
    for (let i = 0; i < length; i++) {
      output[offset + i] = input[offset + i]! ^ block[i]!;
    }
    blockCounter = (blockCounter + 1) >>> 0;
  }

  return output;
}

function bytesToBigIntLE(bytes: Uint8Array): bigint {
  let value = 0n;
  for (let i = bytes.length - 1; i >= 0; i--) {
    value = (value << 8n) | BigInt(bytes[i]!);
  }
  return value;
}

const POLY1305_PRIME = (1n << 130n) - 5n;
const MASK_128 = (1n << 128n) - 1n;

function poly1305Mac(key: Uint8Array, message: Uint8Array): Uint8Array {
  const rBytes = key.slice(0, 16);
  rBytes[3]! &= 15;
  rBytes[7]! &= 15;
  rBytes[11]! &= 15;
  rBytes[15]! &= 15;
  rBytes[4]! &= 252;
  rBytes[8]! &= 252;
  rBytes[12]! &= 252;

  const r = bytesToBigIntLE(rBytes);
  const s = bytesToBigIntLE(key.subarray(16, 32));

  let accumulator = 0n;
  for (let offset = 0; offset < message.length; offset += 16) {
    const chunk = message.subarray(offset, Math.min(offset + 16, message.length));
    const n = bytesToBigIntLE(chunk) + (1n << BigInt(8 * chunk.length));
    accumulator = ((accumulator + n) * r) % POLY1305_PRIME;
  }

  let tagValue = (accumulator + s) & MASK_128;
  const tag = new Uint8Array(16);
  for (let i = 0; i < 16; i++) {
    tag[i] = Number(tagValue & 0xffn);
    tagValue >>= 8n;
  }
  return tag;
}

function buildAeadMacInput(aad: Uint8Array, ciphertext: Uint8Array): Uint8Array {
  const aadPad = new Uint8Array((16 - (aad.length % 16)) % 16);
  const ciphertextPad = new Uint8Array((16 - (ciphertext.length % 16)) % 16);
  const lengths = new Uint8Array(16);
  const aadLength = BigInt(aad.length);
  const ciphertextLength = BigInt(ciphertext.length);
  for (let i = 0; i < 8; i++) {
    lengths[i] = Number((aadLength >> BigInt(8 * i)) & 0xffn);
    lengths[8 + i] = Number((ciphertextLength >> BigInt(8 * i)) & 0xffn);
  }
  return concatBytes(aad, aadPad, ciphertext, ciphertextPad, lengths);
}

function constantTimeEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) {
    return false;
  }
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a[i]! ^ b[i]!;
  }
  return diff === 0;
}

export function encryptChaCha(
  messageData: Uint8Array,
  key: Uint8Array,
  iv: Uint8Array = generateBytes(AEAD_IV_SIZE)
): Uint8Array {
  checkChaChaKey(key);
  checkIv(iv, AEAD_IV_SIZE);

  const polyKey = chacha20Block(key, 0, iv).subarray(0, 32);
  const ciphertext = chacha20Xor(key, iv, 1, messageData);
  const tag = poly1305Mac(polyKey, buildAeadMacInput(iv, ciphertext));
  return concatBytes(iv, ciphertext, tag);
}

export function decryptChaCha(messageData: Uint8Array, key: Uint8Array): Uint8Array {
  checkChaChaKey(key);
  if (messageData.length < AEAD_IV_SIZE + AEAD_TAG_SIZE) {
    throw new Error('Invalid ChaCha20-Poly1305 payload');
  }

  const iv = messageData.subarray(0, AEAD_IV_SIZE);
  const ciphertext = messageData.subarray(AEAD_IV_SIZE, messageData.length - AEAD_TAG_SIZE);
  const tag = messageData.subarray(messageData.length - AEAD_TAG_SIZE);

  const polyKey = chacha20Block(key, 0, iv).subarray(0, 32);
  const expectedTag = poly1305Mac(polyKey, buildAeadMacInput(iv, ciphertext));
  if (!constantTimeEqual(tag, expectedTag)) {
    throw new Error('Invalid ChaCha20-Poly1305 tag');
  }

  return chacha20Xor(key, iv, 1, ciphertext);
}

export function encrypt(data: Uint8Array, sessionKey: Uint8Array, method: number): Uint8Array {
  return method === 1 ? encryptChaCha(data, sessionKey) : encryptGCM(data, sessionKey);
}

export function decrypt(data: Uint8Array, sessionKey: Uint8Array, method: number): Uint8Array {
  return method === 1 ? decryptChaCha(data, sessionKey) : decryptGCM(data, sessionKey);
}

// Custom XOR obfuscation

export function encryptBasic(messageData: Uint8Array, key: Uint8Array): Uint8Array {
  if (key.length === 0) {
    throw new Error('encryptBasic key must not be empty');
  }
  const data = new Uint8Array(messageData);
  const lengthXor = data.length & 0xff;
  for (let i = 0; i < data.length; i++) {
    let b = (data[i]! ^ key[i % key.length]!) & 0xff;
    b = ((b << 1) | ((b >>> 7) & 1)) & 0xff;
    data[i] = (b ^ lengthXor) & 0xff;
  }
  return data;
}

export function decryptBasic(messageData: Uint8Array, key: Uint8Array): Uint8Array {
  if (key.length === 0) {
    throw new Error('decryptBasic key must not be empty');
  }
  const data = new Uint8Array(messageData);
  const lengthXor = data.length & 0xff;
  for (let i = 0; i < data.length; i++) {
    let b = (data[i]! ^ lengthXor) & 0xff;
    b = ((b >>> 1) | ((b << 7) & 0xff)) & 0xff;
    data[i] = (b ^ key[i % key.length]!) & 0xff;
  }
  return data;
}

// ECDH P-256 + HKDF-SHA256

function normalizePrivateKey(privateKey: Uint8Array): Uint8Array {
  let bytes = privateKey;
  if (bytes.length > 32) {
    bytes = bytes.subarray(bytes.length - 32);
  }
  if (bytes.length === 32) {
    return new Uint8Array(bytes);
  }
  if (bytes.length === 0) {
    throw new Error('Empty ECDH private key');
  }
  const out = new Uint8Array(32);
  out.set(bytes, 32 - bytes.length);
  return out;
}

export function generateEcdhKeyPair(): EcdhKeyPair {
  const ecdh = createECDH('prime256v1');
  ecdh.generateKeys();
  const publicKey = new Uint8Array(ecdh.getPublicKey(undefined, 'uncompressed'));
  const privateKey = normalizePrivateKey(new Uint8Array(ecdh.getPrivateKey()));
  return { publicKey, privateKey };
}

export function calcEcdhSharedKey(clientPublic: Uint8Array, serverPrivate: Uint8Array): Uint8Array {
  const ecdh = createECDH('prime256v1');
  ecdh.setPrivateKey(normalizePrivateKey(serverPrivate));
  return new Uint8Array(ecdh.computeSecret(clientPublic));
}

export function deriveSessionKey(
  sharedKey: Uint8Array,
  clientPublic: Uint8Array,
  serverPublic: Uint8Array
): Uint8Array {
  if (clientPublic.length < serverPublic.length) {
    throw new Error('Client public key is shorter than the server public key');
  }

  const info = new Uint8Array(serverPublic.length);
  for (let i = 0; i < info.length; i++) {
    const c = clientPublic[i]!;
    let s = serverPublic[i]!;
    s = c > s ? (s << 1) & 0xff : (s >>> 1) & 0x7f;
    info[i] = (s ^ c) & 0xff;
  }

  const ikm = new Uint8Array(32);
  const count = Math.min(sharedKey.length, 32);
  ikm.set(sharedKey.subarray(0, count), 32 - count);

  return new Uint8Array(hkdfSync('sha256', ikm, serverPublic, info, 32));
}

export function generateKey(
  clientPublic: Uint8Array,
  serverPublic: Uint8Array,
  serverPrivate: Uint8Array
): Uint8Array {
  const sharedKey = calcEcdhSharedKey(clientPublic, serverPrivate);
  return deriveSessionKey(sharedKey, clientPublic, serverPublic);
}
