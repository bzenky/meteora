import { mkdtemp, readdir, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, describe, expect, it } from 'vitest';

import { FileLastRemovalStore, type PlaylistRemoval } from '../src/storage/last-removal.js';

const temporaryDirectories: string[] = [];

async function createStore(): Promise<FileLastRemovalStore> {
  const directory = await mkdtemp(join(tmpdir(), 'meteora-last-removal-'));
  temporaryDirectories.push(directory);
  return new FileLastRemovalStore({ directory });
}

afterEach(async () => {
  await Promise.all(
    temporaryDirectories.splice(0).map((directory) => rm(directory, { recursive: true, force: true })),
  );
});

const removal: PlaylistRemoval = {
  version: 1,
  playlistId: 'playlist-1',
  playlistName: 'Road trip',
  position: 12,
  track: { uri: 'spotify:track:numb', name: 'Numb', artists: ['Linkin Park'] },
  removedAt: 1_000,
};

describe('FileLastRemovalStore', () => {
  it('returns null when nothing was removed', async () => {
    await expect((await createStore()).read()).resolves.toBeNull();
  });

  it('round-trips a removal privately and leaves no temporary files', async () => {
    const store = await createStore();

    await store.write(removal);

    await expect(store.read()).resolves.toEqual(removal);
    if (process.platform !== 'win32') expect((await stat(store.path)).mode & 0o777).toBe(0o600);
    const directory = join(store.path, '..');
    expect((await readdir(directory)).filter((name) => name.endsWith('.tmp'))).toEqual([]);
  });

  it('keeps only the newest removal', async () => {
    const store = await createStore();
    await store.write(removal);
    const newer = { ...removal, playlistId: 'playlist-2', position: 3, removedAt: 2_000 };

    await store.write(newer);

    await expect(store.read()).resolves.toEqual(newer);
  });

  it('clears the removal, and clearing twice is fine', async () => {
    const store = await createStore();
    await store.write(removal);

    await store.clear();
    await store.clear();

    await expect(store.read()).resolves.toBeNull();
  });

  it.each(['{ not json', '{"version":1}', JSON.stringify({ ...removal, position: 0 })])(
    'treats a malformed file as no removal: %s',
    async (contents) => {
      const store = await createStore();
      await writeFile(store.path, contents);

      await expect(store.read()).resolves.toBeNull();
    },
  );
});
