import { randomUUID } from 'node:crypto';
import { mkdir, readFile, rename, unlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import { z } from 'zod';

import { compareSemanticVersions } from '../services/update.service.js';
import { getConfigDirectory } from './credentials.js';

const versionHistorySchema = z.strictObject({
  lastRunVersion: z.string().min(1),
  previousVersion: z.string().min(1).optional(),
});

export type VersionHistory = z.infer<typeof versionHistorySchema>;

export interface VersionHistoryStore {
  read(): Promise<VersionHistory | null>;
  write(history: VersionHistory): Promise<void>;
}

export class FileVersionHistoryStore implements VersionHistoryStore {
  readonly path: string;

  constructor(private readonly directory = getConfigDirectory()) {
    this.path = join(directory, 'version-history.json');
  }

  async read(): Promise<VersionHistory | null> {
    try {
      const parsed = versionHistorySchema.safeParse(JSON.parse(await readFile(this.path, 'utf8')));
      return parsed.success ? parsed.data : null;
    } catch {
      return null;
    }
  }

  async write(history: VersionHistory): Promise<void> {
    await mkdir(this.directory, { recursive: true, mode: 0o700 });
    const temporaryPath = join(this.directory, `.version-history-${randomUUID()}.tmp`);
    try {
      await writeFile(temporaryPath, `${JSON.stringify(history, null, 2)}\n`, {
        flag: 'wx',
        mode: 0o600,
      });
      await rename(temporaryPath, this.path);
    } catch (error) {
      await unlink(temporaryPath).catch(() => undefined);
      throw error;
    }
  }
}

export function recordVersion(
  history: VersionHistory | null,
  version: string,
): VersionHistory {
  if (!history) return { lastRunVersion: version };
  if (history.lastRunVersion === version) return history;
  return { lastRunVersion: version, previousVersion: history.lastRunVersion };
}

export function getUpgradeHint(
  history: VersionHistory | null,
  currentVersion: string,
): string | null {
  if (!history || history.lastRunVersion === currentVersion) return null;
  try {
    if (compareSemanticVersions(currentVersion, history.lastRunVersion) <= 0) return null;
  } catch {
    return null;
  }
  return `spoti updated to ${currentVersion}. See what's new: spoti changelog`;
}
