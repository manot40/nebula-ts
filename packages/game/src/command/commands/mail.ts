import { parseSafeInt } from '@nebula/shared';
import { GameMail } from '../../mail/game-mail';
import type { CommandHandler } from '../command-manager';

const USAGE_TEXT = 'Usage: /mail "subject" "body" [itemId xQty | itemId:qty ...]';
const QUOTED_TEXT = /"([^"]*)"/g;

function isIntegerToken(token: string): boolean {
  return /^\d+$/.test(token);
}

function addAttachment(mail: GameMail, itemId: number, quantity: number): void {
  if (itemId <= 0) return;
  mail.addAttachment(itemId, Math.max(quantity, 1));
}

function parseAttachments(attachmentSection: string, mail: GameMail): void {
  if (attachmentSection.trim().length === 0) return;

  let pendingItemId: number | null = null;
  for (const token of attachmentSection.split(/\s+/)) {
    if (token.length === 0) continue;

    if (token.includes(':') || token.includes(',')) {
      const split = token.split(/[:,]/, 2);
      const itemId = parseSafeInt(split[0]);
      const qty = split.length > 1 ? parseSafeInt(split[1]) : 1;
      addAttachment(mail, itemId, qty);
      pendingItemId = null;
      continue;
    }

    if (token.startsWith('x') && token.length > 1) {
      if (pendingItemId === null) continue;
      addAttachment(mail, pendingItemId, parseSafeInt(token.slice(1)));
      pendingItemId = null;
      continue;
    }

    if (isIntegerToken(token)) {
      if (pendingItemId !== null) {
        addAttachment(mail, pendingItemId, 1);
      }
      const itemId = parseSafeInt(token);
      if (itemId <= 0) {
        pendingItemId = null;
        continue;
      }
      pendingItemId = itemId;
    }
  }

  if (pendingItemId !== null) {
    addAttachment(mail, pendingItemId, 1);
  }
}

/** Ported from emu.nebula.command.commands.MailCommand. */
export const mailCommand: CommandHandler = {
  label: 'mail',
  aliases: ['m'],
  permission: 'player.mail',
  requireTarget: true,
  desc: '!mail "subject" "body" [itemId xQty | itemId:qty ...] = Sends the targeted player a system mail. The subject and body must be wrapped in quotes, and attachments are optional.',
  execute(args) {
    const target = args.target;
    if (!target) {
      return 'Error - Targeted player not found or offline';
    }

    const rawInput = args.raw.trim();
    if (rawInput.length === 0) {
      return USAGE_TEXT;
    }

    QUOTED_TEXT.lastIndex = 0;
    const first = QUOTED_TEXT.exec(rawInput);
    if (!first) {
      return USAGE_TEXT;
    }
    const subject = (first[1] ?? '').trim();

    const second = QUOTED_TEXT.exec(rawInput);
    if (!second) {
      return 'Mail body must be wrapped in quotes after the subject.';
    }
    let body = (second[1] ?? '').trim();
    const attachmentStartIndex = QUOTED_TEXT.lastIndex;

    if (subject.length === 0) {
      return 'Mail subject cannot be empty.';
    }
    if (body.length === 0) {
      body = ' ';
    }

    const author = args.sender ? args.sender.name : 'System';
    const mail = new GameMail(author, subject, body);
    const attachmentSection =
      rawInput.length > attachmentStartIndex ? rawInput.slice(attachmentStartIndex).trim() : '';
    parseAttachments(attachmentSection, mail);

    target.mailbox.sendMail(mail);
    return `Mail sent to ${target.name} with subject "${subject}".`;
  },
};
