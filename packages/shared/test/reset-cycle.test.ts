import { beforeAll, describe, expect, test } from 'bun:test';
import {
  ResetCycle,
  fromRefreshType,
  getDaysOfMonth,
  getMonths,
  getNextResetTimeSeconds,
  getResetEpochDay,
  getResetPeriodIndex,
  getResetTimeSecondsByEpochDay,
  getWeeks,
} from '../src/index';

interface ResetVectors {
  timeZone: string;
  samples: {
    iso: string;
    nowSeconds: number;
    resetHour: number;
    resetEpochDay: number;
    dailyPeriodIndex: number;
    weeklyPeriodIndex: number;
    monthlyPeriodIndex: number;
    nextDailySeconds: number;
    nextWeeklySeconds: number;
    nextMonthlySeconds: number;
    resetTimeSecondsByEpochDay: number;
  }[];
  epochs: { epochDay: number; weeks: number; months: number; daysOfMonth: number }[];
}

describe('ResetCycle & reset windows', () => {
  let vectors: ResetVectors;

  beforeAll(async () => {
    vectors = (await Bun.file(`${import.meta.dir}/fixtures/reset-cycle-vectors.json`).json()) as ResetVectors;
    expect(vectors.timeZone).toBe('UTC');
  });

  test('fromRefreshType maps GameConstants refresh types', () => {
    expect(fromRefreshType(1)).toBe(ResetCycle.DAILY);
    expect(fromRefreshType(2)).toBe(ResetCycle.WEEKLY);
    expect(fromRefreshType(3)).toBe(ResetCycle.MONTHLY);
    expect(fromRefreshType(99)).toBeNull();
  });

  test('dates need no timezone for weeks/months/days-of-month', () => {
    for (const entry of vectors.epochs) {
      expect(getWeeks(entry.epochDay)).toBe(entry.weeks);
      expect(getMonths(entry.epochDay)).toBe(entry.months);
      expect(getDaysOfMonth(entry.epochDay)).toBe(entry.daysOfMonth);
    }
  });

  test('reset windows match Java golden values in UTC', () => {
    for (const sample of vectors.samples) {
      const timeZone = vectors.timeZone;
      expect(getResetEpochDay(sample.nowSeconds, sample.resetHour, timeZone)).toBe(sample.resetEpochDay);
      expect(getResetPeriodIndex(ResetCycle.DAILY, sample.nowSeconds, sample.resetHour, timeZone)).toBe(
        sample.dailyPeriodIndex
      );
      expect(getResetPeriodIndex(ResetCycle.WEEKLY, sample.nowSeconds, sample.resetHour, timeZone)).toBe(
        sample.weeklyPeriodIndex
      );
      expect(getResetPeriodIndex(ResetCycle.MONTHLY, sample.nowSeconds, sample.resetHour, timeZone)).toBe(
        sample.monthlyPeriodIndex
      );
      expect(getNextResetTimeSeconds(ResetCycle.DAILY, sample.nowSeconds, sample.resetHour, timeZone)).toBe(
        sample.nextDailySeconds
      );
      expect(getNextResetTimeSeconds(ResetCycle.WEEKLY, sample.nowSeconds, sample.resetHour, timeZone)).toBe(
        sample.nextWeeklySeconds
      );
      expect(getNextResetTimeSeconds(ResetCycle.MONTHLY, sample.nowSeconds, sample.resetHour, timeZone)).toBe(
        sample.nextMonthlySeconds
      );
      expect(getResetTimeSecondsByEpochDay(sample.resetEpochDay, sample.resetHour, timeZone)).toBe(
        sample.resetTimeSecondsByEpochDay
      );
    }
  });

  test('default timezone matches system local time invariants', () => {
    const now = 1_767_258_000; // 2026-01-01T05:00:00Z
    const resetHour = 4;
    const epochDay = getResetEpochDay(now, resetHour);
    const nextDaily = getNextResetTimeSeconds(ResetCycle.DAILY, now, resetHour);
    expect(nextDaily).toBeGreaterThan(now);
    expect(nextDaily - now).toBeLessThan(86_400);
    expect(getResetTimeSecondsByEpochDay(epochDay, resetHour)).toBeLessThanOrEqual(now);
    expect(getResetTimeSecondsByEpochDay(epochDay + 1, resetHour)).toBe(nextDaily);
  });
});
