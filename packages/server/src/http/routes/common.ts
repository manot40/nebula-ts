import { getDisplayAddress } from '@nebula/shared';
import type { LoginContext } from '../../context';
import { getAuthorizationChannel, jsonResponse } from './util';
import {
  COMMON_CLIENT_CODE,
  COMMON_CONFIG_CN,
  COMMON_CONFIG_OS,
  COMMON_VERSION,
  OK_EMPTY,
} from './static-json';

export function handleCommonConfig(request: Request, ctx: LoginContext): Response {
  const displayAddress = getDisplayAddress(ctx.config.httpServer);
  const channel = getAuthorizationChannel(request);
  const template = channel === 'official' ? COMMON_CONFIG_CN : COMMON_CONFIG_OS;
  return jsonResponse(template.replaceAll('${url}', displayAddress));
}

export function handleCommonClientCode(): Response {
  return jsonResponse(COMMON_CLIENT_CODE);
}

export function handleCommonVersion(): Response {
  return jsonResponse(COMMON_VERSION);
}

export function handleOkEmpty(): Response {
  return jsonResponse(OK_EMPTY);
}
