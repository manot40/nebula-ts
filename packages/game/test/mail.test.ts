import { describe, expect, test } from 'bun:test';
import type { GameDoc } from '@nebula/model';
import { getCurrentServerTime } from '@nebula/shared';
import { GameMail } from '../src/mail/game-mail';
import { Mailbox, type MailboxHost } from '../src/mail/mailbox';
import { PlayerChangeInfo } from '../src/player/player-change-info';

function createHost() {
  const writes: Array<() => Promise<void>> = [];
  const addedItems: Array<{ id: number; count: number }> = [];
  const store = new Map<string, GameDoc>();
  let hasSession = true;

  const host: MailboxHost = {
    uid: 10001,
    hasSession: () => hasSession,
    queueWrite: (fn) => writes.push(fn),
    replaceOne: async (col, id, doc) => {
      store.set(`${col}:${id}`, structuredClone(doc));
    },
    updateFields: async (col, id, fields) => {
      const key = `${col}:${id}`;
      const existing = store.get(key) ?? { _id: id };
      store.set(key, { ...existing, ...structuredClone(fields) });
    },
    addItems: (items) => {
      for (const [id, count] of items.entries()) {
        addedItems.push({ id, count });
      }
      return new PlayerChangeInfo().setSuccess(true);
    },
  };

  return {
    host,
    addedItems,
    store,
    setHasSession: (v: boolean) => {
      hasSession = v;
    },
    flush: async () => {
      while (writes.length > 0) {
        const fn = writes.shift()!;
        await fn();
      }
    },
  };
}

describe('Mailbox', () => {
  test('sendMail assigns id, adds to list, and sets newState when session is connected', () => {
    const ctx = createHost();
    const mailbox = new Mailbox(ctx.host);

    const mail = new GameMail('System', 'Welcome', 'Hello!');
    mail.addAttachment(1001, 50);
    mailbox.sendMail(mail);

    expect(mail.id).toBe(1);
    expect(mailbox.list.length).toBe(1);
    expect(mailbox.isNewState()).toBe(true);
    expect(mailbox.hasNewMail()).toBe(true);

    const offlineCtx = createHost();
    offlineCtx.setHasSession(false);
    const offlineMailbox = new Mailbox(offlineCtx.host);
    offlineMailbox.sendMail(new GameMail('System', 'Offline', 'No dot'));
    expect(offlineMailbox.isNewState()).toBe(false);
  });

  test('readMail marks mail read and clears newState', () => {
    const ctx = createHost();
    const mailbox = new Mailbox(ctx.host);
    const mail = new GameMail('System', 'Notice', 'Read me');
    mailbox.sendMail(mail);

    expect(mailbox.readMail(999, 0n)).toBe(false);
    expect(mailbox.isNewState()).toBe(true);

    expect(mailbox.readMail(mail.id, 0n)).toBe(true);
    expect(mail.read).toBe(true);
    expect(mailbox.isNewState()).toBe(false);
  });

  test('recvMail grants attachments once and rejects already-claimed and expired mail with zero partial grants', () => {
    const ctx = createHost();
    const mailbox = new Mailbox(ctx.host);
    const now = getCurrentServerTime();

    const valid = new GameMail('System', 'Gift', 'Valid');
    valid.addAttachment(1001, 100);
    valid.addAttachment(1002, 5);
    mailbox.sendMail(valid);

    const expired = new GameMail('System', 'Old', 'Expired');
    expired.addAttachment(9999, 500);
    expired.expiry = now - 10;
    mailbox.sendMail(expired);

    // Reject expired individually with zero grants
    const expiredRes = mailbox.recvMail(expired.id);
    expect(expiredRes.ids).toEqual([]);
    expect(ctx.addedItems).toEqual([]);
    expect(expired.recv).toBe(false);

    // Claim all skips expired mail and grants valid once
    const claimAll = mailbox.recvMail(0);
    expect(claimAll.ids).toEqual([valid.id]);
    expect(ctx.addedItems).toEqual([
      { id: 1001, count: 100 },
      { id: 1002, count: 5 },
    ]);
    expect(valid.recv).toBe(true);
    expect(expired.recv).toBe(false);

    // Claiming again yields nothing
    ctx.addedItems.length = 0;
    const second = mailbox.recvMail(valid.id);
    expect(second.ids).toEqual([]);
    expect(ctx.addedItems).toEqual([]);
  });

  test('pinMail toggles pin and removeMail refuses pinned or unclaimed mail', () => {
    const ctx = createHost();
    const mailbox = new Mailbox(ctx.host);

    const mail = new GameMail('System', 'Keep', 'Body');
    mail.addAttachment(1001, 10);
    mailbox.sendMail(mail);

    // Unclaimed mail cannot be removed even if unread is flipped? Wait: unread + unrecv -> cannot remove
    expect(mailbox.removeMail(mail.id)).toEqual([]);

    // Claimed and pinned -> cannot remove
    mailbox.recvMail(mail.id);
    expect(mailbox.pinMail(mail.id, 0n, true)?.pin).toBe(true);
    expect(mailbox.removeMail(mail.id)).toEqual([]);

    // Unpin toggles pin to false and allows removal
    expect(mailbox.pinMail(mail.id, 0n, false)?.pin).toBe(false);
    expect(mailbox.removeMail(mail.id)).toEqual([mail.id]);
    expect(mailbox.list.length).toBe(0);
  });

  test('round-trips through toDocument / loadFromDocument', () => {
    const ctx = createHost();
    const mailbox = new Mailbox(ctx.host);
    const mail = new GameMail('GM', 'Test', 'Roundtrip');
    mail.addAttachment(2001, 3);
    mail.read = true;
    mail.pin = true;
    mailbox.sendMail(mail);

    const doc = mailbox.toDocument();
    const restored = new Mailbox(ctx.host);
    restored.loadFromDocument(doc);

    expect(restored.lastMailId).toBe(1);
    expect(restored.list.length).toBe(1);
    expect(restored.list[0]?.author).toBe('GM');
    expect(restored.list[0]?.subject).toBe('Test');
    expect(restored.list[0]?.desc).toBe('Roundtrip');
    expect(restored.list[0]?.read).toBe(true);
    expect(restored.list[0]?.pin).toBe(true);
    expect(restored.list[0]?.attachments?.get(2001)).toBe(3);
  });
});
