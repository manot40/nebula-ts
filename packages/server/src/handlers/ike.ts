import { create } from '@bufbuild/protobuf';
import { NetMsgId, decodeMessage } from '@nebula/proto';
import { IKEReqSchema, IKERespSchema } from '@nebula/proto/gen/Ike_pb';
import { getCurrentServerTime } from '@nebula/shared';
import { GameSession } from '../session';
import type { AppServices } from '../context';
import { onPublic, type PacketRoute } from '../packet/route';

export function ikeRoutes(deps: Pick<AppServices, 'gameContext'>): PacketRoute[] {
  return [
    onPublic(NetMsgId.ike_req, (session, body) => {
      if (session !== null) {
        return session.encodeMsg(NetMsgId.ike_failed_ack);
      }

      const request = decodeMessage(IKEReqSchema, body);

      const newSession = new GameSession();
      newSession.setClientKey(request.PubKey);
      newSession.generateServerKey();
      newSession.calculateKey();

      deps.gameContext.generateSessionToken(newSession);

      const response = create(IKERespSchema, {
        Token: newSession.token ?? '',
        Cipher: 0, // AES-GCM; Java also offers ChaCha20 (1), which is far slower here
        ServerTs: BigInt(getCurrentServerTime()),
        PubKey: newSession.serverPublicKey ?? new Uint8Array(0),
      });

      return newSession.encodeMessage(NetMsgId.ike_succeed_ack, IKERespSchema, response);
    }),
  ];
}
