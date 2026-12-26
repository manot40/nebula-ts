import { create } from '@bufbuild/protobuf';
import { NetMsgId, decodeMessage } from '@nebula/proto';
import { MailPinRequestSchema } from '@nebula/proto/gen/MailPin_pb';
import { MailRecvRespSchema } from '@nebula/proto/gen/MailRecv_pb';
import { MailRemoveRespSchema } from '@nebula/proto/gen/MailRemove_pb';
import { MailRequestSchema, MailsSchema, UI32Schema } from '@nebula/proto/gen/Public_pb';
import { getPlayer } from './helpers';
import type { NetHandler } from './types';

export function registerMailHandlers(handlers: Map<number, NetHandler>): void {
  handlers.set(NetMsgId.mail_list_req, {
    handle(session) {
      const rsp = create(MailsSchema, {
        List: getPlayer(session).mailbox.list.map((mail) => mail.toProto()),
      });
      return session!.encodeMessage(NetMsgId.mail_list_succeed_ack, MailsSchema, rsp);
    },
  });

  handlers.set(NetMsgId.mail_read_req, {
    handle(session, message) {
      const req = decodeMessage(MailRequestSchema, message);
      const ok = getPlayer(session).mailbox.readMail(req.Id, req.Flag);
      if (!ok) {
        return session!.encodeMsg(NetMsgId.mail_read_failed_ack);
      }
      return session!.encodeMessage(
        NetMsgId.mail_read_succeed_ack,
        UI32Schema,
        create(UI32Schema, { Value: req.Id })
      );
    },
  });

  handlers.set(NetMsgId.mail_recv_req, {
    handle(session, message) {
      const req = decodeMessage(MailRequestSchema, message);
      const { changes, ids } = getPlayer(session).mailbox.recvMail(req.Id);
      const rsp = create(MailRecvRespSchema, {
        Ids: ids,
        Items: changes.toProto(),
      });
      return session!.encodeMessage(NetMsgId.mail_recv_succeed_ack, MailRecvRespSchema, rsp);
    },
  });

  handlers.set(NetMsgId.mail_pin_req, {
    handle(session, message) {
      const req = decodeMessage(MailPinRequestSchema, message);
      const mail = getPlayer(session).mailbox.pinMail(req.Id, req.Flag, req.Pin);
      if (!mail) {
        return session!.encodeMsg(NetMsgId.mail_pin_failed_ack);
      }
      const rsp = create(MailPinRequestSchema, {
        Id: mail.id,
        Flag: mail.flag,
        Pin: mail.pin,
      });
      return session!.encodeMessage(NetMsgId.mail_pin_succeed_ack, MailPinRequestSchema, rsp);
    },
  });

  handlers.set(NetMsgId.mail_remove_req, {
    handle(session, message) {
      const req = decodeMessage(MailRequestSchema, message);
      const removed = getPlayer(session).mailbox.removeMail(req.Id);
      const rsp = create(MailRemoveRespSchema, { Ids: removed });
      return session!.encodeMessage(NetMsgId.mail_remove_succeed_ack, MailRemoveRespSchema, rsp);
    },
  });
}
