import { describe, expect, it, vi } from 'vitest';

import { PlaylistService } from '../src/services/playlist.service.js';
import { SearchService } from '../src/services/search.service.js';
import type { SpotifyApi } from '../src/spotify/client.js';

function createApi(): SpotifyApi {
  return { get: vi.fn(), post: vi.fn(), put: vi.fn(), delete: vi.fn() };
}

function page<T>(
  items: T[],
  overrides: Partial<{
    limit: number;
    offset: number;
    total: number;
    next: string | null;
    previous: string | null;
  }> = {},
) {
  return {
    items,
    limit: 20,
    offset: 0,
    total: items.length,
    next: null,
    previous: null,
    ...overrides,
  };
}

const playlist = {
  id: 'playlist/id',
  uri: 'spotify:playlist:playlist-id',
  name: 'Workout',
  description: 'Heavy songs',
  public: false,
  collaborative: false,
  snapshot_id: 'snapshot-1',
  owner: { id: 'owner-id', display_name: null },
  images: null,
  items: { total: 3 },
};

const track = {
  type: 'track',
  id: 'track-id',
  uri: 'spotify:track:track-id',
  name: 'Numb',
  duration_ms: 185_000,
  artists: [{ id: 'artist-id', name: 'Linkin Park' }],
  album: { name: 'Meteora', images: [] },
};

