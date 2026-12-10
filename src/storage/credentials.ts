import { randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import { chmod, mkdir, readFile, rename, unlink, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';

import { ConfigurationError, toError } from '../utils/errors.js';
import { hasOnlyKeys, isIntegerInRange, isNonEmptyString, isRecord } from '../utils/validate.js';

export interface Credentials {
  accessToken: string;
  refreshToken: string;
  expiresAt: number;
  scopes?: string[] | undefined;
}

function isCredentials(value: unknown): value is Credentials {
  return (
    isRecord(value) &&
    hasOnlyKeys(value, ['accessToken', 'refreshToken', 'expiresAt', 'scopes']) &&
    isNonEmptyString(value.accessToken) &&
    isNonEmptyString(value.refreshToken) &&
    isIntegerInRange(value.expiresAt, 0) &&
    (value.scopes === undefined ||
      (Array.isArray(value.scopes) && value.scopes.every(isNonEmptyString)))
  );
}

export interface CredentialStore {
  read(): Promise<Credentials | null>;
  write(credentials: Credentials): Promise<void>;
  delete(): Promise<void>;
}

export interface FileCredentialStoreOptions {
  directory?: string;
}

export function getConfigDirectory(
  environment: NodeJS.ProcessEnv = process.env,
  homeDirectory = homedir(),
): string {
  return join(configHome(environment, homeDirectory), 'meteora');
}

function configHome(environment: NodeJS.ProcessEnv, homeDirectory: string): string {
  return environment.XDG_CONFIG_HOME?.trim() || join(homeDirectory, '.config');
}

/** Moves settings and login from the folder used before the rename to Meteora, once. */
export async function migrateLegacyConfigDirectory(
  environment: NodeJS.ProcessEnv = process.env,
  homeDirectory = homedir(),
): Promise<void> {
  const legacy = join(configHome(environment, homeDirectory), 'spoti');
  const current = getConfigDirectory(environment, homeDirectory);
  if (existsSync(current) || !existsSync(legacy)) return;
  try {
    await rename(legacy, current);
  } catch (error) {
    // Another meteora process may have moved it first.
    if (!existsSync(current)) throw error;
  }
}

export function isTokenExpired(
  credentials: Pick<Credentials, 'expiresAt'>,
  now = Date.now(),
  bufferMs = 60_000,
): boolean {
  return credentials.expiresAt <= now + bufferMs;
}

export class FileCredentialStore implements CredentialStore {
  readonly path: string;
  private readonly directory: string;

  constructor(options: FileCredentialStoreOptions = {}) {
    this.directory = options.directory ?? getConfigDirectory();
    this.path = join(this.directory, 'credentials.json');
  }

  async read(): Promise<Credentials | null> {
    return this.readFromPath(this.path);
  }

  async write(credentials: Credentials): Promise<void> {
    if (!isCredentials(credentials)) {
      throw new ConfigurationError('Cannot store invalid Spotify credentials.');
    }

    await mkdir(this.directory, { recursive: true, mode: 0o700 });
    const temporaryPath = join(this.directory, `.credentials-${randomUUID()}.tmp`);

    try {
      await writeFile(temporaryPath, `${JSON.stringify(credentials, null, 2)}\n`, {
        encoding: 'utf8',
        flag: 'wx',
        mode: 0o600,
      });
      await chmod(temporaryPath, 0o600);
      await rename(temporaryPath, this.path);
      await chmod(this.path, 0o600);
    } catch (error) {
      await unlink(temporaryPath).catch(() => undefined);
      throw new ConfigurationError(
        `Unable to store Spotify credentials: ${toError(error).message}`,
      );
    }
  }

  async delete(): Promise<void> {
    await this.deletePath(this.path);
  }

  private async readFromPath(path: string): Promise<Credentials | null> {
    let contents: string;
    try {
      contents = await readFile(path, 'utf8');
    } catch (error) {
      if (isFileNotFound(error)) return null;
      throw new ConfigurationError(
        `Unable to read stored Spotify credentials: ${toError(error).message}`,
      );
    }

    let parsed: unknown;
    try {
      parsed = JSON.parse(contents) as unknown;
    } catch {
      throw new ConfigurationError('Stored Spotify credentials are not valid JSON.');
    }

    if (!isCredentials(parsed)) {
      throw new ConfigurationError('Stored Spotify credentials have an invalid format.');
    }
    return parsed;
  }

  private async deletePath(path: string): Promise<void> {
    try {
      await unlink(path);
    } catch (error) {
      if (!isFileNotFound(error)) {
        throw new ConfigurationError(
          `Unable to delete stored Spotify credentials: ${toError(error).message}`,
        );
      }
    }
  }
}

function isFileNotFound(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    error.code === 'ENOENT'
  );
}
