import type { Logger } from '@nebula/shared';

/** Releases resources in reverse order of acquisition, exactly once. */
export class CleanupStack {
  private readonly tasks: { name: string; release: () => unknown }[] = [];
  private running: Promise<void> | null = null;

  constructor(private readonly log: Logger) {}

  defer(name: string, release: () => unknown): void {
    this.tasks.push({ name, release });
  }

  /** Repeated calls share the first run, so a second signal cannot cut cleanup short. */
  run(): Promise<void> {
    this.running ??= this.releaseAll();
    return this.running;
  }

  private async releaseAll(): Promise<void> {
    for (let task = this.tasks.pop(); task !== undefined; task = this.tasks.pop()) {
      try {
        await task.release();
      } catch (error) {
        this.log.error(`Failed to stop ${task.name}`, error);
      }
    }
  }
}
