import { describe, expect, test } from 'bun:test';
import { create, fromBinary, toBinary, type DescMessage, type MessageShape } from '@bufbuild/protobuf';
import { NetMsgId, createQueuedPacketFromMessage, decodeMsg, type NetMsgPacket } from '@nebula/proto';
import { MailStateSchema, NilSchema } from '@nebula/proto/gen/Public_pb';
import { PongSchema } from '@nebula/proto/gen/PlayerPing_pb';
import { generateEcdhKeyPair } from '@nebula/shared';
import { GameSession, type SessionPlayer } from '../src/session';

class FakePlayer implements SessionPlayer {
  nextPackages: NetMsgPacket[] = [];
  mailboxState = false;
  mailboxClearCount = 0;
  characterChecks = 0;
  afterResponseCount = 0;
  loginCount = 0;
  session: GameSession | null = null;

  readonly mailbox = {
    isNewState: (): boolean => this.mailboxState,
    clearNewState: (): void => {
      this.mailboxClearCount++;
      this.mailboxState = false;
    },
  };

  readonly characters = {
    checkPlayerState: (): void => {
      this.characterChecks++;
    },
  };

  setSession(session: GameSession | null): void {
    this.session = session;
  }

  getSession(): GameSession | null {
    return this.session;
  }

  onLogin(): void {
    this.loginCount++;
  }

  hasNextPackages(): boolean {
    return this.nextPackages.length > 0;
  }

  addNextPackage<Desc extends DescMessage>(msgId: number, schema: Desc, message: MessageShape<Desc>): void {
    this.nextPackages.push(createQueuedPacketFromMessage(msgId, schema, message));
  }

  afterResponse(): void {
    this.afterResponseCount++;
  }
}

function decodePongChain(framed: Uint8Array): { msgId: number; serverTs: bigint; next: Uint8Array }[] {
  const chain: { msgId: number; serverTs: bigint; next: Uint8Array }[] = [];
  let bytes: Uint8Array | null = framed;
  while (bytes !== null && bytes.length > 0) {
    const packet: { msgId: number; payload: Uint8Array } = decodeMsg(bytes);
    const pong = fromBinary(PongSchema, packet.payload);
    chain.push({ msgId: packet.msgId, serverTs: pong.ServerTs, next: pong.NextPackage });
    bytes = pong.NextPackage.length > 0 ? pong.NextPackage : null;
  }
  return chain;
}

