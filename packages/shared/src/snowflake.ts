/** Wednesday, January 1, 2025 12:00:00 AM GMT. */
export const SNOWFLAKE_EPOCH_MS = 1_735_689_600_000n;
const SNOWFLAKE_EPOCH_SECONDS = SNOWFLAKE_EPOCH_MS / 1000n;
const MAX_SEQUENCE = 15;

export class Snowflake {
  private cachedTimestamp = 0;
  private sequence = 0;

  constructor(private readonly now: () => number = Date.now) {}

  /**
   * Generates a snowflake ID using a bigint so 64-bit timestamps never lose
   * precision. Keeps Java's timestamp << 4 layout, but a burst of more than 16
   * ids borrows from the following seconds: ids are document keys, so a repeat
   * would overwrite another player's data.
   */
  newUid(): bigint {
    const timestamp = Math.trunc((this.now() - Number(SNOWFLAKE_EPOCH_MS)) / 1000);

    if (timestamp > this.cachedTimestamp) {
      this.sequence = 0;
      this.cachedTimestamp = timestamp;
    } else if (this.sequence < MAX_SEQUENCE) {
      this.sequence++;
    } else {
      this.sequence = 0;
      this.cachedTimestamp++;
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
