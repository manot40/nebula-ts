import type { GameDoc } from '@nebula/model';
import { getCurrentServerTime, type ItemParamMap } from '@nebula/shared';
import { PlayerChangeInfo } from '../player/player-change-info';
import { GameMail } from './game-mail';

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
    const mails: GameMail[] = [];
    if (id === 0) {
      for (const mail of this.list) {
        if (!mail.recv && mail.hasAttachments() && !mail.isExpired(nowSeconds)) {
          mails.push(mail);
        }
      }
    } else {
      const mail = this.getMailById(id);
      if (mail && !mail.recv && mail.hasAttachments() && !mail.isExpired(nowSeconds)) {
        mails.push(mail);
      }
    }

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
    let toRemove: Set<GameMail>;
    if (id === 0) {
      toRemove = new Set(this.list.filter((m) => m.canRemove()));
    } else {
      const mail = this.getMailById(id);
      toRemove = mail && mail.canRemove() ? new Set([mail]) : new Set();
    }

    if (toRemove.size === 0) {
      return [];
    }

    const removed: number[] = [];
    this.list = this.list.filter((mail) => {
      if (toRemove.has(mail)) {
        removed.push(mail.id);
        return false;
      }
      return true;
    });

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
    if (typeof doc.lastMailId === 'number') {
      this.lastMailId = doc.lastMailId;
    }
    if (Array.isArray(doc.list)) {
      this.list = doc.list
        .filter((item): item is GameDoc => typeof item === 'object' && item !== null && !Array.isArray(item))
        .map((item) => GameMail.fromDocument(item));
    } else {
      this.list = [];
    }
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
