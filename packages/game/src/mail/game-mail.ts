import { create } from '@bufbuild/protobuf';
import type { GameDoc } from '@nebula/model';
import { ItemTplSchema, MailSchema, type Mail } from '@nebula/proto/gen/Public_pb';
import { ItemParamMap, getCurrentServerTime } from '@nebula/shared';

const THIRTY_DAYS_SECONDS = 30 * 24 * 60 * 60;

/** Ported from emu.nebula.game.mail.GameMail. */
export class GameMail {
  id = 0;
  author: string;
  subject: string;
  desc: string;
  attachments: ItemParamMap | null = null;

  read = false;
  recv = false;
  pin = false;

  flag = 0n;
  time: number;
  expiry: number;

  constructor(author = '', subject = '', desc = '') {
    this.author = author;
    this.subject = subject;
    this.desc = desc;
    this.time = getCurrentServerTime();
    this.expiry = this.time + THIRTY_DAYS_SECONDS;
  }

  setId(id: number): void {
    if (this.id === 0) {
      this.id = id;
    }
  }

  hasAttachments(): boolean {
    return this.attachments !== null && this.attachments.size > 0;
  }

  isExpired(nowSeconds: number = getCurrentServerTime()): boolean {
    return this.expiry > 0 && nowSeconds >= this.expiry;
  }

  canRemove(): boolean {
    return (this.read || (this.hasAttachments() && this.recv)) && !this.pin;
  }

  addAttachment(itemId: number, count: number): void {
    if (this.attachments === null) {
      this.attachments = new ItemParamMap();
    }
    this.attachments.add(itemId, count);
  }

  toDocument(): GameDoc {
    const doc: GameDoc = {
      id: this.id,
      author: this.author,
      subject: this.subject,
      desc: this.desc,
      read: this.read,
      recv: this.recv,
      pin: this.pin,
      flag: this.flag,
      time: this.time,
      expiry: this.expiry,
    };
    if (this.attachments !== null) {
      const attObj: GameDoc = {};
      for (const [k, v] of this.attachments.entries()) {
        attObj[String(k)] = v;
      }
      doc.attachments = attObj;
    }
    return doc;
  }

  static fromDocument(doc: GameDoc): GameMail {
    const author = typeof doc.author === 'string' ? doc.author : '';
    const subject = typeof doc.subject === 'string' ? doc.subject : '';
    const desc = typeof doc.desc === 'string' ? doc.desc : '';
    const mail = new GameMail(author, subject, desc);
    if (typeof doc.id === 'number') mail.id = doc.id;
    mail.read = doc.read === true;
    mail.recv = doc.recv === true;
    mail.pin = doc.pin === true;
    if (typeof doc.flag === 'bigint') mail.flag = doc.flag;
    else if (typeof doc.flag === 'number') mail.flag = BigInt(doc.flag);
    if (typeof doc.time === 'number') mail.time = doc.time;
    else if (typeof doc.time === 'bigint') mail.time = Number(doc.time);
    if (typeof doc.expiry === 'number') mail.expiry = doc.expiry;
    else if (typeof doc.expiry === 'bigint') mail.expiry = Number(doc.expiry);

    if (doc.attachments && typeof doc.attachments === 'object' && !Array.isArray(doc.attachments)) {
      const map = new ItemParamMap();
      for (const [k, v] of Object.entries(doc.attachments as GameDoc)) {
        const itemId = Number(k);
        if (Number.isInteger(itemId) && typeof v === 'number') {
          map.add(itemId, v);
        }
      }
      if (map.size > 0) {
        mail.attachments = map;
      }
    }
    return mail;
  }

  toProto(): Mail {
    return create(MailSchema, {
      Id: this.id,
      Author: this.author,
      Subject: this.subject,
      Desc: this.desc,
      Time: BigInt(this.time),
      Read: this.read,
      Recv: this.recv,
      Pin: this.pin,
      Flag: this.flag,
      Deadline: BigInt(this.expiry),
      Attachments: this.attachments
        ? [...this.attachments.entries()].map(([Tid, Qty]) => create(ItemTplSchema, { Tid, Qty }))
        : [],
    });
  }
}
