import { mkdir, readdir, stat, unlink } from 'node:fs/promises';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';

/**
 * Offline, read-only extractor for an installed Stella Sora client. Zero deps (Bun).
 * Run with no arguments for usage.
 *
 * ARCX v0x66: 24-byte header, XOR+LZ4 entry index, then LZ4+XXTEA entries keyed by xxh64(lowercase path).
 */

const utf8Decoder = new TextDecoder('utf-8');
const latin1Decoder = new TextDecoder('iso-8859-1');
const utf8Encoder = new TextEncoder();

const INDEX_KEY = utf8Encoder.encode('&^^%#$#_$!@![]<_>?GHBFR_7481SDR_');
const TEXT_KEY = hexToUint32Array('a921a467c7d7df396e60909c31225bd2');
const ARCX_MAGIC = 0x5241421a;
const ARCX_VERSION = 0x66;
const TABLE_MAGIC = 234324;
const UNLUAC_CONCURRENCY = 8;

const VALID_OPTIONS = new Set(['--client', '--out', '--compare', '--unluac']);
const LANGS = ['en_US', 'ja_JP', 'ko_KR', 'zh_CN', 'zh_TW'] as const;

const USAGE = `Usage: bun client-extract.ts <command> [options]
  Client folder: --client DIR, else NEBULA_CLIENT_DIR, else detected from the game's Player.log

  info                                Client/data versions and entry counts
  tables <Name...|all> --out DIR      Decode bin tables to JSON
  tables <Name...|all> --compare DIR  Report differences from existing JSON (writes nothing)
  text <lang/Table...|all> --out DIR  Export language JSON, e.g. en_US/Item
  lua-find <regex>                    List scripts whose path or string constants match (ignores case)
  lua <path-regex> --out DIR [--unluac JAR_OR_CLASSES_DIR]
                                      Export scripts as .lua with --unluac (requires JDK), otherwise as .luac bytecode`;

class Fail extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'Fail';
  }
}

interface Float32Value {
  readonly __float32: number;
}

type JsonValue = string | boolean | bigint | Float32Value | JsonValue[] | JsonObject;
type JsonObject = Map<string, JsonValue>;

interface Field {
  readonly name: string;
  readonly type: number;
  readonly repeated: boolean;
  readonly message: string | null;
}

type Schema = Map<string, Map<number, Field>>;

interface ArcxEntry {
  readonly offset: number;
  readonly outSize: number;
  readonly inSize: number;
}

class ArcxArchive {
  private readonly raw: Uint8Array;
  private readonly entries: Map<bigint, ArcxEntry>;
  private readonly cache = new Map<bigint, Uint8Array>();

  constructor(raw: Uint8Array, entries: Map<bigint, ArcxEntry>) {
    this.raw = raw;
    this.entries = entries;
  }

  get size(): number {
    return this.entries.size;
  }

  has(hash: bigint): boolean {
    return this.entries.has(hash);
  }

  get(hash: bigint): Uint8Array | undefined {
    const cached = this.cache.get(hash);
    if (cached !== undefined) return cached;
    const entry = this.entries.get(hash);
    if (entry === undefined) return undefined;
    const decrypted = xxtea(lz4(this.raw, entry.offset, entry.inSize, entry.outSize));
    this.cache.set(hash, decrypted);
    return decrypted;
  }

  *values(): IterableIterator<Uint8Array> {
    for (const hash of this.entries.keys()) {
      const value = this.get(hash);
      if (value !== undefined) yield value;
    }
  }
}

function isFloat32(value: unknown): value is Float32Value {
  return typeof value === 'object' && value !== null && '__float32' in value;
}

