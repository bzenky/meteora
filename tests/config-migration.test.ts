import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';

import { migrateLegacyConfigDirectory } from '../src/storage/credentials.js';

describe('migrateLegacyConfigDirectory', () => {
  let root: string;
  afterEach(async () => {
    await rm(root, { recursive: true, force: true });
  });

  it('moves the spoti folder to meteora once and never overwrites an existing meteora folder', async () => {
    root = await mkdtemp(join(tmpdir(), 'meteora-migration-'));
    const environment = { XDG_CONFIG_HOME: root };
    await mkdir(join(root, 'spoti'));
    await writeFile(join(root, 'spoti', 'credentials.json'), 'old-login');

    await migrateLegacyConfigDirectory(environment, root);
    await migrateLegacyConfigDirectory(environment, root);

    expect(await readFile(join(root, 'meteora', 'credentials.json'), 'utf8')).toBe('old-login');
    expect(existsSync(join(root, 'spoti'))).toBe(false);

    await mkdir(join(root, 'spoti'));
    await writeFile(join(root, 'spoti', 'credentials.json'), 'stale-login');
    await migrateLegacyConfigDirectory(environment, root);

    expect(await readFile(join(root, 'meteora', 'credentials.json'), 'utf8')).toBe('old-login');
  });
});
