import { beforeAll, describe, expect, test } from 'bun:test';
import {
  calcEcdhSharedKey,
  decrypt,
  decryptBasic,
  decryptCBC,
  decryptChaCha,
  decryptGCM,
  deriveSessionKey,
  encrypt,
  encryptBasic,
  encryptCBC,
  encryptChaCha,
  encryptGCM,
  generateEcdhKeyPair,
  generateKey,
  regionKeys,
} from '../src/index';
import { bytesToHex, concatBytes, hexToBytes } from '../src/index';

interface CryptoVectors {
  aesCbc: { metaKeyHex: string; plainHex: string; wireHex: string };
  aesGcm: { keyHex: string; plainHex: string; wireHex: string };
  chacha20Poly1305: { keyHex: string; plainHex: string; wireHex: string };
  basicXor: { keyHex: string; plainHex: string; wireHex: string };
  basicXorEmpty: { keyHex: string; plainHex: string; wireHex: string };
  ecdhHkdf: {
    clientPublicHex: string;
    serverPublicHex: string;
    serverPrivateHex: string;
    derivedKeyHex: string;
  };
}

describe('AeadHelper golden vectors (generated from Java Nebula.jar)', () => {
  let vectors: CryptoVectors;

  beforeAll(async () => {
    vectors = (await Bun.file(`${import.meta.dir}/fixtures/crypto-vectors.json`).json()) as CryptoVectors;
  });

  test('AES-CBC decrypts Java ciphertext and re-encrypts byte-exactly', () => {
    const metaKey = hexToBytes(vectors.aesCbc.metaKeyHex);
    const wire = hexToBytes(vectors.aesCbc.wireHex);
    const plain = hexToBytes(vectors.aesCbc.plainHex);

    expect(decryptCBC(wire, metaKey)).toEqual(plain);
    const iv = wire.subarray(0, 16);
    expect(encryptCBC(plain, metaKey, iv)).toEqual(wire);
  });

  test('AES-GCM decrypts Java ciphertext and re-encrypts byte-exactly', () => {
    const key = hexToBytes(vectors.aesGcm.keyHex);
    const wire = hexToBytes(vectors.aesGcm.wireHex);
    const plain = hexToBytes(vectors.aesGcm.plainHex);

    expect(decryptGCM(wire, key)).toEqual(plain);
    const iv = wire.subarray(0, 12);
    expect(encryptGCM(plain, key, iv)).toEqual(wire);
    expect(decrypt(wire, key, 0)).toEqual(plain);
  });

  test('ChaCha20-Poly1305 decrypts Java ciphertext and re-encrypts byte-exactly', () => {
    const key = hexToBytes(vectors.chacha20Poly1305.keyHex);
    const wire = hexToBytes(vectors.chacha20Poly1305.wireHex);
    const plain = hexToBytes(vectors.chacha20Poly1305.plainHex);

    expect(decryptChaCha(wire, key)).toEqual(plain);
    const iv = wire.subarray(0, 12);
    expect(encryptChaCha(plain, key, iv)).toEqual(wire);
    expect(decrypt(wire, key, 1)).toEqual(plain);
  });

  test('GCM rejects tampered ciphertext (AAD = IV enforced)', () => {
    const key = hexToBytes(vectors.aesGcm.keyHex);
    const wire = new Uint8Array(hexToBytes(vectors.aesGcm.wireHex));
    const last = wire.length - 1;
    wire[last] = (wire[last]! ^ 0xff) & 0xff;
    expect(() => decryptGCM(wire, key)).toThrow();
  });

  test('encryptBasic/decryptBasic match Java signed-byte rotation vectors', () => {
    for (const section of [vectors.basicXor, vectors.basicXorEmpty]) {
      const key = hexToBytes(section.keyHex);
      const plain = hexToBytes(section.plainHex);
      const wire = hexToBytes(section.wireHex);

      expect(encryptBasic(plain, key)).toEqual(wire);
      expect(decryptBasic(wire, key)).toEqual(plain);
    }
  });

  test('generateKey matches Java ECDH P-256 + HKDF-SHA256 output', () => {
    const { clientPublicHex, serverPublicHex, serverPrivateHex, derivedKeyHex } = vectors.ecdhHkdf;
    const clientPublic = hexToBytes(clientPublicHex);
    const serverPublic = hexToBytes(serverPublicHex);
    const serverPrivate = hexToBytes(serverPrivateHex);

    expect(bytesToHex(generateKey(clientPublic, serverPublic, serverPrivate))).toBe(derivedKeyHex);
  });

  test('generateEcdhKeyPair produces valid P-256 keys and symmetric shared secrets', () => {
    const client = generateEcdhKeyPair();
    const server = generateEcdhKeyPair();

    expect(client.publicKey.length).toBe(65);
    expect(client.publicKey[0]).toBe(0x04);
    expect(client.privateKey.length).toBe(32);

    const serverSideKey = generateKey(client.publicKey, server.publicKey, server.privateKey);
    const clientSideShared = calcEcdhSharedKey(server.publicKey, client.privateKey);
    const clientSideKey = deriveSessionKey(clientSideShared, client.publicKey, server.publicKey);

    expect(clientSideKey).toEqual(serverSideKey);
    expect(serverSideKey.length).toBe(32);
  });

  test('encrypt/decrypt dispatch both cipher methods', () => {
    const key = new Uint8Array(32).fill(7);
    const plain = new Uint8Array([1, 2, 3, 4, 5]);

    for (const method of [0, 1]) {
      const wire = encrypt(plain, key, method);
      expect(decrypt(wire, key, method)).toEqual(plain);
    }
  });

  test('CBC round-trips empty and mixed payloads', () => {
    const metaKey = regionKeys('global').metaKey;
    for (const plain of [new Uint8Array(0), concatBytes(new Uint8Array(16), new Uint8Array([255]))]) {
      const wire = encryptCBC(plain, metaKey);
      expect(decryptCBC(wire, metaKey)).toEqual(plain);
    }
  });
});
