/** Wednesday, January 1, 2025 12:00:00 AM GMT. */
export const SNOWFLAKE_EPOCH_MS = 1_735_689_600_000n;
const SNOWFLAKE_EPOCH_SECONDS = SNOWFLAKE_EPOCH_MS / 1000n;
const SEQUENCE_MASK = 0x7f;

export class Snowflake {
  private cachedTimestamp = 0;
  private sequence = 0;

  constructor(private readonly now: () => number = Date.now) {}

  /**
   * Generates a snowflake ID using a bigint so 64-bit timestamps never lose
   * precision. The low 4 bits follow the Java generator's timestamp << 4
   * layout; the sequence is kept non-negative instead of wrapping to a signed
   * Java byte.
   */
  newUid(): bigint {
    const timestamp = Math.trunc((this.now() - Number(SNOWFLAKE_EPOCH_MS)) / 1000);

    if (this.cachedTimestamp !== timestamp) {
      this.sequence = 0;
      this.cachedTimestamp = timestamp;
    } else {
      this.sequence = (this.sequence + 1) & SEQUENCE_MASK;
    }

    return (BigInt(this.cachedTimestamp) << 4n) + BigInt(this.sequence);
  }

  static toTimestamp(snowflake: bigint | number): number {
    return Number((BigInt(snowflake) >> 4n) + SNOWFLAKE_EPOCH_SECONDS);
  }
}

const defaultGenerator = new Snowflake();

export function newUid(): bigint {
  return defaultGenerator.newUid();
}

export function toTimestamp(snowflake: bigint | number): number {
  return Snowflake.toTimestamp(snowflake);
}
