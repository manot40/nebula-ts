import { create } from '@bufbuild/protobuf';
import { NetMsgId } from '@nebula/proto';
import { MailPinRequestSchema } from '@nebula/proto/gen/MailPin_pb';
import { MailRecvRespSchema } from '@nebula/proto/gen/MailRecv_pb';
import { MailRemoveRespSchema } from '@nebula/proto/gen/MailRemove_pb';
import { MailRequestSchema, MailsSchema, UI32Schema } from '@nebula/proto/gen/Public_pb';
import { onPlayer, type PacketRoute } from '../packet/route';

export const mailRoutes: readonly PacketRoute[] = [
  onPlayer(NetMsgId.mail_list_req, ({ session, player }) => {
    const rsp = create(MailsSchema, {
      List: player.mailbox.list.map((mail) => mail.toProto()),
    });
    return session.encodeMessage(NetMsgId.mail_list_succeed_ack, MailsSchema, rsp);
  }),

  onPlayer(NetMsgId.mail_read_req, MailRequestSchema, ({ session, player, req }) => {
    const ok = player.mailbox.readMail(req.Id, req.Flag);
    if (!ok) {
      return session.encodeMsg(NetMsgId.mail_read_failed_ack);
    }
    return session.encodeMessage(
      NetMsgId.mail_read_succeed_ack,
      UI32Schema,
      create(UI32Schema, { Value: req.Id })
    );
  }),

  onPlayer(NetMsgId.mail_recv_req, MailRequestSchema, ({ session, player, req }) => {
    const { changes, ids } = player.mailbox.recvMail(req.Id);
    const rsp = create(MailRecvRespSchema, {
      Ids: ids,
      Items: changes.toProto(),
    });
    return session.encodeMessage(NetMsgId.mail_recv_succeed_ack, MailRecvRespSchema, rsp);
  }),

  onPlayer(NetMsgId.mail_pin_req, MailPinRequestSchema, ({ session, player, req }) => {
    const mail = player.mailbox.pinMail(req.Id, req.Flag, req.Pin);
    if (!mail) {
      return session.encodeMsg(NetMsgId.mail_pin_failed_ack);
    }
    const rsp = create(MailPinRequestSchema, {
      Id: mail.id,
      Flag: mail.flag,
      Pin: mail.pin,
    });
    return session.encodeMessage(NetMsgId.mail_pin_succeed_ack, MailPinRequestSchema, rsp);
  }),

  onPlayer(NetMsgId.mail_remove_req, MailRequestSchema, ({ session, player, req }) => {
    const removed = player.mailbox.removeMail(req.Id);
    const rsp = create(MailRemoveRespSchema, { Ids: removed });
    return session.encodeMessage(NetMsgId.mail_remove_succeed_ack, MailRemoveRespSchema, rsp);
  }),
];
