import { createHash, randomBytes } from 'node:crypto';
import { create, type DescMessage, type MessageShape } from '@bufbuild/protobuf';
import {
  NetMsgId,
  appendNextPackageField,
  encodeMessage as encodeFrameMessage,
  encodeMsg as encodeFrame,
  hasNextPackageField,
  setNextPackage,
  type NetMsgPacket,
} from '@nebula/proto';
import { Platform } from '@nebula/proto/gen/Pb_pb';
import { NilSchema, MailStateSchema } from '@nebula/proto/gen/Public_pb';
import { generateEcdhKeyPair, generateKey } from '@nebula/shared';
import type { AccountRecord, AccountStore } from '@nebula/model';
import type { Player, PlayerModule } from '@nebula/game';
import type { AppConfig } from '@nebula/shared';
import type { SessionContext as GameSessionContext } from '@nebula/game';

export interface SessionAccount {
  readonly uid: string;
}

export interface SessionLoginDeps {
  readonly accountStore: AccountStore;
  readonly playerModule: PlayerModule;
  readonly config: AppConfig;
}

export interface SessionMailbox {
  isNewState(): boolean;
  clearNewState(): void;
}

export interface SessionCharacterStorage {
  checkPlayerState(): void;
}

export interface SessionPlayer {
  readonly nextPackages: NetMsgPacket[];
  readonly mailbox?: SessionMailbox | null | undefined;
  readonly characters?: SessionCharacterStorage | null | undefined;
  hasNextPackages(): boolean;
  addNextPackage<Desc extends DescMessage>(msgId: number, schema: Desc, message: MessageShape<Desc>): void;
  afterResponse(): void | Promise<void>;
  setSession(session: GameSession | null): void;
  getSession(): GameSession | null;
  onLogin(): void | Promise<void>;
  checkResetDailies?(): void;
}

export class GameSession implements GameSessionContext {
  token: string | null = null;
  account: AccountRecord | SessionAccount | null = null;
  ipAddress = '';
  platform = -1;

  // 0 = AES-GCM, 1 = ChaCha20-Poly1305
  encryptMethod = 0;
  clientPublicKey: Uint8Array | null = null;
  serverPublicKey: Uint8Array | null = null;
  serverPrivateKey: Uint8Array | null = null;
  key: Uint8Array | null = null;

  remove = false;
  lastActiveTime: number;

  private playerValue: SessionPlayer | null = null;

  constructor() {
    this.lastActiveTime = Date.now();
  }

  get player(): SessionPlayer | null {
    return this.playerValue;
  }

  hasPlayer(): boolean {
    return this.playerValue !== null;
  }

  async setPlayer(player: SessionPlayer): Promise<void> {
    this.playerValue = player;
    player.setSession(this);
    await player.onLogin();
  }

  async login(loginToken: string, deps: SessionLoginDeps): Promise<boolean> {
    if (this.account !== null) {
      return false;
    }

    const account = await deps.accountStore.getByLoginToken(loginToken);
    if (account === null) {
      return false;
    }
    this.account = account;

    let player: Player | null = await deps.playerModule.loadPlayer(account);
    if (player === null && deps.config.serverOptions.skipIntro) {
      player = await deps.playerModule.createPlayer(account, 'Player', false);
    }

    if (player !== null) {
      await this.setPlayer(player as unknown as SessionPlayer);
    }
    return true;
  }

  clearPlayer(): void {
    if (this.playerValue === null) {
      return;
    }
    const player = this.playerValue;
    this.playerValue = null;
    if (player.getSession() === this) {
      player.setSession(null);
    }
    this.remove = true;
  }

  setPlatform(platform: number): void {
    this.platform = platform;
  }

  getPlatformName(): string {
    const name = (Platform as unknown as Record<number, string | undefined>)[this.platform];
    return name ?? 'Unknown';
  }

  setClientKey(key: Uint8Array): void {
    this.clientPublicKey = new Uint8Array(key);
  }

