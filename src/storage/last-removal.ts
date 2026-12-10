import { randomUUID } from 'node:crypto';
import { chmod, mkdir, readFile, rename, unlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import { hasOnlyKeys, isIntegerInRange, isNonEmptyString, isRecord } from '../utils/validate.js';
import { getConfigDirectory } from './credentials.js';

/** The one playlist track removal that `meteora playlist undo` and the TUI's `u` key can put back. */
export interface PlaylistRemoval {
  version: 1;
  playlistId: string;
  playlistName: string;
  /** One-based position the track had before it was removed. */
  position: number;
  track: { uri: string; name: string; artists: string[] };
  removedAt: number;
}

export interface LastRemovalStore {
  read(): Promise<PlaylistRemoval | null>;
  write(removal: PlaylistRemoval): Promise<void>;
  clear(): Promise<void>;
}

export interface FileLastRemovalStoreOptions {
  directory?: string;
}

export class LastRemovalError extends Error {
  constructor(message: string, options?: ErrorOptions) {
    super(message, options);
    this.name = 'LastRemovalError';
  }
}

export class FileLastRemovalStore implements LastRemovalStore {
  readonly path: string;
  private readonly directory: string;

  constructor(options: FileLastRemovalStoreOptions = {}) {
    this.directory = options.directory ?? getConfigDirectory();
    this.path = join(this.directory, 'last-removal.json');
  }

  async read(): Promise<PlaylistRemoval | null> {
    let contents: string;
    try {
      contents = await readFile(this.path, 'utf8');
    } catch (error) {
      if (isFileNotFound(error)) return null;
      throw new LastRemovalError(`Unable to read the last removal: ${errorMessage(error)}`, {
        cause: error,
      });
    }

    try {
      return parsePlaylistRemoval(JSON.parse(contents) as unknown);
    } catch {
      // A malformed record means there is nothing safe to put back.
      return null;
    }
  }

  async write(removal: PlaylistRemoval): Promise<void> {
    const validated = parsePlaylistRemoval(removal);

    try {
      await mkdir(this.directory, { recursive: true, mode: 0o700 });
      await chmod(this.directory, 0o700);
    } catch (error) {
      throw new LastRemovalError(`Unable to prepare the last removal directory: ${errorMessage(error)}`, {
        cause: error,
      });
    }

    const temporaryPath = join(this.directory, `.last-removal-${randomUUID()}.tmp`);
    try {
      await writeFile(temporaryPath, `${JSON.stringify(validated, null, 2)}\n`, {
        encoding: 'utf8',
        flag: 'wx',
        mode: 0o600,
      });
      await chmod(temporaryPath, 0o600);
      await rename(temporaryPath, this.path);
      await chmod(this.path, 0o600);
    } catch (error) {
      await unlink(temporaryPath).catch(() => undefined);
      throw new LastRemovalError(`Unable to store the last removal: ${errorMessage(error)}`, {
        cause: error,
      });
    }
  }

  async clear(): Promise<void> {
    try {
      await unlink(this.path);
    } catch (error) {
      if (isFileNotFound(error)) return;
      throw new LastRemovalError(`Unable to clear the last removal: ${errorMessage(error)}`, {
        cause: error,
      });
    }
  }
}

const REMOVAL_KEYS = ['version', 'playlistId', 'playlistName', 'position', 'track', 'removedAt'];
const TRACK_KEYS = ['uri', 'name', 'artists'];

export function parsePlaylistRemoval(value: unknown): PlaylistRemoval {
  const invalid = new LastRemovalError('The last removal has an invalid format.');
  if (!isRecord(value) || !hasOnlyKeys(value, REMOVAL_KEYS) || value.version !== 1) throw invalid;
  const { playlistId, playlistName, position, track, removedAt } = value;
  if (
    !isNonEmptyString(playlistId) ||
    typeof playlistName !== 'string' ||
    !isIntegerInRange(position, 1) ||
    !isIntegerInRange(removedAt, 0) ||
    !isRecord(track) ||
    !hasOnlyKeys(track, TRACK_KEYS) ||
    !isNonEmptyString(track.uri) ||
    typeof track.name !== 'string' ||
    !Array.isArray(track.artists) ||
    !track.artists.every((artist): artist is string => typeof artist === 'string')
  ) {
    throw invalid;
  }
  return {
    version: 1,
    playlistId,
    playlistName,
    position,
    track: { uri: track.uri, name: track.name, artists: [...track.artists] },
    removedAt,
  };
}

function isFileNotFound(error: unknown): boolean {
  return isRecord(error) && error.code === 'ENOENT';
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
