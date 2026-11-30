import { randomUUID } from 'node:crypto';
import { chmod, mkdir, readFile, rename, unlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import { ConfigurationError, toError } from '../utils/errors.js';
import { hasOnlyKeys, isIntegerInRange, isRecord } from '../utils/validate.js';
import { getConfigDirectory } from './credentials.js';

const STORED_CLIENT_ID_PATTERN = /^[A-Za-z0-9]+$/;
const ENTERED_CLIENT_ID_PATTERN = /^[0-9a-f]{32}$/i;
const MAX_TEXT_LENGTH = 256;
const MIN_REFRESH_INTERVAL_MS = 1_000;
const MAX_REFRESH_INTERVAL_MS = 30_000;

export interface AppConfig {
  spotifyClientId: string | null;
  defaultDevice: string | null;
  watchAfterPlay: boolean;
  refreshIntervalMs: number;
}

export const CONFIG_KEYS = [
  'spotifyClientId',
  'defaultDevice',
  'watchAfterPlay',
  'refreshIntervalMs',
] as const;
export type ConfigKey = (typeof CONFIG_KEYS)[number];

export const DEFAULT_CONFIG: Readonly<AppConfig> = Object.freeze({
  spotifyClientId: null,
  defaultDevice: null,
  watchAfterPlay: false,
  refreshIntervalMs: 1_000,
});

/** Returns the config with text trimmed and missing keys defaulted, or null if any value is invalid. */
function parseConfig(value: unknown): AppConfig | null {
  if (!isRecord(value) || !hasOnlyKeys(value, CONFIG_KEYS)) return null;
  const { spotifyClientId, defaultDevice, watchAfterPlay, refreshIntervalMs } = value;

  const clientId =
    spotifyClientId === undefined || spotifyClientId === null
      ? null
      : parseTrimmedText(spotifyClientId);
  if (clientId === undefined || (clientId !== null && !STORED_CLIENT_ID_PATTERN.test(clientId))) {
    return null;
  }

  const device =
    defaultDevice === undefined || defaultDevice === null ? null : parseTrimmedText(defaultDevice);
  if (device === undefined) return null;

  if (watchAfterPlay !== undefined && typeof watchAfterPlay !== 'boolean') return null;
  if (
    refreshIntervalMs !== undefined &&
    !isIntegerInRange(refreshIntervalMs, MIN_REFRESH_INTERVAL_MS, MAX_REFRESH_INTERVAL_MS)
  ) {
    return null;
  }

  return {
    spotifyClientId: clientId,
    defaultDevice: device,
    watchAfterPlay: watchAfterPlay ?? DEFAULT_CONFIG.watchAfterPlay,
    refreshIntervalMs: refreshIntervalMs ?? DEFAULT_CONFIG.refreshIntervalMs,
  };
}

function parseTrimmedText(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim();
  return trimmed.length > 0 && trimmed.length <= MAX_TEXT_LENGTH ? trimmed : undefined;
}

export interface ConfigStore {
  readonly path?: string;
  read(): Promise<AppConfig>;
  write(config: AppConfig): Promise<void>;
  set<Key extends ConfigKey>(key: Key, value: AppConfig[Key]): Promise<void>;
  resetKey<Key extends ConfigKey>(key: Key): Promise<void>;
  reset(): Promise<void>;
}

export interface FileConfigStoreOptions {
  directory?: string;
}

export class FileConfigStore implements ConfigStore {
  readonly path: string;
  private readonly directory: string;

  constructor(options: FileConfigStoreOptions = {}) {
    this.directory = options.directory ?? getConfigDirectory();
    this.path = join(this.directory, 'config.json');
  }

  async read(): Promise<AppConfig> {
    let contents: string;
    try {
      contents = await readFile(this.path, 'utf8');
    } catch (error) {
      if (isFileNotFound(error)) return { ...DEFAULT_CONFIG };
      throw new ConfigurationError(
        `Unable to read application configuration: ${toError(error).message}`,
      );
    }

    let parsed: unknown;
    try {
      parsed = JSON.parse(contents) as unknown;
    } catch {
      throw new ConfigurationError('Application configuration is not valid JSON.');
    }

    const config = parseConfig(parsed);
    if (!config) {
      throw new ConfigurationError('Application configuration has an invalid format.');
    }
    return config;
  }

  async write(config: AppConfig): Promise<void> {
    const validated = parseConfig(config);
    if (!validated) {
      throw new ConfigurationError('Cannot store invalid application configuration.');
    }

    try {
      await mkdir(this.directory, { recursive: true, mode: 0o700 });
      await chmod(this.directory, 0o700);
    } catch (error) {
      throw new ConfigurationError(
        `Unable to prepare the application configuration directory: ${toError(error).message}`,
      );
    }

    const temporaryPath = join(this.directory, `.config-${randomUUID()}.tmp`);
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
      throw new ConfigurationError(
        `Unable to store application configuration: ${toError(error).message}`,
      );
    }
  }

  async set<Key extends ConfigKey>(key: Key, value: AppConfig[Key]): Promise<void> {
    const current = await this.read();
    await this.write({ ...current, [key]: value });
  }

  async resetKey<Key extends ConfigKey>(key: Key): Promise<void> {
    await this.set(key, DEFAULT_CONFIG[key]);
  }

  async reset(): Promise<void> {
    try {
      await unlink(this.path);
    } catch (error) {
      if (!isFileNotFound(error)) {
        throw new ConfigurationError(
          `Unable to reset application configuration: ${toError(error).message}`,
        );
      }
    }
  }
}

export function parseConfigValue<Key extends ConfigKey>(
  key: Key,
  value: string,
): AppConfig[Key] {
  if (key === 'spotifyClientId') {
    const clientId = value.trim();
    if (ENTERED_CLIENT_ID_PATTERN.test(clientId)) return clientId as AppConfig[Key];
    throw new ConfigurationError(
      'Invalid Spotify client ID: expected the 32-character Client ID shown in your app\'s settings at https://developer.spotify.com/dashboard.',
    );
  }

  if (key === 'defaultDevice') {
    const device = parseTrimmedText(value);
    if (device !== undefined) return device as AppConfig[Key];
    throw new ConfigurationError(
      'Invalid default device: expected a non-empty device name or ID.',
    );
  }

  if (key === 'watchAfterPlay') {
    if (value === 'true') return true as AppConfig[Key];
    if (value === 'false') return false as AppConfig[Key];
    throw new ConfigurationError(
      'Invalid value for watchAfterPlay: expected either "true" or "false".',
    );
  }

  if (key === 'refreshIntervalMs') {
    if (/^-?\d+$/.test(value)) {
      const interval = Number(value);
      if (Number.isSafeInteger(interval) && interval >= 1_000 && interval <= 30_000) {
        return interval as AppConfig[Key];
      }
    }
    throw new ConfigurationError(
      'Invalid value for refreshIntervalMs: expected an integer from 1000 to 30000.',
    );
  }

  throw new ConfigurationError(`Unknown configuration key: ${String(key)}.`);
}

function isFileNotFound(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    error.code === 'ENOENT'
  );
}
