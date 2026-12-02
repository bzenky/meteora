import { describe, expect, it, vi } from 'vitest';

import {
  LibraryService,
  describeLibraryChange,
} from '../src/services/library.service.js';
import type { SpotifyApi } from '../src/spotify/client.js';

function createApi(): SpotifyApi {
  return { get: vi.fn(), post: vi.fn(), put: vi.fn(), delete: vi.fn() };
}

const track = {
  id: 'track-id',
  uri: 'spotify:track:track-id',
  name: 'Numb',
  duration_ms: 185_000,
  artists: [{ id: 'artist-id', name: 'Linkin Park' }],
  album: { name: 'Meteora', images: [] },
};

// Shaped like a real /me/player item for a podcast episode: no episode image, so the show's is used.
const episode = {
  type: 'episode',
  id: 'ep-1',
  uri: 'spotify:episode:ep-1',
  name: '727. Age of Extinction',
  duration_ms: 4_580_117,
  images: [],
  show: {
    name: 'The Rest Is History',
    uri: 'spotify:show:show-1',
    total_episodes: 746,
    images: [{ url: 'https://i.scdn.co/image/show', height: 640, width: 640 }],
  },
};

describe('LibraryService', () => {
  it.each([true, false])('reads saved status (%s) through the URI library endpoint', async (saved) => {
    const api = createApi();
    vi.mocked(api.get).mockResolvedValue([saved]);
    const signal = new AbortController().signal;

    await expect(new LibraryService(api).isSaved(` ${track.uri} `, signal)).resolves.toBe(saved);
    expect(api.get).toHaveBeenCalledWith('/me/library/contains', {
      query: { uris: track.uri }, signal,
    });
  });

  it.each([[[]], ['yes'], [[null]], [{ saved: true }]])(
    'does not interpret a malformed status response (%j) as unsaved',
    async (response) => {
      const api = createApi();
      vi.mocked(api.get).mockResolvedValue(response);
      await expect(new LibraryService(api).isSaved(track.uri)).rejects.toThrow('invalid saved status');
    },
  );

  it.each([
    'spotify:user:someone',
    'spotify:track:',
    'https://open.spotify.com/track/abc',
    '',
  ])('rejects the unsupported URI %j instead of silently skipping it', async (uri) => {
    const api = createApi();
    const library = new LibraryService(api);

    await expect(library.saveItem(uri)).rejects.toThrow(/Cannot save or follow/);
    await expect(library.removeItem(uri)).rejects.toThrow(/Cannot save or follow/);
    await expect(library.isSaved(uri)).rejects.toThrow(/Cannot save or follow/);
    await expect(library.toggleSaved(uri)).rejects.toThrow(/Cannot save or follow/);
    expect(api.put).not.toHaveBeenCalled();
    expect(api.delete).not.toHaveBeenCalled();
    expect(api.get).not.toHaveBeenCalled();
  });

  it('shows an unsupported URI on one sanitized line', async () => {
    const library = new LibraryService(createApi());
    await expect(library.saveItem('spotify:episode:x\u001b[31m\nforged')).rejects.toThrow(
      'Cannot save or follow "spotify:episode:x forged".',
    );
  });


  it('uses one copy registry for every kind', () => {
    expect(describeLibraryChange('track', true, 'Numb')).toBe('Liked track Numb');
    expect(describeLibraryChange('album', true, 'Meteora')).toBe('Saved album Meteora');
    expect(describeLibraryChange('album', false, 'Meteora')).toBe('Removed album Meteora');
    expect(describeLibraryChange('artist', true, 'Linkin Park')).toBe('Followed artist Linkin Park');
    expect(describeLibraryChange('playlist', false, 'Workout')).toBe('Unfollowed playlist Workout');
    expect(describeLibraryChange('podcast', true, 'The Rest Is History')).toBe('Saved podcast The Rest Is History');
  });

  it.each([
    ['spotify:album:album-id'],
    ['spotify:artist:artist-id'],
    ['spotify:playlist:playlist-id'],
    ['spotify:show:show-id'],
    ['spotify:episode:episode-id'],
  ])('saves and removes %s with URI query parameters on /me/library', async (uri) => {
    const api = createApi();
    const library = new LibraryService(api);
    await library.saveItem(` ${uri} `);
    await library.removeItem(uri);

    expect(api.put).toHaveBeenCalledWith('/me/library', { query: { uris: uri } });
    expect(api.delete).toHaveBeenCalledWith('/me/library', { query: { uris: uri } });
  });

  it('toggles from the current saved state and reports the new state', async () => {
    const api = createApi();
    vi.mocked(api.get).mockResolvedValueOnce([false]).mockResolvedValueOnce([true]);
    const library = new LibraryService(api);
    const uri = 'spotify:album:album-id';

    await expect(library.toggleSaved(uri)).resolves.toBe(true);
    expect(api.put).toHaveBeenCalledExactlyOnceWith('/me/library', { query: { uris: uri } });
    await expect(library.toggleSaved(uri)).resolves.toBe(false);
    expect(api.delete).toHaveBeenCalledExactlyOnceWith('/me/library', { query: { uris: uri } });
  });

  it('does not write when the saved state cannot be read', async () => {
    const api = createApi();
    vi.mocked(api.get).mockResolvedValue([]);
    await expect(new LibraryService(api).toggleSaved(track.uri)).rejects.toThrow('invalid saved status');
    expect(api.put).not.toHaveBeenCalled();
    expect(api.delete).not.toHaveBeenCalled();
  });

  it('reads saved albums with the added date and continues by offset', async () => {
    const api = createApi();
    vi.mocked(api.get).mockResolvedValue({
      items: [
        {
          added_at: '2026-02-03T00:00:00Z',
          album: {
            id: 'album-id',
            uri: 'spotify:album:album-id',
            name: 'Meteora',
            artists: [{ id: 'artist-id', name: 'Linkin Park' }],
            images: [],
            total_tracks: 13,
          },
        },
        { added_at: '2026-02-04T00:00:00Z', album: { name: 'No id', images: [] } },
      ],
      limit: 2,
      offset: 20,
      total: 45,
      next: 'https://api.spotify.com/v1/me/albums?offset=22&limit=2',
      previous: null,
    });
    const signal = new AbortController().signal;

    await expect(new LibraryService(api).getSavedAlbumsPage({ offset: 20 }, 2, signal)).resolves.toEqual({
      items: [
        {
          addedAt: '2026-02-03T00:00:00Z',
          album: {
            id: 'album-id',
            uri: 'spotify:album:album-id',
            name: 'Meteora',
            artists: ['Linkin Park'],
            totalTracks: 13,
          },
        },
      ],
      nextToken: { offset: 22 },
      total: 45,
    });
    expect(api.get).toHaveBeenCalledWith('/me/albums', {
      query: { limit: 2, offset: 20 }, signal,
    });
  });

  it('pages followed artists by cursor and stops when Spotify sends no next page', async () => {
    const api = createApi();
    const artistBody = {
      id: 'artist-id', uri: 'spotify:artist:artist-id', name: 'Linkin Park', images: [],
    };
    vi.mocked(api.get)
      .mockResolvedValueOnce({
        artists: {
          items: [artistBody],
          next: 'https://api.spotify.com/v1/me/following?type=artist&after=artist-id&limit=1',
          cursors: { after: 'artist-id' },
          total: 2,
          limit: 1,
        },
      })
      .mockResolvedValueOnce({
        artists: { items: [{ ...artistBody, id: 'b', uri: 'spotify:artist:b', name: 'Deftones' }], next: null, cursors: { after: 'b' }, total: 2, limit: 1 },
      });
    const library = new LibraryService(api);

    const first = await library.getFollowedArtistsPage(undefined, 1);
    expect(first).toEqual({
      items: [{ id: 'artist-id', uri: 'spotify:artist:artist-id', name: 'Linkin Park' }],
      nextToken: { after: 'artist-id' },
      total: 2,
    });
    expect(api.get).toHaveBeenNthCalledWith(1, '/me/following', {
      query: { type: 'artist', limit: 1 },
    });

    const second = await library.getFollowedArtistsPage(first.nextToken ?? undefined, 1);
    expect(api.get).toHaveBeenNthCalledWith(2, '/me/following', {
      query: { type: 'artist', limit: 1, after: 'artist-id' },
    });
    expect(second.items.map((item) => item.name)).toEqual(['Deftones']);
    expect(second.nextToken).toBeNull();
  });

  it('does not invent a followed-artists continuation without a cursor', async () => {
    const api = createApi();
    vi.mocked(api.get).mockResolvedValue({
      artists: { items: [], next: 'https://api.spotify.com/v1/me/following?after=x', limit: 20 },
    });
    await expect(new LibraryService(api).getFollowedArtistsPage()).resolves.toEqual({
      items: [], nextToken: null,
    });
  });

  it('keeps getLikedTracks compatible by returning first-page items', async () => {
    const api = createApi();
    vi.mocked(api.get).mockResolvedValue({
      items: [{ added_at: '2026-01-01T00:00:00Z', track }],
      limit: 5,
      offset: 0,
      total: 1,
      next: null,
      previous: null,
    });

    await expect(new LibraryService(api).getLikedTracks(5)).resolves.toMatchObject([
      { addedAt: '2026-01-01T00:00:00Z', track: { name: 'Numb' } },
    ]);
    expect(api.get).toHaveBeenCalledWith('/me/tracks', {
      query: { limit: 5, offset: 0 },
    });
  });

  it('continues an offset page even when invalid items are filtered out', async () => {
    const api = createApi();
    vi.mocked(api.get).mockResolvedValue({
      items: [
        { added_at: '2026-01-01T00:00:00Z', track },
        { added_at: '2026-01-01T00:01:00Z', track: { type: 'episode' } },
      ],
      limit: 2,
      offset: 40,
      total: 100,
      next: 'https://api.spotify.com/v1/me/tracks?offset=42&limit=2',
      previous: 'https://api.spotify.com/v1/me/tracks?offset=38&limit=2',
    });

    const signal = new AbortController().signal;
    await expect(
      new LibraryService(api).getLikedTracksPage({ offset: 40 }, 500, signal),
    ).resolves.toMatchObject({
      items: [{ track: { name: 'Numb' } }],
      nextToken: { offset: 42 },
    });
    expect(api.get).toHaveBeenCalledWith('/me/tracks', {
      query: { limit: 50, offset: 40 },
      signal,
    });
  });

  it('returns no continuation for a terminal liked-tracks page', async () => {
    const api = createApi();
    vi.mocked(api.get).mockResolvedValue({
      items: [],
      limit: 20,
      offset: 100,
      total: 100,
      next: null,
      previous: 'https://api.spotify.com/v1/me/tracks?offset=80&limit=20',
    });

    await expect(
      new LibraryService(api).getLikedTracksPage({ offset: 100 }),
    ).resolves.toEqual({ items: [], nextToken: null });
  });

  it('likes the current track and safely ignores an incomplete episode', async () => {
    const api = createApi();
    vi.mocked(api.get)
      .mockResolvedValueOnce({ is_playing: true, progress_ms: 0, item: track })
      .mockResolvedValueOnce({
        is_playing: true,
        progress_ms: 0,
        item: { type: 'episode', uri: 'spotify:episode:id' },
      });
    const library = new LibraryService(api);

    await expect(library.saveCurrentItem()).resolves.toMatchObject({ kind: 'track', track: { name: 'Numb' } });
    await expect(library.saveCurrentItem()).resolves.toBeNull();
    expect(api.get).toHaveBeenCalledWith('/me/player', { query: { additional_types: 'episode' } });
    expect(api.put).toHaveBeenCalledExactlyOnceWith('/me/library', { query: { uris: track.uri } });
  });

  it('pages saved podcasts and saved episodes', async () => {
    const api = createApi();
    vi.mocked(api.get)
      .mockResolvedValueOnce({
        items: [{ added_at: '2024-02-26T16:11:11Z', show: { id: 'show-1', ...episode.show } }],
        limit: 20,
        offset: 0,
        total: 10,
        next: 'https://api.spotify.com/v1/me/shows?offset=20',
      })
      .mockResolvedValueOnce({
        items: [{ added_at: '2022-08-27T12:56:12Z', episode }],
        limit: 20,
        offset: 0,
        total: 2,
        next: null,
      });
    const library = new LibraryService(api);

    await expect(library.getSavedShowsPage()).resolves.toEqual({
      items: [{
        id: 'show-1',
        uri: 'spotify:show:show-1',
        name: 'The Rest Is History',
        totalEpisodes: 746,
        hasVideo: false,
        imageUrl: 'https://i.scdn.co/image/show',
      }],
      nextToken: { offset: 20 },
      total: 10,
    });
    await expect(library.getSavedEpisodesPage(undefined, 5)).resolves.toMatchObject({
      items: [{ uri: 'spotify:episode:ep-1', show: 'The Rest Is History' }],
      nextToken: null,
      total: 2,
    });
    expect(api.get).toHaveBeenLastCalledWith('/me/episodes', { query: { limit: 5, offset: 0 } });
  });

  it('pages saved audiobooks, which Spotify lists without a wrapper', async () => {
    const api = createApi();
    vi.mocked(api.get).mockResolvedValue({
      items: [{
        id: 'book-1',
        uri: 'spotify:show:book-1',
        name: 'The Alaskans',
        authors: [{ name: 'Steven Rinella' }],
        total_chapters: 14,
        type: 'audiobook',
      }],
      limit: 20,
      offset: 0,
      total: 1,
      next: null,
    });

    await expect(new LibraryService(api).getSavedAudiobooksPage()).resolves.toEqual({
      items: [{ id: 'book-1', uri: 'spotify:show:book-1', name: 'The Alaskans', authors: ['Steven Rinella'], totalChapters: 14 }],
      nextToken: null,
      total: 1,
    });
    expect(api.get).toHaveBeenCalledWith('/me/audiobooks', { query: { limit: 20, offset: 0 } });
  });

  it('saves the current podcast episode', async () => {
    const api = createApi();
    vi.mocked(api.get).mockResolvedValue({ is_playing: true, progress_ms: 0, item: episode });

    await expect(new LibraryService(api).saveCurrentItem()).resolves.toEqual({
      kind: 'episode',
      episode: {
        id: 'ep-1',
        uri: 'spotify:episode:ep-1',
        name: '727. Age of Extinction',
        show: 'The Rest Is History',
        showUri: 'spotify:show:show-1',
        isAudiobookChapter: false,
        durationMs: 4_580_117,
        imageUrl: 'https://i.scdn.co/image/show',
      },
    });
    expect(api.put).toHaveBeenCalledExactlyOnceWith('/me/library', { query: { uris: 'spotify:episode:ep-1' } });
  });

  it('unlikes the current track by URI', async () => {
    const api = createApi();
    vi.mocked(api.get).mockResolvedValue({ is_playing: true, progress_ms: 0, item: track });

    await expect(new LibraryService(api).removeCurrentItem()).resolves.toMatchObject({ track: { name: 'Numb' } });
    expect(api.delete).toHaveBeenCalledExactlyOnceWith('/me/library', { query: { uris: track.uri } });
  });
});
