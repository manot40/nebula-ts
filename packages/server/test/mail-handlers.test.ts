import { describe, expect, test } from 'bun:test';
import { GameMail } from '@nebula/game';
import { NetMsgId } from '@nebula/proto';
import { MailPinRequestSchema } from '@nebula/proto/gen/MailPin_pb';
import { MailRecvRespSchema } from '@nebula/proto/gen/MailRecv_pb';
import { MailRemoveRespSchema } from '@nebula/proto/gen/MailRemove_pb';
import { MailRequestSchema, MailsSchema, UI32Schema } from '@nebula/proto/gen/Public_pb';
import { PacketTestHarness, create } from './harness';

describe('mail handlers', () => {
  test('send sets State.Mail.New, list/read/pin/recv/remove round-trip cleanly', async () => {
    const client = await PacketTestHarness.createClient();
    const player = client.player;
    player.mailbox.list = []; // drop the welcome mail
    const mail = new GameMail('System', 'Welcome', 'Enjoy your stay');
    mail.addAttachment(1, 100);
    player.mailbox.sendMail(mail);
    await player.afterResponse();

    expect(player.toProto().State?.Mail?.New).toBe(true);

    // List
    const listResp = await client.sendEmpty(NetMsgId.mail_list_req);
    expect(listResp.msgId).toBe(NetMsgId.mail_list_succeed_ack);
    const mails = listResp.parse(MailsSchema);
    expect(mails.List.length).toBe(1);
    expect(mails.List[0]?.Subject).toBe('Welcome');

    // Read clears newState
    const readResp = await client.send(
      NetMsgId.mail_read_req,
      MailRequestSchema,
      create(MailRequestSchema, { Id: mail.id, Flag: 0n })
    );
    expect(readResp.msgId).toBe(NetMsgId.mail_read_succeed_ack);
    expect(readResp.parse(UI32Schema).Value).toBe(mail.id);
    expect(player.toProto().State?.Mail?.New).toBe(false);

    // Pin on/off
    const pinOn = await client.send(
      NetMsgId.mail_pin_req,
      MailPinRequestSchema,
      create(MailPinRequestSchema, { Id: mail.id, Flag: 0n, Pin: true })
    );
    expect(pinOn.msgId).toBe(NetMsgId.mail_pin_succeed_ack);
    expect(pinOn.parse(MailPinRequestSchema).Pin).toBe(true);

    // Remove fails while pinned
    const blockedRemove = await client.send(
      NetMsgId.mail_remove_req,
      MailRequestSchema,
      create(MailRequestSchema, { Id: mail.id, Flag: 0n })
    );
    expect(blockedRemove.msgId).toBe(NetMsgId.mail_remove_succeed_ack);
    expect(blockedRemove.parse(MailRemoveRespSchema).Ids).toEqual([]);

    // Recv grants once
    const goldBefore = player.inventory.getResourceCount(1);
    const recvResp = await client.send(
      NetMsgId.mail_recv_req,
      MailRequestSchema,
      create(MailRequestSchema, { Id: mail.id, Flag: 0n })
    );
    expect(recvResp.msgId).toBe(NetMsgId.mail_recv_succeed_ack);
    expect(recvResp.parse(MailRecvRespSchema).Ids).toEqual([mail.id]);
    expect(player.inventory.getResourceCount(1)).toBe(goldBefore + 100);

    // Unpin and remove
    const pinOff = await client.send(
      NetMsgId.mail_pin_req,
      MailPinRequestSchema,
      create(MailPinRequestSchema, { Id: mail.id, Flag: 0n, Pin: false })
    );
    expect(pinOff.msgId).toBe(NetMsgId.mail_pin_succeed_ack);
    expect(pinOff.parse(MailPinRequestSchema).Pin).toBe(false);

    const removeResp = await client.send(
      NetMsgId.mail_remove_req,
      MailRequestSchema,
      create(MailRequestSchema, { Id: mail.id, Flag: 0n })
    );
    expect(removeResp.msgId).toBe(NetMsgId.mail_remove_succeed_ack);
    expect(removeResp.parse(MailRemoveRespSchema).Ids).toEqual([mail.id]);
  });
});
