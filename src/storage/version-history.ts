import { randomUUID } from 'node:crypto';
import { mkdir, readFile, rename, unlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import { compareSemanticVersions } from '../services/update.service.js';
import { hasOnlyKeys, isNonEmptyString, isRecord } from '../utils/validate.js';
import { getConfigDirectory } from './credentials.js';

export interface VersionHistory {
  lastRunVersion: string;
  previousVersion?: string | undefined;
}

function isVersionHistory(value: unknown): value is VersionHistory {
  return (
    isRecord(value) &&
    hasOnlyKeys(value, ['lastRunVersion', 'previousVersion']) &&
    isNonEmptyString(value.lastRunVersion) &&
    (value.previousVersion === undefined || isNonEmptyString(value.previousVersion))
  );
}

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
      const parsed: unknown = JSON.parse(await readFile(this.path, 'utf8'));
      return isVersionHistory(parsed) ? parsed : null;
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
  return `meteora updated to ${currentVersion}. See what's new: meteora changelog`;
}
