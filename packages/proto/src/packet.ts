import { fromBinary, toBinary, type DescMessage, type MessageShape } from '@bufbuild/protobuf';

export const PACKET_HEADER_SIZE = 2;
export const NEXT_PACKAGE_FIELD_NUMBER = 2047;

export interface DecodedPacket {
  msgId: number;
  payload: Uint8Array;
}

export interface NextPackageCarrier {
  NextPackage: Uint8Array;
}

/**
 * A queued notification or response that can be chained onto another packet
 * via protobuf field 2047 (`NextPackage`).
 */
export interface NetMsgPacket {
  readonly msgId: number;
  /** Whether this packet's protobuf message declares the NextPackage field. */
  readonly supportsNextPackage: boolean;
  /** Serializes the protobuf payload (no 2-byte msgId header). */
  encodePayload(nextPackage?: Uint8Array): Uint8Array;
  /** Serializes the full framed packet (2-byte big-endian msgId + payload). */
  toByteArray(nextPackage?: Uint8Array): Uint8Array;
}

export function encodeVarint(value: number): Uint8Array {
  if (!Number.isInteger(value) || value < 0) {
    throw new Error(`Invalid varint value: ${value}`);
  }
  const bytes: number[] = [];
  let remaining = value;
  while (remaining >= 0x80) {
    bytes.push((remaining & 0x7f) | 0x80);
    remaining = Math.floor(remaining / 128);
  }
  bytes.push(remaining);
  return new Uint8Array(bytes);
}

function concatParts(parts: readonly Uint8Array[]): Uint8Array {
  let length = 0;
  for (const part of parts) {
    length += part.length;
  }
  const out = new Uint8Array(length);
  let offset = 0;
  for (const part of parts) {
    out.set(part, offset);
    offset += part.length;
  }
  return out;
}

/** Appends protobuf field 2047 (bytes) to an existing serialized message. */
export function appendNextPackageField(payload: Uint8Array, nextPackage: Uint8Array): Uint8Array {
  const tag = encodeVarint((NEXT_PACKAGE_FIELD_NUMBER << 3) | 2);
  const length = encodeVarint(nextPackage.length);
  return concatParts([payload, tag, length, nextPackage]);
}

/** Combines a signed 16-bit msgId into the 2-byte big-endian header. */
export function decodeMsgId(data: Uint8Array): number {
  if (data.length < PACKET_HEADER_SIZE) {
    throw new Error('Packet too short to contain a msgId');
  }
  const unsigned = ((data[0]! << 8) | data[1]!) & 0xffff;
  return unsigned >= 0x8000 ? unsigned - 0x10000 : unsigned;
}

export function encodeMsg(msgId: number, payload?: Uint8Array): Uint8Array {
  const payloadLength = payload?.length ?? 0;
  const out = new Uint8Array(PACKET_HEADER_SIZE + payloadLength);
  const id = msgId & 0xffff;
  out[0] = (id >> 8) & 0xff;
  out[1] = id & 0xff;
  if (payload && payloadLength > 0) {
    out.set(payload, PACKET_HEADER_SIZE);
  }
  return out;
}

export function encodeMessage<Desc extends DescMessage>(
  msgId: number,
  schema: Desc,
  message: MessageShape<Desc>
): Uint8Array {
  return encodeMsg(msgId, toBinary(schema, message));
}

export function decodeMsg(data: Uint8Array): DecodedPacket {
  const msgId = decodeMsgId(data);
  const payload = data.length > PACKET_HEADER_SIZE ? data.subarray(PACKET_HEADER_SIZE) : new Uint8Array(0);
  return { msgId, payload };
}

export function decodeMessage<Desc extends DescMessage>(
  schema: Desc,
  payload: Uint8Array
): MessageShape<Desc> {
  return fromBinary(schema, payload);
}

/** Generated protobuf-es messages with a `nextPackage` field expose `NextPackage`. */
export function hasNextPackageField(value: unknown): value is NextPackageCarrier {
  return typeof value === 'object' && value !== null && 'NextPackage' in value;
}

export function setNextPackage<T extends object>(proto: T, data: Uint8Array): T {
  if (hasNextPackageField(proto)) {
    proto.NextPackage = data;
  }
  return proto;
}

export function createQueuedPacketFromMessage<Desc extends DescMessage>(
  msgId: number,
  schema: Desc,
  message: MessageShape<Desc>
): NetMsgPacket {
  const carrier = hasNextPackageField(message);
  return {
    msgId,
    supportsNextPackage: carrier,
    encodePayload(nextPackage?: Uint8Array): Uint8Array {
      if (nextPackage && carrier) {
        (message as unknown as NextPackageCarrier).NextPackage = nextPackage;
      }
      return toBinary(schema, message);
    },
    toByteArray(nextPackage?: Uint8Array): Uint8Array {
      return encodeMsg(msgId, this.encodePayload(nextPackage));
    },
  };
}

export function createQueuedPacketFromBytes(
  msgId: number,
  payload: Uint8Array,
  supportsNextPackage = true
): NetMsgPacket {
  return {
    msgId,
    supportsNextPackage,
    encodePayload(nextPackage?: Uint8Array): Uint8Array {
      if (nextPackage && supportsNextPackage) {
        return appendNextPackageField(payload, nextPackage);
      }
      return payload;
    },
    toByteArray(nextPackage?: Uint8Array): Uint8Array {
      return encodeMsg(msgId, this.encodePayload(nextPackage));
    },
  };
}
