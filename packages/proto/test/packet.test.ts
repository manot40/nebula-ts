import { describe, expect, test } from 'bun:test';
import { create, fromBinary, toBinary } from '@bufbuild/protobuf';
import { PongSchema } from '../src/gen/PlayerPing_pb';
import { IKEReqSchema, IKERespSchema, type IKEReq } from '../src/gen/Ike_pb';
import { NilSchema } from '../src/gen/Public_pb';
import {
  NetMsgId,
  appendNextPackageField,
  createQueuedPacketFromBytes,
  createQueuedPacketFromMessage,
  decodeMsg,
  decodeMsgId,
  encodeMessage,
  encodeMsg,
  encodeVarint,
  getMsgId,
  getMsgIdName,
  hasNextPackageField,
  setNextPackage,
} from '../src/index';

describe('NetMsgId', () => {
  test('reverse lookup matches Java NetMsgIdUtils', () => {
    expect(NetMsgId.ike_req).toBe(1);
    expect(NetMsgId.ike_succeed_ack).toBe(2);
    expect(NetMsgId.player_login_req).toBe(4);
    expect(getMsgIdName(1)).toBe('ike_req');
    expect(getMsgIdName(NetMsgId.player_ping_req)).toBe('player_ping_req');
    // Java NetMsgIdUtils returns UNKNOWN for non-positive opcodes, including notifications.
    expect(getMsgIdName(NetMsgId.sd_item_change_notify)).toBe('UNKNOWN');
    expect(getMsgIdName(-1)).toBe('UNKNOWN');
    expect(getMsgIdName(0)).toBe('UNKNOWN');
    expect(getMsgIdName(999_999)).toBe('UNKNOWN');

    expect(getMsgId('player_login_req')).toBe(4);
    expect(getMsgId('not_a_real_opcode')).toBeUndefined();
  });
});

describe('PacketHelper framing', () => {
  test('encodes and decodes signed 16-bit msgIds big-endian', () => {
    expect(decodeMsgId(new Uint8Array([0x01, 0x02]))).toBe(258);

    const negative = encodeMsg(NetMsgId.sd_item_change_notify, new Uint8Array([9, 8, 7]));
    expect(decodeMsgId(negative)).toBe(NetMsgId.sd_item_change_notify);
    const decoded = decodeMsg(negative);
    expect(decoded.msgId).toBe(NetMsgId.sd_item_change_notify);
    expect(decoded.payload).toEqual(new Uint8Array([9, 8, 7]));

    expect(encodeMsg(NetMsgId.ike_req)).toEqual(new Uint8Array([0x00, 0x01]));
    expect(() => decodeMsgId(new Uint8Array([0x01]))).toThrow(/too short/);
  });

  test('encodeMessage frames a protobuf-es message', () => {
    const response = create(IKERespSchema, {
      Token: 'token-123',
      Cipher: 1,
      ServerTs: 1_767_225_600n,
      PubKey: new Uint8Array([4, 1, 2, 3]),
    });
    const framed = encodeMessage(NetMsgId.ike_succeed_ack, IKERespSchema, response);
    const decoded = decodeMsg(framed);
    expect(decoded.msgId).toBe(NetMsgId.ike_succeed_ack);

    const parsed = fromBinary(IKERespSchema, decoded.payload);
    expect(parsed.Token).toBe('token-123');
    expect(parsed.Cipher).toBe(1);
    expect(parsed.ServerTs).toBe(1_767_225_600n);
    expect(parsed.PubKey).toEqual(new Uint8Array([4, 1, 2, 3]));

    const request = create(IKEReqSchema, { ProtoVersion: 7, ClientTs: 5n, PubKey: new Uint8Array([1]) });
    expect(decodeMessageRoundTrip(request)).toBe(true);
  });

  test('appendNextPackageField matches protobuf-es NextPackage serialization', () => {
    expect(encodeVarint((2047 << 3) | 2)).toEqual(new Uint8Array([0xfa, 0x7f]));

    const next = encodeMsg(NetMsgId.ike_failed_ack);
    const pong = create(PongSchema, { ServerTs: 123n });
    const base = toBinary(PongSchema, pong);

    const appended = appendNextPackageField(base, next);
    const viaMessage = toBinary(PongSchema, create(PongSchema, { ServerTs: 123n, NextPackage: next }));
    expect(appended).toEqual(viaMessage);

    const parsed = fromBinary(PongSchema, appended);
    expect(parsed.ServerTs).toBe(123n);
    expect(parsed.NextPackage).toEqual(next);

    const nil = create(NilSchema, {});
    expect(appendNextPackageField(toBinary(NilSchema, nil), next)).toEqual(
      toBinary(NilSchema, create(NilSchema, { NextPackage: next }))
    );
  });

  test('nextPackage helper detects and sets the generated carrier field', () => {
    const message = create(PongSchema, { ServerTs: 1n });
    expect(hasNextPackageField(message)).toBe(true);
    expect(hasNextPackageField({})).toBe(false);
    expect(hasNextPackageField(null)).toBe(false);

    const bytes = new Uint8Array([1, 2, 3]);
    setNextPackage(message, bytes);
    expect(message.NextPackage).toEqual(bytes);
  });

  test('queued packets chain via message objects or raw bytes', () => {
    const next = encodeMsg(NetMsgId.ike_failed_ack);

    const messagePacket = createQueuedPacketFromMessage(
      NetMsgId.player_ping_succeed_ack,
      PongSchema,
      create(PongSchema, { ServerTs: 55n })
    );
    expect(messagePacket.supportsNextPackage).toBe(true);
    const framed = messagePacket.toByteArray(next);
    const decoded = decodeMsg(framed);
    expect(decoded.msgId).toBe(NetMsgId.player_ping_succeed_ack);
    const pong = fromBinary(PongSchema, decoded.payload);
    expect(pong.ServerTs).toBe(55n);
    expect(pong.NextPackage).toEqual(next);

    const bytesPacket = createQueuedPacketFromBytes(
      NetMsgId.player_ping_succeed_ack,
      toBinary(PongSchema, create(PongSchema, { ServerTs: 77n }))
    );
    const framedBytes = bytesPacket.toByteArray(next);
    const decodedBytes = decodeMsg(framedBytes);
    const pongBytes = fromBinary(PongSchema, decodedBytes.payload);
    expect(pongBytes.ServerTs).toBe(77n);
    expect(pongBytes.NextPackage).toEqual(next);

    const noChain = createQueuedPacketFromBytes(
      NetMsgId.player_ping_succeed_ack,
      toBinary(PongSchema, create(PongSchema, { ServerTs: 99n })),
      false
    );
    expect(noChain.supportsNextPackage).toBe(false);
    expect(fromBinary(PongSchema, decodeMsg(noChain.toByteArray(next)).payload).NextPackage.length).toBe(0);
  });
});

function decodeMessageRoundTrip(message: IKEReq): boolean {
  const bytes = toBinary(IKEReqSchema, message);
  const parsed = fromBinary(IKEReqSchema, bytes);
  return parsed.ProtoVersion === 7 && parsed.ClientTs === 5n && parsed.PubKey[0] === 1;
}
