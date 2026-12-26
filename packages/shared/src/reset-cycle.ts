import { REFRESH_TYPE_DAILY, REFRESH_TYPE_MONTHLY, REFRESH_TYPE_WEEKLY } from './constants';

export enum ResetCycle {
  DAILY = 'DAILY',
  WEEKLY = 'WEEKLY',
  MONTHLY = 'MONTHLY',
}

export function fromRefreshType(refreshType: number): ResetCycle | null {
  switch (refreshType) {
    case REFRESH_TYPE_DAILY:
      return ResetCycle.DAILY;
    case REFRESH_TYPE_WEEKLY:
      return ResetCycle.WEEKLY;
    case REFRESH_TYPE_MONTHLY:
      return ResetCycle.MONTHLY;
    default:
      return null;
  }
}

export function getCurrentServerTime(): number {
  return Math.floor(Date.now() / 1000);
}

interface CalendarParts {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
}

const formatterCache = new Map<string, Intl.DateTimeFormat>();

function getFormatter(timeZone: string): Intl.DateTimeFormat {
  let formatter = formatterCache.get(timeZone);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat('en-US', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hourCycle: 'h23',
    });
    formatterCache.set(timeZone, formatter);
  }
  return formatter;
}

function getCalendarParts(epochSeconds: number, timeZone?: string): CalendarParts {
  if (timeZone === undefined) {
    const date = new Date(epochSeconds * 1000);
    return {
      year: date.getFullYear(),
      month: date.getMonth() + 1,
      day: date.getDate(),
      hour: date.getHours(),
      minute: date.getMinutes(),
      second: date.getSeconds(),
    };
  }

  const parts = getFormatter(timeZone).formatToParts(epochSeconds * 1000);
  const values: Record<string, number> = {};
  for (const part of parts) {
    if (part.type !== 'literal') {
      values[part.type] = Number(part.value);
    }
  }
  return {
    year: values.year ?? 1970,
    month: values.month ?? 1,
    day: values.day ?? 1,
    hour: values.hour ?? 0,
    minute: values.minute ?? 0,
    second: values.second ?? 0,
  };
}

function utcEpochSeconds(parts: CalendarParts): number {
  return Math.floor(
    Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute, parts.second) / 1000
  );
}

function timeZoneOffsetSeconds(epochSeconds: number, timeZone: string): number {
  return utcEpochSeconds(getCalendarParts(epochSeconds, timeZone)) - epochSeconds;
}

/** Returns a DateParts-like UTC calendar object from an epoch day. */
export function datePartsFromEpochDay(epochDay: number): { year: number; month: number; day: number } {
  const date = new Date(epochDay * 86_400_000);
  return { year: date.getUTCFullYear(), month: date.getUTCMonth() + 1, day: date.getUTCDate() };
}

export function epochDayFromParts(year: number, month: number, day: number): number {
  return Math.floor(Date.UTC(year, month - 1, day) / 86_400_000);
}

export function getWeeks(epochDays: number): number {
  return Math.floor((epochDays + 3) / 7);
}

export function getMonths(epochDays: number): number {
  const date = new Date(epochDays * 86_400_000);
  return (date.getUTCFullYear() - 1970) * 12 + date.getUTCMonth();
}

export function getDaysOfMonth(epochDays: number): number {
  const date = new Date(epochDays * 86_400_000);
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 0)).getUTCDate();
}

function getShiftedResetDate(
  nowSeconds: number,
  resetHour: number,
  timeZone?: string
): { year: number; month: number; day: number } {
  const parts = getCalendarParts(nowSeconds - resetHour * 3600, timeZone);
  return { year: parts.year, month: parts.month, day: parts.day };
}

function addDays(
  date: { year: number; month: number; day: number },
  days: number
): { year: number; month: number; day: number } {
  const shifted = new Date(Date.UTC(date.year, date.month - 1, date.day + days));
  return {
    year: shifted.getUTCFullYear(),
    month: shifted.getUTCMonth() + 1,
    day: shifted.getUTCDate(),
  };
}

/** Day of week with Monday = 1 .. Sunday = 7. */
function getDayOfWeek(date: { year: number; month: number; day: number }): number {
  const day = new Date(Date.UTC(date.year, date.month - 1, date.day)).getUTCDay();
  return day === 0 ? 7 : day;
}

function localMidnightEpochSeconds(
  date: { year: number; month: number; day: number },
  timeZone?: string
): number {
  if (timeZone === undefined) {
    return Math.floor(new Date(date.year, date.month - 1, date.day).getTime() / 1000);
  }

  const guess = Math.floor(Date.UTC(date.year, date.month - 1, date.day) / 1000);
  let local = guess - timeZoneOffsetSeconds(guess, timeZone);
  local = guess - timeZoneOffsetSeconds(local, timeZone);
  return local;
}

function toResetEpochSecond(
  date: { year: number; month: number; day: number },
  resetHour: number,
  timeZone?: string
): number {
  return localMidnightEpochSeconds(date, timeZone) + resetHour * 3600;
}

export function getResetEpochDay(nowSeconds: number, resetHour: number, timeZone?: string): number {
  const shifted = getShiftedResetDate(nowSeconds, resetHour, timeZone);
  return epochDayFromParts(shifted.year, shifted.month, shifted.day);
}

export function getResetTimeSecondsByEpochDay(
  epochDay: number,
  resetHour: number,
  timeZone?: string
): number {
  return toResetEpochSecond(datePartsFromEpochDay(epochDay), resetHour, timeZone);
}

export function getNextResetTimeSeconds(
  cycle: ResetCycle,
  nowSeconds: number,
  resetHour: number,
  timeZone?: string
): number {
  const shifted = getShiftedResetDate(nowSeconds, resetHour, timeZone);
  let next: { year: number; month: number; day: number };

  switch (cycle) {
    case ResetCycle.DAILY:
      next = addDays(shifted, 1);
      break;
    case ResetCycle.WEEKLY:
      next = addDays(shifted, 8 - getDayOfWeek(shifted));
      break;
    case ResetCycle.MONTHLY:
      next = {
        year: shifted.month === 12 ? shifted.year + 1 : shifted.year,
        month: shifted.month === 12 ? 1 : shifted.month + 1,
        day: 1,
      };
      break;
  }

  return toResetEpochSecond(next, resetHour, timeZone);
}

export function getResetPeriodIndex(
  cycle: ResetCycle,
  nowSeconds: number,
  resetHour: number,
  timeZone?: string
): number {
  const epochDay = getResetEpochDay(nowSeconds, resetHour, timeZone);
  switch (cycle) {
    case ResetCycle.DAILY:
      return epochDay;
    case ResetCycle.WEEKLY:
      return getWeeks(epochDay);
    case ResetCycle.MONTHLY:
      return getMonths(epochDay);
  }
}