  generateServerKey(): void {
    const pair = generateEcdhKeyPair();
    this.serverPrivateKey = pair.privateKey;
    this.serverPublicKey = pair.publicKey;
  }

  calculateKey(): void {
    if (this.clientPublicKey === null || this.serverPublicKey === null || this.serverPrivateKey === null) {
      throw new Error('ECDH keys are not initialized');
    }
    this.key = generateKey(this.clientPublicKey, this.serverPublicKey, this.serverPrivateKey);
    // Prefer native OpenSSL AES-GCM (0); ChaCha20 (1) remains supported for decrypt/parity.
    this.encryptMethod = 0;
  }

  generateToken(): string {
    const temp = `${Date.now()}:${randomBytes(64).toString('hex')}`;
    this.token = createHash('sha512').update(temp).digest('base64');
    return this.token;
  }

  updateLastActiveTime(): void {
    this.lastActiveTime = Date.now();
  }

  updateIpAddress(ip: string): void {
    this.ipAddress = ip;
  }

  /**
   * Encodes a protobuf message response, chaining pending player notifications
   * onto its `nextPackage` field before serialization.
   */
  encodeMessage<Desc extends DescMessage>(
    msgId: number,
    schema: Desc,
    message: MessageShape<Desc>
  ): Uint8Array {
    if (this.playerValue !== null) {
      this.checkPlayerStates();
      if (this.playerValue.hasNextPackages() && hasNextPackageField(message)) {
        const chain = this.buildNextPackageChain();
        if (chain !== null) {
          setNextPackage(message, chain);
        }
      }
    }
    return encodeFrameMessage(msgId, schema, message);
  }

  /**
   * Encodes a response from already-serialized payload bytes, or a payload-less
   * response. Pending notifications are chained in a `Nil` proto when no payload
   * is present, matching Java's GameSession.encodeMsg(int).
   */
  encodeMsg(msgId: number, payload?: Uint8Array): Uint8Array {
    if (this.playerValue !== null) {
      this.checkPlayerStates();
      if (this.playerValue.hasNextPackages()) {
        if (payload === undefined || payload.length === 0) {
          const nil = create(NilSchema, {});
          const chain = this.buildNextPackageChain();
          if (chain !== null) {
            setNextPackage(nil, chain);
          }
          return encodeFrameMessage(msgId, NilSchema, nil);
        }

        const chain = this.buildNextPackageChain();
        if (chain !== null) {
          return encodeFrame(msgId, appendNextPackageField(payload, chain));
        }
      }
    }
    return encodeFrame(msgId, payload);
  }

  private checkPlayerStates(): void {
    const player = this.playerValue;
    if (player === null) {
      return;
    }

    const mailbox = player.mailbox;
    if (mailbox && mailbox.isNewState()) {
      mailbox.clearNewState();
      player.addNextPackage(
        NetMsgId.mail_state_notify,
        MailStateSchema,
        create(MailStateSchema, { New: true })
      );
    }

    player.characters?.checkPlayerState();
  }

  /**
   * Consumes queued player notifications (stack top first), chaining each
   * packet after the older ones so the client receives them in push order.
   */
  private buildNextPackageChain(): Uint8Array | null {
    const player = this.playerValue;
    if (player === null) {
      return null;
    }

    const stack = player.nextPackages;
    let currentPacket: NetMsgPacket | null = null;
    let acc: Uint8Array | null = null;

    while (stack.length > 0) {
      if (currentPacket !== null && !currentPacket.supportsNextPackage) {
        break;
      }

      const nextPacket = stack.pop();
      if (!nextPacket) {
        break;
      }

      if (currentPacket === null) {
        currentPacket = nextPacket;
        acc = currentPacket.toByteArray();
        continue;
      }

      acc = nextPacket.toByteArray(acc ?? undefined);
      currentPacket = nextPacket;
    }

    return acc;
  }

  async afterResponse(): Promise<void> {
    if (this.playerValue !== null) {
      await this.playerValue.afterResponse();
    }
  }
}
