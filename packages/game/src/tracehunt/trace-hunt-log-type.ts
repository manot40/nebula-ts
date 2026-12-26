/** Ported from emu.nebula.game.tracehunt.TraceHuntLogType. */
export const TraceHuntLogType = {
  TraceStart: 1,
  Tracing: 2,
  TraceBeforeEnd: 3,
  TraceEnd: 4,
  TraceInterrupt: 5,
  TraceRestart: 6,
  HuntBeforeStart: 7,
  HuntStart: 8,
  HuntPlayer: 9,
  HuntNPC: 10,
  HuntPlayerFatal: 11,
  HuntNPCFatal: 12,
  HuntEnd: 13,
  Settlement: 14,
  HuntAfterStart: 15,
  HuntInterrupt: 16,
} as const;
export type TraceHuntLogType = (typeof TraceHuntLogType)[keyof typeof TraceHuntLogType];