describe('GameSession', () => {
  test('setPlayer/clearPlayer mirror Java session ownership', async () => {
    const session = new GameSession();
    const player = new FakePlayer();

    await session.setPlayer(player);
    expect(session.player).toBe(player);
    expect(player.session).toBe(session);
    expect(player.loginCount).toBe(1);

    session.clearPlayer();
    expect(session.player).toBeNull();
    expect(player.session).toBeNull();
    expect(session.remove).toBe(true);

    const otherPlayer = new FakePlayer();
    const otherSession = new GameSession();
    await session.setPlayer(otherPlayer);
    session.remove = false;
    otherPlayer.setSession(otherSession);
    session.clearPlayer();
    expect(otherPlayer.session).toBe(otherSession);
    expect(session.remove).toBe(true);
  });

  test('chains queued notifications in push order and checks player states', async () => {
    const session = new GameSession();
    const player = new FakePlayer();
    await session.setPlayer(player);

    player.addNextPackage(5, PongSchema, create(PongSchema, { ServerTs: 11n }));
    player.addNextPackage(6, PongSchema, create(PongSchema, { ServerTs: 22n }));

    const encoded = session.encodeMessage(7, PongSchema, create(PongSchema, { ServerTs: 33n }));
    expect(player.nextPackages.length).toBe(0);
    expect(player.characterChecks).toBe(1);

    const chain = decodePongChain(encoded);
    expect(chain.map((entry) => [entry.msgId, entry.serverTs])).toEqual([
      [7, 33n],
      [5, 11n],
      [6, 22n],
    ]);
    expect(chain[2]!.next.length).toBe(0);
  });

  test('checkPlayerStates queues a mail_state_notify when the mailbox is new', async () => {
    const session = new GameSession();
    const player = new FakePlayer();
    player.mailboxState = true;
    await session.setPlayer(player);

    const encoded = session.encodeMessage(
      NetMsgId.player_ping_succeed_ack,
      PongSchema,
      create(PongSchema, { ServerTs: 1n })
    );
    expect(player.mailboxClearCount).toBe(1);
    expect(player.mailboxState).toBe(false);

    const outer = decodeMsg(encoded);
    const pong = fromBinary(PongSchema, outer.payload);
    const mailPacket = decodeMsg(pong.NextPackage);
    expect(mailPacket.msgId).toBe(NetMsgId.mail_state_notify);
    const mailState = fromBinary(MailStateSchema, mailPacket.payload);
    expect(mailState.New).toBe(true);
    expect(mailState.NextPackage.length).toBe(0);
  });

  test('encodeMsg(msgId) wraps chained packages in a Nil proto', async () => {
    const session = new GameSession();
    const player = new FakePlayer();
    await session.setPlayer(player);
    player.addNextPackage(8, PongSchema, create(PongSchema, { ServerTs: 44n }));

    const encoded = session.encodeMsg(NetMsgId.ike_failed_ack);
    const outer = decodeMsg(encoded);
    expect(outer.msgId).toBe(NetMsgId.ike_failed_ack);

    const nil = fromBinary(NilSchema, outer.payload);
    expect(nil.NextPackage.length).toBeGreaterThan(0);
    const chain = decodePongChain(nil.NextPackage);
    expect(chain.map((entry) => [entry.msgId, entry.serverTs])).toEqual([[8, 44n]]);
  });

  test('encodeMsg(msgId, payload) appends chained packages to serialized response bytes', async () => {
    const session = new GameSession();
    const player = new FakePlayer();
    await session.setPlayer(player);
    player.addNextPackage(8, PongSchema, create(PongSchema, { ServerTs: 44n }));

    const outerPayload = toBinary(PongSchema, create(PongSchema, { ServerTs: 55n }));
    const encoded = session.encodeMsg(9, outerPayload);
    const outer = decodeMsg(encoded);
    expect(outer.msgId).toBe(9);
    const pong = fromBinary(PongSchema, outer.payload);
    expect(pong.ServerTs).toBe(55n);

    const chain = decodePongChain(pong.NextPackage);
    expect(chain.map((entry) => [entry.msgId, entry.serverTs])).toEqual([[8, 44n]]);
  });

  test('encodeMsg(no payload) without pending packages is only the 2-byte header', () => {
    const session = new GameSession();
    expect(session.encodeMsg(NetMsgId.ike_failed_ack)).toEqual(new Uint8Array([0x00, 0x03]));
  });

  test('stops chaining when a queued packet does not support NextPackage', async () => {
    const session = new GameSession();
    const player = new FakePlayer();
    await session.setPlayer(player);

    // Push A (supports chaining), then B (newest, no chaining support).
    player.nextPackages.push(
      createQueuedPacketFromMessage(
        NetMsgId.ike_succeed_ack,
        PongSchema,
        create(PongSchema, { ServerTs: 1n })
      )
    );
    player.nextPackages.push({
      msgId: NetMsgId.ike_failed_ack,
      supportsNextPackage: false,
      encodePayload: () => toBinary(PongSchema, create(PongSchema, { ServerTs: 2n })),
      toByteArray(nextPackage?: Uint8Array) {
        const payload = this.encodePayload(nextPackage);
        return new Uint8Array([0x00, 0x03, ...payload]);
      },
    });

    const encoded = session.encodeMessage(
      NetMsgId.player_ping_succeed_ack,
      PongSchema,
      create(PongSchema, { ServerTs: 3n })
    );
    // B (top of stack) lacks NextPackage, so chaining stops with B as head and A remains queued.
    expect(player.nextPackages.length).toBe(1);
    expect(player.nextPackages[0]!.msgId).toBe(NetMsgId.ike_succeed_ack);
    const outer = decodeMsg(encoded);
    const pong = fromBinary(PongSchema, outer.payload);
    const first = decodeMsg(pong.NextPackage);
    expect(first.msgId).toBe(NetMsgId.ike_failed_ack);
    expect(fromBinary(PongSchema, first.payload).ServerTs).toBe(2n);
    expect(fromBinary(PongSchema, first.payload).NextPackage.length).toBe(0);
  });

  test('afterResponse delegates to the player', async () => {
    const session = new GameSession();
    const player = new FakePlayer();
    await session.setPlayer(player);
    await session.afterResponse();
    expect(player.afterResponseCount).toBe(1);
  });

  test('crypto handshake fields and token generation', () => {
    const session = new GameSession();
    const client = generateEcdhKeyPair();

    session.setClientKey(client.publicKey);
    session.generateServerKey();
    session.calculateKey();

    expect(session.clientPublicKey).toEqual(client.publicKey);
    expect(session.serverPublicKey!.length).toBe(65);
    expect(session.serverPublicKey![0]).toBe(0x04);
    expect(session.serverPrivateKey!.length).toBe(32);
    expect(session.key!.length).toBe(32);
    expect([0, 1]).toContain(session.encryptMethod);

    session.token = null;
    session.lastActiveTime = 0;
    const token = session.generateToken();
    expect(session.token as string | null).toBe(token);
    expect(token.length).toBe(88);
    session.updateLastActiveTime();
    expect(session.lastActiveTime).toBeGreaterThan(0);
    session.updateIpAddress('127.0.0.2');
    expect(session.ipAddress).toBe('127.0.0.2');

    session.setPlatform(2);
    expect(session.getPlatformName()).toBe('Android');
    session.setPlatform(999);
    expect(session.getPlatformName()).toBe('Unknown');
  });
});