function hexToUint32Array(hex: string): Uint32Array {
  const bytes = new Uint8Array(hex.length / 2);
  for (let i = 0; i < bytes.length; i++) {
    bytes[i] = Number.parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const out = new Uint32Array(bytes.length / 4);
  for (let i = 0; i < out.length; i++) {
    out[i] = view.getUint32(i * 4, true);
  }
  return out;
}

function bytesToUint32Array(raw: Uint8Array): Uint32Array {
  const view = new DataView(raw.buffer, raw.byteOffset, raw.byteLength);
  const out = new Uint32Array(Math.floor(raw.byteLength / 4));
  for (let i = 0; i < out.length; i++) {
    out[i] = view.getUint32(i * 4, true);
  }
  return out;
}

/** xxHash64, seed 0, of the lowercase path. */
function xxh64(path: string): bigint {
  return Bun.hash.xxHash64(path.toLowerCase(), 0n);
}

function tableHash(name: string): bigint {
  return xxh64(`bin/${name}.bytes`);
}

async function exists(path: string): Promise<boolean> {
  try {
    await stat(path);
    return true;
  } catch {
    return false;
  }
}

async function isRegularFile(path: string): Promise<boolean> {
  try {
    return (await stat(path)).isFile();
  } catch {
    return false;
  }
}

async function isDirectory(path: string): Promise<boolean> {
  try {
    return (await stat(path)).isDirectory();
  } catch {
    return false;
  }
}

async function writeBytes(filePath: string, bytes: Uint8Array): Promise<string> {
  await mkdir(dirname(resolve(filePath)), { recursive: true });
  await Bun.write(filePath, bytes);
  return filePath;
}

async function findPlayerLogs(
  root: string,
  depth: number,
  out: { path: string; mtime: number }[]
): Promise<void> {
  if (depth < 0) return;
  let dirents;
  try {
    dirents = await readdir(root, { withFileTypes: true });
  } catch {
    return;
  }
  for (const d of dirents) {
    const full = join(root, d.name);
    if (d.isFile() && d.name === 'Player.log') {
      const parentName = root.split(/[\\/]/).pop() ?? '';
      if (parentName.startsWith('StellaSora')) {
        try {
          const info = await stat(full);
          out.push({ path: full, mtime: info.mtimeMs });
        } catch {
          // ignore unreadable log
        }
      }
    } else if (d.isDirectory() && depth > 0) {
      await findPlayerLogs(full, depth - 1, out);
    }
  }
}

/** The game logs its own data folder on every start; use the most recently written log. */
async function detectClient(): Promise<string | null> {
  const root = join(homedir(), 'AppData', 'LocalLow');
  if (!(await isDirectory(root))) return null;
  const logs: { path: string; mtime: number }[] = [];
  await findPlayerLogs(root, 2, logs);
  logs.sort((a, b) => b.mtime - a.mtime);
  const re = /([A-Za-z]:[^'"\r\n]*?)[\\/]StellaSora_Data/g;
  for (const log of logs) {
    const bytes = new Uint8Array(await Bun.file(log.path).arrayBuffer());
    const content = latin1Decoder.decode(bytes);
    for (const match of content.matchAll(re)) {
      const candidate = match[1];
      if (candidate !== undefined && (await isDirectory(candidate))) return candidate;
    }
  }
  return null;
}

async function printVersion(client: string): Promise<void> {
  const prefs = join(client, 'prefs.dat');
  if (!(await isRegularFile(prefs))) {
    console.log('client version unknown (no prefs.dat)');
    return;
  }
  const text = await Bun.file(prefs).text();
  const versions = text
    .split(/\r?\n/)
    .filter((l) => /^LOCAL_(GAME_VERSION|SERVER_RESOURCE_VERSION):.*/.test(l))
    .join(', ');
  console.log(`client: ${client}, ${versions}`);
}

// ===== ARCX container =====

async function loadArcx(filePath: string): Promise<ArcxArchive> {
  const all = new Uint8Array(await Bun.file(filePath).arrayBuffer());
  const h = new DataView(all.buffer, all.byteOffset, all.byteLength);
  const magic = h.getInt32(0, true);
  const version = h.getInt32(4, true);
  if (magic !== ARCX_MAGIC || version !== ARCX_VERSION) {
    throw new Fail(
      `${filePath}: unsupported ARCX magic=${(magic >>> 0).toString(16)} version=${(version >>> 0).toString(16)}; the client format has changed`
    );
  }
  // flags at offset 8
  const indexSize = h.getInt32(12, true);
  const packedSize = h.getInt32(16, true);
  const count = h.getInt32(20, true);
  const packed = all.slice(24, 24 + packedSize);
  for (let i = 0; i < packed.length; i++) {
    packed[i] = (packed[i] ?? 0) ^ (INDEX_KEY[i % INDEX_KEY.length] ?? 0);
  }
  const indexBytes = lz4(packed, 0, packedSize, indexSize);
  const indexView = new DataView(indexBytes.buffer, indexBytes.byteOffset, indexBytes.byteLength);
  const entries = new Map<bigint, ArcxEntry>();
  for (let i = 0; i < count; i++) {
    const base = i * 20;
    const hash = indexView.getBigUint64(base, true);
    entries.set(hash, {
      offset: indexView.getInt32(base + 8, true),
      outSize: indexView.getInt32(base + 12, true),
      inSize: indexView.getInt32(base + 16, true),
    });
  }
  return new ArcxArchive(all, entries);
}

function lz4(input: Uint8Array, at: number, size: number, outSize: number): Uint8Array {
  const out = new Uint8Array(outSize);
  let i = at;
  const end = at + size;
  let o = 0;
  while (i < end) {
    const token = input[i++] ?? 0;
    let lit = token >>> 4;
    let match = token & 15;
    if (lit === 15) {
      let x: number;
      do {
        x = input[i++] ?? 0;
        lit += x;
      } while (x === 255);
    }
    out.set(input.subarray(i, i + lit), o);
    i += lit;
    o += lit;
    if (i >= end) break;
    const back = (input[i] ?? 0) | ((input[i + 1] ?? 0) << 8);
    i += 2;
    if (match === 15) {
      let x: number;
      do {
        x = input[i++] ?? 0;
        match += x;
      } while (x === 255);
    }
    for (let k = match + 4; k > 0; k--, o++) {
      out[o] = out[o - back] ?? 0;
    }
  }
  if (o !== outSize) throw new Fail('LZ4 size mismatch');
  return out;
}

function xxtea(raw: Uint8Array): Uint8Array {
  const v = bytesToUint32Array(raw);
  const n = v.length;
  if (n < 2) return raw;
  let y = v[0] ?? 0;
  const rounds = 6 + Math.trunc(52 / n);
  for (let sum = Math.imul(rounds, 0x9e3779b9) >>> 0; sum !== 0; sum = (sum - 0x9e3779b9) >>> 0) {
    const e = (sum >>> 2) & 3;
    for (let p = n - 1; p >= 0; p--) {
      const z = v[p > 0 ? p - 1 : n - 1] ?? 0;
      const mx =
        ((((z >>> 5) ^ (y << 2)) + ((y >>> 3) ^ (z << 4))) ^
          ((sum ^ y) + ((TEXT_KEY[(p & 3) ^ e] ?? 0) ^ z))) >>>
        0;
      const next = ((v[p] ?? 0) - mx) >>> 0;
      v[p] = next;
      y = next;
    }
  }
  const size = (v[n - 1] ?? 0) | 0;
  if (size < 0 || size > n * 4 - 4) throw new Fail('XXTEA decryption failed; the client key has changed');
  const out = new Uint8Array(size);
  const view = new DataView(out.buffer);
  const fullWords = Math.floor(size / 4);
  for (let i = 0; i < fullWords; i++) {
    view.setUint32(i * 4, v[i] ?? 0, true);
  }
  const rem = size % 4;
  if (rem > 0) {
    const last = v[fullWords] ?? 0;
    for (let j = 0; j < rem; j++) {
      out[fullWords * 4 + j] = (last >>> (j * 8)) & 0xff;
    }
  }
  return out;
}

// ===== Protobuf wire format =====

type WireValue = bigint | number | Uint8Array;

interface Wire {
  readonly number: number;
  readonly value: WireValue;
}

class ByteReader {
  private readonly view: DataView;
  readonly bytes: Uint8Array;
  pos = 0;

  constructor(bytes: Uint8Array) {
    this.bytes = bytes;
    this.view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  }

  get remaining(): number {
    return this.bytes.byteLength - this.pos;
  }

  getInt16(): number {
    const v = this.view.getInt16(this.pos, true);
    this.pos += 2;
    return v;
  }

  peekInt16(): number {
    return this.view.getInt16(this.pos, true);
  }

  getUint16(): number {
    const v = this.view.getUint16(this.pos, true);
    this.pos += 2;
    return v;
  }

  getUint8(): number {
    return this.bytes[this.pos++] ?? 0;
  }

  getInt32(): number {
    const v = this.view.getInt32(this.pos, true);
    this.pos += 4;
    return v;
  }

  getUint32(): number {
    const v = this.view.getUint32(this.pos, true);
    this.pos += 4;
    return v;
  }

  getInt64(): bigint {
    const v = this.view.getBigInt64(this.pos, true);
    this.pos += 8;
    return v;
  }

  slice(len: number): Uint8Array {
    const out = this.bytes.subarray(this.pos, this.pos + len);
    this.pos += len;
    return out;
  }

  varint(): bigint {
    let r = 0n;
    for (let s = 0n; ; s += 7n) {
      const x = this.bytes[this.pos++] ?? 0;
      r |= BigInt(x & 127) << s;
      if ((x & 128) === 0) return r;
    }
  }
}

function parseWire(raw: Uint8Array): Wire[] {
  const out: Wire[] = [];
  const r = new ByteReader(raw);
  while (r.remaining > 0) {
    const tag = Number(r.varint());
    const wireType = tag & 7;
    let value: WireValue;
    switch (wireType) {
      case 0:
        value = r.varint();
        break;
      case 1:
        value = r.getInt64();
        break;
      case 2:
        value = r.slice(Number(r.varint()));
        break;
      case 5:
        value = r.getUint32();
        break;
      default:
        throw new Fail(`bad protobuf wire type ${wireType}`);
    }
    out.push({ number: tag >>> 3, value });
  }
  return out;
}

function wireStr(fields: Wire[], n: number): string | null {
  for (const w of fields) {
    if (w.number === n && w.value instanceof Uint8Array) return utf8Decoder.decode(w.value);
  }
  return null;
}

function wireNum(fields: Wire[], n: number): bigint {
  for (const w of fields) {
    if (w.number === n && typeof w.value === 'bigint') return w.value;
  }
  return 0n;
}

// ===== Tables =====

function loadSchema(lua: ArcxArchive): Schema {
  const result: Schema = new Map();
  for (const entry of lua.values()) {
    if (entry.length < 40 || entry[0] !== 0x0a) continue;
    for (const file of parseWire(entry)) {
      if (!(file.value instanceof Uint8Array)) continue;
      const f = parseWire(file.value);
      if (f.length === 0 || wireStr(f, 1) !== 'client_table.proto') continue;
      for (const m of f) {
        if (m.number !== 4 || !(m.value instanceof Uint8Array)) continue;
        const msg = parseWire(m.value);
        const msgName = wireStr(msg, 1);
        if (msgName === null) continue;
        const fieldList: [number, Field][] = [];
        for (const d of msg) {
          if (d.number !== 2 || !(d.value instanceof Uint8Array)) continue;
          const fd = parseWire(d.value);
          const name = wireStr(fd, 1);
          if (name === null) continue;
          const typeName = wireStr(fd, 6);
          fieldList.push([
            Number(wireNum(fd, 3)),
            {
              name,
              type: Number(wireNum(fd, 5)),
              repeated: wireNum(fd, 4) === 3n,
              message: typeName === null ? null : typeName.slice(typeName.lastIndexOf('.') + 1),
            },
          ]);
        }
        fieldList.sort((a, b) => a[0] - b[0]);
        result.set(msgName, new Map(fieldList));
      }
    }
  }
  if (result.size === 0) {
    throw new Fail('client_table.proto not found in lua.arcx; the client format has changed');
  }
  return result;
}

function uint32BitsToFloat32(bits: number): Float32Value {
  const buf = new ArrayBuffer(4);
  const view = new DataView(buf);
  view.setUint32(0, bits, true);
  return { __float32: view.getFloat32(0, true) };
}

function scalar(f: Field, v: WireValue, schema: Schema): JsonValue {
  switch (f.type) {
    case 2:
      return uint32BitsToFloat32(typeof v === 'number' ? v : Number(v));
    case 3:
      return BigInt.asIntN(64, typeof v === 'bigint' ? v : BigInt(v as number));
    case 5:
      return BigInt.asIntN(32, typeof v === 'bigint' ? v : BigInt(v as number));
    case 8:
      return (typeof v === 'bigint' ? v : BigInt(v as number)) !== 0n;
    case 9:
      return utf8Decoder.decode(v as Uint8Array);
    case 11:
      return decodeMessage(f.message ?? '', v as Uint8Array, schema);
    default:
      throw new Fail(`unsupported protobuf type ${f.type} for field ${f.name}`);
  }
}

function isDefaultValue(v: JsonValue): boolean {
  if (v === 0n || v === false || v === '') return true;
  if (isFloat32(v) && Object.is(v.__float32, 0)) return true;
  return false;
}

/** Fields in declaration order; default values are omitted, as in resources/bin. */
function decodeMessage(type: string, raw: Uint8Array, schema: Schema): JsonObject {
  const fields = schema.get(type);
  if (fields === undefined) throw new Fail(`${type}: unknown message type`);
  const values = new Map<number, JsonValue>();
  for (const w of parseWire(raw)) {
    const f = fields.get(w.number);
    if (f === undefined) throw new Fail(`${type}: unknown field ${w.number}`);
    if (!f.repeated) {
      values.set(w.number, scalar(f, w.value, schema));
      continue;
    }
    let list = values.get(w.number);
    if (!Array.isArray(list)) {
      list = [];
      values.set(w.number, list);
    }
    const packed = w.value instanceof Uint8Array && f.type !== 9 && f.type !== 11;
    if (!packed) {
      list.push(scalar(f, w.value, schema));
      continue;
    }
    const r = new ByteReader(w.value as Uint8Array);
    while (r.remaining > 0) {
      const elem: WireValue = f.type === 2 ? r.getUint32() : r.varint();
      list.push(scalar(f, elem, schema));
    }
  }
  const out: JsonObject = new Map();
  for (const [n, f] of fields) {
    const v = values.get(n);
    if (v !== undefined && !isDefaultValue(v)) out.set(f.name, v);
  }
  return out;
}

function decodeTable(name: string, raw: Uint8Array, schema: Schema): JsonObject {
  const r = new ByteReader(raw);
  if (r.getInt32() !== TABLE_MAGIC) throw new Fail(`${name}: bad table magic; the client format has changed`);
  const skip = r.peekInt16();
  r.pos += 2 + skip;
  const keyed = r.getUint8() === 1;
  const keyType = r.getUint8();
  const count = r.getInt32();
  const rows: JsonObject = new Map();
  for (let i = 0; i < count; i++) {
    let key: string;
    if (!keyed) {
      key = String(i);
    } else {
      switch (keyType) {
        case 0:
          key = utf8Decoder.decode(r.slice(r.getUint16()));
          break;
        case 1:
          key = String(r.getInt32());
          break;
        case 2:
          key = String(r.getInt64());
          break;
        default:
          throw new Fail(`${name}: unknown key type ${keyType}`);
      }
    }
    const rowBytes = r.slice(r.getUint16());
    if (rows.has(key)) throw new Fail(`${name}: duplicate key ${key}`);
    rows.set(key, decodeMessage(name, rowBytes, schema));
  }
  if (r.remaining > 0) throw new Fail(`${name}: ${r.remaining} undecoded bytes`);
  return rows;
}

// ===== JSON (Java Float.toString & Map order parity) =====

function formatFloat32(f: number): string {
  if (Number.isNaN(f)) return 'NaN';
  if (!Number.isFinite(f)) return f < 0 ? '-Infinity' : 'Infinity';
  if (f === 0) return Object.is(f, -0) ? '-0.0' : '0.0';

  const sign = f < 0 ? '-' : '';
  const abs = Math.abs(f);
  let chosen = abs.toExponential(8);
  for (let p = 1; p <= 9; p++) {
    const candidate = abs.toExponential(p - 1);
    if (Math.fround(Number(candidate)) === abs) {
      chosen = candidate;
      break;
    }
  }
  const eIdx = chosen.indexOf('e');
  const mantissa = chosen.slice(0, eIdx).replace('.', '').replace(/0+$/, '');
  const exp = Number.parseInt(chosen.slice(eIdx + 1), 10);
  const digits = mantissa.length === 0 ? '0' : mantissa;

  if (abs >= 1e-3 && abs < 1e7) {
    if (exp >= 0) {
      const intLen = exp + 1;
      if (digits.length <= intLen) {
        return `${sign}${digits}${'0'.repeat(intLen - digits.length)}.0`;
      }
      return `${sign}${digits.slice(0, intLen)}.${digits.slice(intLen)}`;
    }
    return `${sign}0.${'0'.repeat(-exp - 1)}${digits}`;
  }
  if (digits.length === 1) return `${sign}${digits}.0E${exp}`;
  return `${sign}${digits[0]}.${digits.slice(1)}E${exp}`;
}

function quoteJson(s: string): string {
  let out = '"';
  for (let i = 0; i < s.length; i++) {
    const code = s.charCodeAt(i);
    switch (code) {
      case 0x22:
        out += '\\"';
        break;
      case 0x5c:
        out += '\\\\';
        break;
      case 0x0a:
        out += '\\n';
        break;
      case 0x0d:
        out += '\\r';
        break;
      case 0x09:
        out += '\\t';
        break;
      default:
        out += code < 32 ? `\\u${code.toString(16).padStart(4, '0')}` : s[i];
        break;
    }
  }
  return `${out}"`;
}

function toJson(v: JsonValue, pad: string): string {
  const indent = `${pad}  `;
  if (v instanceof Map) {
    if (v.size === 0) return '{}';
    const lines: string[] = [];
    for (const [k, val] of v) {
      lines.push(`${indent}${quoteJson(k)}: ${toJson(val, indent)}`);
    }
    return `{\n${lines.join(',\n')}\n${pad}}`;
  }
  if (Array.isArray(v)) {
    if (v.length === 0) return '[]';
    const lines = v.map((e) => `${indent}${toJson(e, indent)}`);
    return `[\n${lines.join(',\n')}\n${pad}]`;
  }
  if (typeof v === 'string') return quoteJson(v);
  if (isFloat32(v)) return formatFloat32(v.__float32);
  return String(v);
}

// ===== Lua 5.3 chunks =====

/** Source path stored in the chunk header, relative to the client's Lua folder. */
function luaPath(c: Uint8Array): string | null {
  if (c.length < 36 || c[0] !== 0x1b || c[1] !== 0x4c) return null;
  let len = c[34] ?? 0;
  let at = 35;
  if (len === 0) return null;
  if (len === 255) {
    if (c.length < 43) return null;
    const view = new DataView(c.buffer, c.byteOffset, c.byteLength);
    len = Number(view.getBigUint64(35, true));
    at = 43;
  }
  if (len <= 0 || at + len - 1 > c.length) return null;
  let s = utf8Decoder.decode(c.subarray(at, at + len - 1)).replaceAll('\\', '/');
  const root = s.lastIndexOf('/Lua/');
  s = root < 0 ? s.replace(/^@/, '') : s.slice(root + 5);
  return s.includes('..') || s.includes(':') || s.startsWith('/') ? null : s;
}

function luaStrings(c: Uint8Array): Set<string> {
  const out = new Set<string>();
  let start = 35;
  for (let i = 35; i <= c.length; i++) {
    const b = i < c.length ? (c[i] ?? 0) : 0;
    if (i < c.length && b >= 0x20 && b < 0x7f) continue;
    if (start < i && (c[start] ?? 0) === i - start) start++; // length byte that happens to be printable
    if (i - start >= 4) {
      const end = Math.min(i, start + 160);
      out.add(latin1Decoder.decode(c.subarray(start, end)));
    }
    start = i + 1;
  }
  return out;
}

// ===== Commands =====

async function cmdTables(
  data: ArcxArchive,
  lua: ArcxArchive,
  names: string[],
  out: string | null,
  compare: string | null
): Promise<void> {
  if (out === null && compare === null) throw new Fail('tables needs --out DIR or --compare DIR');
  const schema = loadSchema(lua);
  let targetNames = names;
  if (names.length === 1 && names[0] === 'all') {
    targetNames = [...schema.keys()].filter((n) => data.has(tableHash(n))).sort();
  }
  let same = 0;
  let differ = 0;
  for (const name of targetNames) {
    const raw = data.get(tableHash(name));
    if (raw === undefined || !schema.has(name)) {
      throw new Fail(`no table '${name}' in this client (names are case-sensitive)`);
    }
    const json = `${toJson(decodeTable(name, raw, schema), '')}\n`;
    if (out !== null) await writeBytes(join(out, `${name}.json`), utf8Encoder.encode(json));
    if (compare !== null) {
      const oldPath = join(compare, `${name}.json`);
      let why: string | null;
      if (!(await exists(oldPath))) {
        why = `missing in ${compare}`;
      } else {
        const oldText = (await Bun.file(oldPath).text()).replaceAll('\r\n', '\n').trim();
        why = oldText === json.trim() ? null : 'differs';
      }
      if (why === null) {
        same++;
      } else {
        differ++;
        console.log(`  ${name}: ${why}`);
      }
    }
  }
  if (compare !== null) {
    const known = new Set(targetNames);
    console.log(`identical: ${same}, different or missing: ${differ}`);
    if (targetNames.length > 100) {
      const files = await readdir(compare);
      const extras = files
        .map((f) => f.replace(/\.json$/, ''))
        .filter((n) => !known.has(n))
        .sort();
      console.log(`only in ${compare}: [${extras.join(', ')}]`);
    }
  }
  if (out !== null) console.log(`wrote ${targetNames.length} tables to ${resolve(out)}`);
}

async function cmdText(data: ArcxArchive, lua: ArcxArchive, names: string[], out: string): Promise<void> {
  let targetNames = names;
  if (names.length === 1 && names[0] === 'all') {
    const tableNames = [...loadSchema(lua).keys()].sort();
    targetNames = [];
    for (const lang of LANGS) {
      for (const table of tableNames) {
        if (data.has(xxh64(`language/${lang}/${table}.json`))) targetNames.push(`${lang}/${table}`);
      }
    }
  }
  for (const name of targetNames) {
    const raw = data.get(xxh64(`language/${name}.json`));
    if (raw === undefined) throw new Fail(`no language file '${name}', expected e.g. en_US/Item`);
    await writeBytes(join(out, `${name}.json`), raw);
  }
  console.log(`wrote ${targetNames.length} language files to ${resolve(out)}`);
}

function cmdLuaFind(lua: ArcxArchive, re: RegExp): void {
  const hits = new Map<string, string[]>();
  for (const chunk of lua.values()) {
    const src = luaPath(chunk);
    if (src === null) continue;
    const found: string[] = [];
    for (const s of luaStrings(chunk)) {
      if (re.test(s)) found.push(s);
    }
    found.sort();
    if (found.length > 0 || re.test(src)) hits.set(src, found);
  }
  const sortedKeys = [...hits.keys()].sort();
  for (const src of sortedKeys) {
    const found = hits.get(src) ?? [];
    const preview = found.length === 0 ? '' : `  [${found.slice(0, 6).join(', ')}]`;
    const extra = found.length > 6 ? ` +${found.length - 6} more, narrow the regex` : '';
    console.log(`${src}${preview}${extra}`);
  }
  console.log(`${sortedKeys.length} scripts`);
}

async function decompileOne(
  unluac: string,
  src: string,
  bytecodePath: string,
  luaOutPath: string
): Promise<string | null> {
  const proc = Bun.spawn(['java', '-cp', unluac, 'unluac.Main', '--rawstring', bytecodePath], {
    stdout: 'pipe',
    stderr: 'pipe',
  });
  const [stdout, stderr, exitCode] = await Promise.all([
    new Response(proc.stdout).arrayBuffer(),
    new Response(proc.stderr).text(),
    proc.exited,
  ]);
  if (exitCode !== 0) {
    return `${src}: ${stderr.trim() || `exit code ${exitCode}`}`;
  }
  await writeBytes(luaOutPath, new Uint8Array(stdout));
  await unlink(bytecodePath);
  return null;
}

async function cmdLua(lua: ArcxArchive, re: RegExp, out: string, unluac: string | null): Promise<void> {
  if (unluac !== null && !(await exists(unluac))) throw new Fail(`not found: ${unluac}`);
  const jobs: { src: string; bytecodePath: string; luaOutPath: string }[] = [];
  for (const chunk of lua.values()) {
    const src = luaPath(chunk);
    if (src === null || !re.test(src)) continue;
    const bytecodePath = await writeBytes(join(out, `${src}c`), chunk);
    jobs.push({ src, bytecodePath, luaOutPath: join(out, src) });
  }
  if (jobs.length === 0) throw new Fail(`no script path matches ${re}`);

  const failed: string[] = [];
  if (unluac !== null) {
    let idx = 0;
    const workers = Array.from({ length: Math.min(UNLUAC_CONCURRENCY, jobs.length) }, async () => {
      while (idx < jobs.length) {
        const job = jobs[idx++];
        if (job === undefined) break;
        const err = await decompileOne(unluac, job.src, job.bytecodePath, job.luaOutPath);
        if (err !== null) failed.push(err);
      }
    });
    await Promise.all(workers);
  }

  console.log(`wrote ${jobs.length} scripts to ${resolve(out)}`);
  for (const f of failed) {
    console.log(`  decompile failed, bytecode kept: ${f}`);
  }
}

// ===== Entrypoint =====

function requireOption(opt: Map<string, string>, key: string): string {
  const val = opt.get(key);
  if (val === undefined) throw new Fail(`missing ${key}`);
  return val;
}

async function main(): Promise<void> {
  const argv = Bun.argv.slice(2);
  const pos: string[] = [];
  const opt = new Map<string, string>();
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i] ?? '';
    if (!arg.startsWith('--')) {
      pos.push(arg);
      continue;
    }
    const next = argv[i + 1];
    if (!VALID_OPTIONS.has(arg) || next === undefined) {
      throw new Fail(`bad option ${arg}\n${USAGE}`);
    }
    opt.set(arg, next);
    i++;
  }
  if (pos.length === 0) {
    console.log(USAGE);
    return;
  }

  const client = opt.get('--client') ?? Bun.env['NEBULA_CLIENT_DIR'] ?? (await detectClient());
  if (client === null) {
    throw new Fail(
      'client not detected; pass --client <folder containing StellaSora.exe> or set NEBULA_CLIENT_DIR'
    );
  }
  const dataPath = join(client, 'Persistent_Store', 'Tables', 'data.arcx');
  const luaPathFile = join(client, 'Persistent_Store', 'Scripts', 'lua.arcx');
  for (const p of [dataPath, luaPathFile]) {
    if (!(await isRegularFile(p))) {
      throw new Fail(`not found: ${p} (launch the game once so it finishes patching)`);
    }
  }

  const cmd = pos.shift() ?? '';
  await printVersion(client);
  if (cmd !== 'info' && pos.length === 0) throw new Fail(`${cmd} needs an argument\n${USAGE}`);

  switch (cmd) {
    case 'info': {
      const [data, lua] = await Promise.all([loadArcx(dataPath), loadArcx(luaPathFile)]);
      console.log(`data entries: ${data.size}, lua entries: ${lua.size}`);
      break;
    }
    case 'tables': {
      const [data, lua] = await Promise.all([loadArcx(dataPath), loadArcx(luaPathFile)]);
      await cmdTables(data, lua, pos, opt.get('--out') ?? null, opt.get('--compare') ?? null);
      break;
    }
    case 'text': {
      const [data, lua] = await Promise.all([loadArcx(dataPath), loadArcx(luaPathFile)]);
      await cmdText(data, lua, pos, requireOption(opt, '--out'));
      break;
    }
    case 'lua-find': {
      const lua = await loadArcx(luaPathFile);
      cmdLuaFind(lua, new RegExp(pos[0] ?? '', 'i'));
      break;
    }
    case 'lua': {
      const lua = await loadArcx(luaPathFile);
      await cmdLua(
        lua,
        new RegExp(pos[0] ?? '', 'i'),
        requireOption(opt, '--out'),
        opt.get('--unluac') ?? null
      );
      break;
    }
    default:
      throw new Fail(`unknown command ${cmd}\n${USAGE}`);
  }
}

try {
  await main();
} catch (err) {
  if (err instanceof Fail) {
    console.error(`error: ${err.message}`);
    process.exit(1);
  }
  throw err;
}
