import { randomUUID } from 'node:crypto';
import { mkdir, readFile, rename, unlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import { getConfigDirectory } from './credentials.js';

/** Remembers which one-time hints meteora already printed, such as an old command's new name. */
export interface ShownHintsStore {
  read(): Promise<ReadonlySet<string>>;
  add(hint: string): Promise<void>;
}

export class FileShownHintsStore implements ShownHintsStore {
  readonly path: string;

  constructor(private readonly directory = getConfigDirectory()) {
    this.path = join(directory, 'shown-hints.json');
  }

  async read(): Promise<ReadonlySet<string>> {
    try {
      const parsed: unknown = JSON.parse(await readFile(this.path, 'utf8'));
      return new Set(Array.isArray(parsed) ? parsed.filter((item) => typeof item === 'string') : []);
    } catch {
      return new Set();
    }
  }

  async add(hint: string): Promise<void> {
    const hints = [...new Set([...(await this.read()), hint])];
    await mkdir(this.directory, { recursive: true, mode: 0o700 });
    const temporaryPath = join(this.directory, `.shown-hints-${randomUUID()}.tmp`);
    try {
      await writeFile(temporaryPath, `${JSON.stringify(hints, null, 2)}\n`, { flag: 'wx', mode: 0o600 });
      await rename(temporaryPath, this.path);
    } catch (error) {
      await unlink(temporaryPath).catch(() => undefined);
      throw error;
    }
  }
}
