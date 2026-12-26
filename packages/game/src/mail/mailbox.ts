import type { GameDoc } from '@nebula/model';
import { getCurrentServerTime, type ItemParamMap } from '@nebula/shared';
import { PlayerChangeInfo } from '../player/player-change-info';
import { GameMail } from './game-mail';
import { docArray, num } from '../doc';

export interface MailboxHost {
  readonly uid: number;
  hasSession(): boolean;
  queueWrite(fn: () => Promise<void>): void;
  replaceOne(collection: string, id: number, doc: GameDoc): Promise<void>;
  updateFields(collection: string, id: number, fields: GameDoc): Promise<void>;
  addItems(items: ItemParamMap, changes?: PlayerChangeInfo): PlayerChangeInfo;
}

export interface MailRecvResult {
  readonly changes: PlayerChangeInfo;
  readonly ids: number[];
}

/** Ported from emu.nebula.game.mail.Mailbox. */
export class Mailbox implements Iterable<GameMail> {
  lastMailId = 0;
  list: GameMail[] = [];
  private newState = false;

  constructor(private readonly host: MailboxHost) {}

  isNewState(): boolean {
    return this.newState;
  }

  clearNewState(): void {
    this.newState = false;
  }

  getMailById(id: number): GameMail | undefined {
    return this.list.find((m) => m.id === id);
  }

  hasNewMail(): boolean {
    return this.list.some((mail) => !mail.read && !mail.recv);
  }

  sendMail(mail: GameMail): void {
    mail.setId(++this.lastMailId);
    this.list.push(mail);

    if (this.host.hasSession()) {
      this.newState = true;
    }

    this.save();
  }

  readMail(id: number, _flag: bigint): boolean {
    const mail = this.getMailById(id);
    if (!mail) return false;

    mail.read = true;
    this.newState = false;
    this.save();
    return true;
  }

  pinMail(id: number, _flag: bigint, pin: boolean): GameMail | null {
    const mail = this.getMailById(id);
    if (!mail) return null;

    mail.pin = pin;
    this.save();
    return mail;
  }

  recvMail(id: number, nowSeconds: number = getCurrentServerTime()): MailRecvResult {
    const mails = this.list.filter(
      (mail) =>
        (id === 0 || mail.id === id) && !mail.recv && mail.hasAttachments() && !mail.isExpired(nowSeconds)
    );
    const changes = new PlayerChangeInfo();
    const ids: number[] = [];
    if (mails.length === 0) {
      return { changes, ids };
    }

    for (const mail of mails) {
      if (mail.attachments) {
        this.host.addItems(mail.attachments, changes);
      }
      mail.recv = true;
      ids.push(mail.id);
    }

    this.save();
    changes.setExtraData(ids);
    changes.setSuccess(true);
    return { changes, ids };
  }

  removeMail(id: number): number[] {
    const isRemoved = (mail: GameMail) => (id === 0 || mail.id === id) && mail.canRemove();
    const removed = this.list.filter(isRemoved).map((mail) => mail.id);
    if (removed.length === 0) return removed;

    this.list = this.list.filter((mail) => !isRemoved(mail));
    this.save();
    return removed;
  }

  sendWelcomeMail(
    welcomeMail:
      | {
          readonly title: string;
          readonly sender: string;
          readonly content: string;
          readonly attachments: readonly { readonly id: number; readonly count: number }[];
        }
      | null
      | undefined
  ): void {
    if (!welcomeMail) return;
    const mail = new GameMail(welcomeMail.title, welcomeMail.sender, welcomeMail.content);
    for (const param of welcomeMail.attachments) {
      mail.addAttachment(param.id, param.count);
    }
    this.sendMail(mail);
  }

  loadFromDocument(doc: GameDoc | null): void {
    if (!doc) {
      this.save();
      return;
    }
    this.lastMailId = num(doc.lastMailId, this.lastMailId);
    this.list = docArray(doc.list).map((item) => GameMail.fromDocument(item));
  }

  toDocument(): GameDoc {
    return {
      _id: this.host.uid,
      lastMailId: this.lastMailId,
      list: this.list.map((m) => m.toDocument()),
    };
  }

  save(): void {
    this.host.queueWrite(() => this.host.replaceOne('mailbox', this.host.uid, this.toDocument()));
  }

  [Symbol.iterator](): Iterator<GameMail> {
    return this.list[Symbol.iterator]();
  }
}
