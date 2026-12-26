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