describe('PlaylistService', () => {
  it('lists a bounded page of private playlists', async () => {
    const api = createApi();
    vi.mocked(api.get).mockResolvedValue(page([playlist]));

    await expect(new PlaylistService(api).listPlaylists()).resolves.toMatchObject([
      { name: 'Workout', ownerId: 'owner-id', ownerName: 'owner-id', isPublic: false },
    ]);
    expect(api.get).toHaveBeenCalledWith('/me/playlists', {
      query: { limit: 20, offset: 0 },
    });
  });

  it('preserves Spotify playlist order so global page numbers remain stable', async () => {
    const api = createApi();
    vi.mocked(api.get).mockResolvedValue(
      page([
        playlist,
        { ...playlist, id: 'another-id', uri: 'spotify:playlist:another-id', name: 'Focus' },
      ]),
    );

    await expect(new PlaylistService(api).listPlaylists()).resolves.toMatchObject([
      { id: 'playlist/id', name: 'Workout' },
      { id: 'another-id', name: 'Focus' },
    ]);
  });

  it('uses offsets, caps playlist limits, and derives the next token from raw paging', async () => {
    const api = createApi();
    vi.mocked(api.get).mockResolvedValue(
      page(
        [
          playlist,
          { ...playlist, id: 'another-id', uri: 'spotify:playlist:another-id', name: 'Focus' },
        ],
        {
          limit: 50,
          offset: 40,
          total: 120,
          next: 'https://api.spotify.com/v1/me/playlists?offset=90&limit=50',
        },
      ),
    );

    const signal = new AbortController().signal;
    await expect(
      new PlaylistService(api).listPlaylistsPage({ offset: 40 }, 100, signal),
    ).resolves.toMatchObject({
      items: [
        { id: 'playlist/id', name: 'Workout' },
        { id: 'another-id', name: 'Focus' },
      ],
      nextToken: { offset: 90 },
      total: 120,
    });
    expect(api.get).toHaveBeenCalledWith('/me/playlists', {
      query: { limit: 50, offset: 40 },
      signal,
    });
  });

  it('resolves a displayed playlist number directly by Spotify offset', async () => {
    const api = createApi();
    vi.mocked(api.get).mockResolvedValue(page([playlist], { limit: 1, offset: 74, total: 100 }));

    await expect(new PlaylistService(api).getPlaylistByNumber(75)).resolves.toMatchObject({
      id: 'playlist/id',
    });
    expect(api.get).toHaveBeenCalledWith('/me/playlists', {
      query: { limit: 1, offset: 74 },
    });
  });

  it('returns no playlist token for a terminal raw page', async () => {
    const api = createApi();
    vi.mocked(api.get).mockResolvedValue(
      page([playlist], { limit: 20, offset: 40, total: 41, next: null }),
    );

    await expect(
      new PlaylistService(api).listPlaylistsPage({ offset: 40 }),
    ).resolves.toMatchObject({ nextToken: null, total: 41 });
  });

  it('creates a private playlist through the current user endpoint', async () => {
    const api = createApi();
    vi.mocked(api.post).mockResolvedValue(playlist);
    const signal = new AbortController().signal;

    await expect(new PlaylistService(api).createPlaylist('  Road trip  ', false, signal)).resolves.toMatchObject({
      id: 'playlist/id',
      name: 'Workout',
      isPublic: false,
    });
    expect(api.post).toHaveBeenCalledWith('/me/playlists', {
      body: { name: 'Road trip', public: false, description: '' },
      signal,
    });
  });

  it.each([
    ['null', ''],
    [null, ''],
    ['Rock &amp; punk &#x27;classics&#39; &lt;3 &bogus;', "Rock & punk 'classics' <3 &bogus;"],
    ['Mixed by <a href="spotify:user:dj">DJ &quot;X&quot;</a>', 'Mixed by DJ "X"'],
  ])('decodes the Spotify playlist description %j for display', async (description, expected) => {
    const api = createApi();
    vi.mocked(api.get).mockResolvedValue(page([{ ...playlist, description }]));

    const result = await new PlaylistService(api).listPlaylistsPage();

    expect(result.items[0]?.description).toBe(expected);
  });

  it('rejects an empty playlist name before making a request', async () => {
    const api = createApi();

    await expect(new PlaylistService(api).createPlaylist('   ')).rejects.toThrow(
      'A playlist name is required.',
    );
    expect(api.post).not.toHaveBeenCalled();
  });

  it('updates playlist details through the current playlist endpoint', async () => {
    const api = createApi();
    const signal = new AbortController().signal;

    await new PlaylistService(api).updatePlaylistDetails(
      'playlist/id',
      { name: '  Road trip  ', description: '', isPublic: true },
      signal,
    );

    expect(api.put).toHaveBeenCalledWith('/playlists/playlist%2Fid', {
      body: { name: 'Road trip', description: '', public: true },
      signal,
    });
  });

  it('rejects invalid playlist detail updates before making a request', async () => {
    const api = createApi();
    const service = new PlaylistService(api);

    await expect(service.updatePlaylistDetails('', { name: 'Playlist' })).rejects.toThrow(
      'playlist ID is required',
    );
    await expect(service.updatePlaylistDetails('playlist', {})).rejects.toThrow(
      'At least one playlist detail must be provided',
    );
    await expect(service.updatePlaylistDetails('playlist', { name: '   ' })).rejects.toThrow(
      'playlist name cannot be empty',
    );
    expect(api.put).not.toHaveBeenCalled();
  });

  it('loads details through the non-deprecated items endpoint and skips bad items', async () => {
    const api = createApi();
    vi.mocked(api.get)
      .mockResolvedValueOnce(playlist)
      .mockResolvedValueOnce(
        page([
          { added_at: null, is_local: false, item: track },
          { added_at: null, is_local: false, item: null },
          { added_at: null, is_local: false, item: { type: 'episode' } },
          {
            added_at: null,
            is_local: false,
            item: { ...track, id: null, is_playable: false },
          },
        ], { limit: 50 }),
      );

    await expect(new PlaylistService(api).getPlaylist('playlist/id')).resolves.toMatchObject({
      name: 'Workout',
      tracks: [{ name: 'Numb' }],
    });
    expect(api.get).toHaveBeenNthCalledWith(1, '/playlists/playlist%2Fid');
    expect(api.get).toHaveBeenNthCalledWith(2, '/playlists/playlist%2Fid/items', {
      query: { limit: 50, offset: 0 },
    });
  });

  it('pages playlist items using raw metadata despite filtered items', async () => {
    const api = createApi();
    vi.mocked(api.get).mockResolvedValue(
      page(
        [
          { added_at: null, is_local: false, item: track },
          { added_at: null, is_local: false, item: null },
          { added_at: null, is_local: false, item: { type: 'episode' } },
          {
            added_at: null,
            is_local: false,
            item: { ...track, id: null, is_playable: false },
          },
        ],
        {
          limit: 50,
          offset: 100,
          total: 200,
          next: 'https://api.spotify.com/v1/playlists/id/items?offset=150&limit=50',
        },
      ),
    );

    const signal = new AbortController().signal;
    await expect(
      new PlaylistService(api).getPlaylistItemsPage('playlist/id', { offset: 100 }, 75, signal),
    ).resolves.toMatchObject({
      items: [{ id: 'track-id', name: 'Numb' }],
      nextToken: { offset: 150 },
    });
    expect(api.get).toHaveBeenCalledWith('/playlists/playlist%2Fid/items', {
      query: { limit: 50, offset: 100 },
      signal,
    });
  });

  it('adds items through the current non-deprecated playlist items endpoint', async () => {
    const api = createApi();
    const signal = new AbortController().signal;

    await new PlaylistService(api).addItems('playlist/id', [' spotify:track:track-id '], signal);

    expect(api.post).toHaveBeenCalledWith('/playlists/playlist%2Fid/items', {
      body: { uris: ['spotify:track:track-id'] },
      signal,
    });
  });

  it('loads the playlist item at a one-based position', async () => {
    const api = createApi();
    vi.mocked(api.get)
      .mockResolvedValueOnce(playlist)
      .mockResolvedValueOnce(page([{ item: track }], { total: 3 }));
    const signal = new AbortController().signal;

    const target = await new PlaylistService(api).getItemAt('playlist/id', 2, signal);

    expect(api.get).toHaveBeenNthCalledWith(1, '/playlists/playlist%2Fid', { signal });
    expect(api.get).toHaveBeenNthCalledWith(2, '/playlists/playlist%2Fid/items', {
      query: { limit: 1, offset: 1 },
      signal,
    });
    expect(target).toMatchObject({
      playlistId: 'playlist/id',
      position: 2,
      track: { uri: 'spotify:track:track-id' },
    });
  });

  it('rejects invalid or unremovable playlist item positions', async () => {
    const api = createApi();
    const service = new PlaylistService(api);
    vi.mocked(api.get).mockResolvedValue(playlist);

    await expect(service.getItemAt('', 1)).rejects.toThrow('playlist ID is required');
    await expect(service.getItemAt('playlist', 0)).rejects.toThrow('positive whole number');
    await expect(service.getItemAt('playlist', 1.5)).rejects.toThrow('positive whole number');
    await expect(service.getItemAt('playlist', 4)).rejects.toThrow('between 1 and 3');

    vi.mocked(api.get)
      .mockResolvedValueOnce(playlist)
      .mockResolvedValueOnce(page([{ item: null }]));
    await expect(service.getItemAt('playlist', 1)).rejects.toThrow("can't be removed by meteora");
  });

  it('removes the item by URI without a snapshot, which Spotify would ignore', async () => {
    const api = createApi();
    const signal = new AbortController().signal;
    const target = {
      playlistId: 'playlist/id',
      position: 2,
      track: { uri: 'spotify:track:track-id' },
    };

    await new PlaylistService(api).removeItem(target as never, signal);

    expect(api.delete).toHaveBeenCalledWith('/playlists/playlist%2Fid/items', {
      body: { items: [{ uri: 'spotify:track:track-id' }] },
      signal,
    });
  });

  describe('restoreItem', () => {
    const removal = {
      version: 1 as const,
      playlistId: 'playlist/id',
      playlistName: 'Workout',
      position: 2,
      track: { uri: 'spotify:track:track-id', name: 'Numb', artists: ['Linkin Park'] },
      removedAt: 1_000,
    };

    it('inserts one copy at its old position without a snapshot', async () => {
      const api = createApi();
      vi.mocked(api.get).mockResolvedValue(playlist);
      const signal = new AbortController().signal;

      await expect(new PlaylistService(api).restoreItem(removal, signal)).resolves.toBe(2);

      expect(api.get).toHaveBeenCalledWith('/playlists/playlist%2Fid', { signal });
      expect(api.post).toHaveBeenCalledWith('/playlists/playlist%2Fid/items', {
        body: { uris: ['spotify:track:track-id'], position: 1 },
        signal,
      });
    });

    it('appends when the playlist shrank below the old position', async () => {
      const api = createApi();
      vi.mocked(api.get).mockResolvedValue({ ...playlist, items: { total: 1 } });

      await expect(
        new PlaylistService(api).restoreItem({ ...removal, position: 9 }),
      ).resolves.toBe(2);

      expect(api.post).toHaveBeenCalledWith('/playlists/playlist%2Fid/items', {
        body: { uris: ['spotify:track:track-id'], position: 1 },
      });
    });
  });

  it('moves a playlist item using the current snapshot and one-based positions', async () => {
    const api = createApi();
    vi.mocked(api.get).mockResolvedValue(playlist);
    const signal = new AbortController().signal;

    await new PlaylistService(api).moveItem('playlist/id', 1, 3, signal);

    expect(api.get).toHaveBeenCalledWith('/playlists/playlist%2Fid', { signal });
    expect(api.put).toHaveBeenCalledWith('/playlists/playlist%2Fid/items', {
      body: {
        range_start: 0,
        insert_before: 3,
        range_length: 1,
        snapshot_id: 'snapshot-1',
      },
      signal,
    });
  });

  it('validates playlist move positions and skips no-op moves', async () => {
    const api = createApi();
    const service = new PlaylistService(api);
    vi.mocked(api.get).mockResolvedValue(playlist);

    await expect(service.moveItem('', 1, 2)).rejects.toThrow('playlist ID is required');
    await expect(service.moveItem('playlist', 0, 2)).rejects.toThrow('positive whole numbers');
    await expect(service.moveItem('playlist', 1, 4)).rejects.toThrow('between 1 and 3');
    await service.moveItem('playlist', 2, 2);

    expect(api.put).not.toHaveBeenCalled();
  });

  it('rejects invalid playlist additions before making a request', async () => {
    const api = createApi();
    const service = new PlaylistService(api);

    await expect(service.addItems('', ['spotify:track:1'])).rejects.toThrow(
      'playlist ID is required',
    );
    await expect(service.addItems('playlist', [])).rejects.toThrow(
      'At least one Spotify item URI is required',
    );
    await expect(
      service.addItems('playlist', Array.from({ length: 101 }, (_, index) => `spotify:track:${index}`)),
    ).rejects.toThrow('at most 100');
    expect(api.post).not.toHaveBeenCalled();
  });

  it('returns no playlist-item token for a terminal raw page', async () => {
    const api = createApi();
    vi.mocked(api.get).mockResolvedValue(
      page([{ added_at: null, is_local: false, item: null }], {
        limit: 50,
        offset: 150,
        total: 151,
        next: null,
      }),
    );

    await expect(
      new PlaylistService(api).getPlaylistItemsPage('id', { offset: 150 }),
    ).resolves.toEqual({ items: [], nextToken: null });
  });

  it('searches playlists and ignores nullable Spotify results', async () => {
    const api = createApi();
    vi.mocked(api.get).mockResolvedValue({ playlists: page([null, playlist]) });
    await expect(new SearchService(api).searchPlaylists('Workout')).resolves.toHaveLength(1);
    expect(api.get).toHaveBeenCalledWith('/search', {
      query: { q: 'Workout', type: 'playlist', limit: 10 },
    });
  });
});
