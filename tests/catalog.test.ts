import { describe, expect, it, vi } from 'vitest';

import { CatalogService } from '../src/services/catalog.service.js';
import { chapterToResume } from '../src/services/models.js';
import { SearchService } from '../src/services/search.service.js';
import type { SpotifyApi } from '../src/spotify/client.js';

function createApi(): SpotifyApi {
  return { get: vi.fn(), post: vi.fn(), put: vi.fn(), delete: vi.fn() };
}

const artist = {
  id: 'artist-id',
  uri: 'spotify:artist:artist-id',
  name: 'Linkin Park',
  images: [{ url: 'artist.jpg', height: 640, width: 640 }],
  external_urls: { spotify: 'https://open.spotify.com/artist/artist-id' },
};

const album = {
  id: 'album-id',
  uri: 'spotify:album:album-id',
  name: 'Meteora',
  album_type: 'album',
  artists: [artist],
  images: [{ url: 'album.jpg', height: 640, width: 640 }],
  release_date: '2003-03-25',
  total_tracks: 1,
  tracks: {
    items: [
      {
        id: 'track-id',
        uri: 'spotify:track:track-id',
        name: 'Numb',
        duration_ms: 185_000,
        artists: [artist],
      },
    ],
    limit: 50,
    offset: 0,
    total: 1,
    next: null,
    previous: null,
  },
};

describe('catalog services', () => {
  it('searches albums and artists with finite limits', async () => {
    const api = createApi();
    vi.mocked(api.get)
      .mockResolvedValueOnce({ albums: { items: [album] } })
      .mockResolvedValueOnce({ artists: { items: [artist] } });
    const search = new SearchService(api);

    await expect(search.searchAlbums('  Meteora  ', 500)).resolves.toMatchObject([
      { name: 'Meteora', artists: ['Linkin Park'] },
    ]);
    expect(api.get).toHaveBeenNthCalledWith(1, '/search', {
      query: { q: 'Meteora', type: 'album', limit: 10 },
    });
    await expect(search.searchArtists('Linkin Park', 5)).resolves.toMatchObject([
      { name: 'Linkin Park' },
    ]);
  });

  it('gets album and artist details from their documented endpoints', async () => {
    const api = createApi();
    vi.mocked(api.get).mockResolvedValueOnce(album).mockResolvedValueOnce(artist);
    const catalog = new CatalogService(api);

    await expect(catalog.getAlbum('album-id')).resolves.toMatchObject({
      name: 'Meteora',
      tracks: [{ name: 'Numb', album: 'Meteora' }],
    });
    await expect(catalog.getArtist('artist-id')).resolves.toMatchObject({
      name: 'Linkin Park',
    });
    expect(api.get).toHaveBeenNthCalledWith(1, '/albums/album-id');
    expect(api.get).toHaveBeenNthCalledWith(2, '/artists/artist-id');
  });

  it('gets an artist album page with a capped limit and the requested offset', async () => {
    const api = createApi();
    vi.mocked(api.get).mockResolvedValue({
      items: [album],
      limit: 10,
      offset: 20,
      total: 35,
      next: 'https://api.spotify.com/v1/artists/artist-id/albums?offset=30&limit=10',
      previous: 'https://api.spotify.com/v1/artists/artist-id/albums?offset=10&limit=10',
    });

    await expect(
      new CatalogService(api).getArtistAlbumsPage('artist/id', { offset: 20 }, 500),
    ).resolves.toMatchObject({
      items: [{ name: 'Meteora' }],
      nextToken: { offset: 30 },
      total: 35,
    });
    expect(api.get).toHaveBeenCalledWith('/artists/artist%2Fid/albums', {
      query: { limit: 10, offset: 20 },
    });
  });

  it('returns no token for a terminal artist album page', async () => {
    const api = createApi();
    vi.mocked(api.get).mockResolvedValue({
      items: [album],
      limit: 5,
      offset: 10,
      total: 11,
      next: null,
      previous: 'https://api.spotify.com/v1/artists/artist-id/albums?offset=5&limit=5',
    });

    await expect(
      new CatalogService(api).getArtistAlbumsPage('artist-id', { offset: 10 }, 5),
    ).resolves.toMatchObject({ nextToken: null, total: 11 });
  });

  it('advances artist album pages from raw paging metadata when mapped items are invalid', async () => {
    const api = createApi();
    vi.mocked(api.get).mockResolvedValue({
      items: [album, { ...album, id: '', uri: '' }],
      limit: 2,
      offset: 0,
      total: 4,
      next: 'https://api.spotify.com/v1/artists/artist-id/albums?offset=2&limit=2',
      previous: null,
    });

    await expect(new CatalogService(api).getArtistAlbumsPage('artist-id', undefined, 2)).resolves.toMatchObject({
      items: [{ id: 'album-id' }],
      nextToken: { offset: 2 },
    });
  });

  it('sorts each artist album page newest-first without eagerly loading the next page', async () => {
    const api = createApi();
    const newest = {
      ...album,
      id: 'newest-id',
      uri: 'spotify:album:newest-id',
      name: 'Newest Album',
      release_date: '2025-02',
    };
    vi.mocked(api.get).mockResolvedValue({
      items: [album, newest],
      limit: 2,
      offset: 0,
      total: 4,
      next: 'https://api.spotify.com/v1/artists/artist-id/albums?offset=2&limit=2',
      previous: null,
    });

    await expect(new CatalogService(api).getArtistAlbums('artist/id', 2)).resolves.toMatchObject([
      { name: 'Newest Album', releaseDate: '2025-02' },
      { name: 'Meteora', releaseDate: '2003-03-25' },
    ]);
    expect(api.get).toHaveBeenCalledOnce();
  });
});

/** Shaped like /shows/{id}/episodes: no show on each episode, and null for unavailable ones. */
function episodeItem(number: number, overrides: Record<string, unknown> = {}) {
  return {
    type: 'episode',
    id: `ep-${number}`,
    uri: `spotify:episode:ep-${number}`,
    name: `Episode ${number}`,
    duration_ms: 60_000,
    release_date: '2026-11-30',
    is_playable: true,
    resume_point: { fully_played: false, resume_position_ms: 0 },
    ...overrides,
  };
}

const show = { id: 'show-1', name: 'The Rest Is History', uri: 'spotify:show:show-1' };

describe('podcasts', () => {
  it('searches podcasts and episodes, dropping null and unplayable results', async () => {
    const api = createApi();
    vi.mocked(api.get)
      .mockResolvedValueOnce({
        shows: {
          items: [
            null,
            { id: 'show-1', uri: 'spotify:show:show-1', name: 'The Rest Is History', total_episodes: 746, images: [], media_type: 'mixed' },
            { id: 'show-2', uri: 'spotify:show:show-2', name: 'ExplorerCast', total_episodes: 34, images: [], media_type: 'audio' },
          ],
        },
      })
      .mockResolvedValueOnce({
        episodes: { items: [episodeItem(1), null, episodeItem(2, { is_playable: false })] },
      });
    const search = new SearchService(api);

    await expect(search.searchShows('history')).resolves.toEqual([
      { id: 'show-1', uri: 'spotify:show:show-1', name: 'The Rest Is History', totalEpisodes: 746, hasVideo: true },
      { id: 'show-2', uri: 'spotify:show:show-2', name: 'ExplorerCast', totalEpisodes: 34, hasVideo: false },
    ]);
    await expect(search.searchEpisodes('history')).resolves.toEqual([
      {
        id: 'ep-1',
        uri: 'spotify:episode:ep-1',
        name: 'Episode 1',
        show: '',
        isAudiobookChapter: false,
        durationMs: 60_000,
        releaseDate: '2026-11-30',
        resumePoint: { positionMs: 0, fullyPlayed: false },
      },
    ]);
    expect(api.get).toHaveBeenLastCalledWith('/search', { query: { q: 'history', type: 'episode', limit: 10 } });
  });

  it('lists a show\'s episodes with the show filled in and null entries left out', async () => {
    const api = createApi();
    vi.mocked(api.get).mockResolvedValue({
      items: [null, episodeItem(727)],
      limit: 10,
      offset: 0,
      total: 746,
      next: 'https://api.spotify.com/v1/shows/show-1/episodes?offset=10',
    });

    const page = await new CatalogService(api).getShowEpisodesPage({ ...show, hasVideo: true }, undefined, 10);

    expect(api.get).toHaveBeenCalledWith('/shows/show-1/episodes', { query: { limit: 10, offset: 0 } });
    expect(page.items.map((episode) => [episode.name, episode.show, episode.showUri, episode.hasVideo])).toEqual([
      ['Episode 727', 'The Rest Is History', 'spotify:show:show-1', true],
    ]);
    expect(page.nextToken).toEqual({ offset: 10 });
    expect(page.total).toBe(746);
  });

  it('finds an episode by number across pages, counting as the list shows them', async () => {
    const api = createApi();
    const firstPage = [null, ...Array.from({ length: 49 }, (_, index) => episodeItem(index + 1))];
    vi.mocked(api.get)
      .mockResolvedValueOnce({ items: firstPage, limit: 50, offset: 0, total: 60, next: 'next' })
      .mockResolvedValueOnce({
        items: Array.from({ length: 10 }, (_, index) => episodeItem(index + 50)),
        limit: 50,
        offset: 50,
        total: 60,
        next: null,
      });
    const catalog = new CatalogService(api);

    await expect(catalog.getShowEpisode(show, 50)).resolves.toMatchObject({ name: 'Episode 50' });
    expect(api.get).toHaveBeenLastCalledWith('/shows/show-1/episodes', { query: { limit: 50, offset: 50 } });
    vi.mocked(api.get)
      .mockResolvedValueOnce({ items: firstPage, limit: 50, offset: 0, total: 60, next: 'next' })
      .mockResolvedValueOnce({ items: [], limit: 50, offset: 50, total: 60, next: null });
    await expect(catalog.getShowEpisode(show, 60)).resolves.toBeNull();
  });
});

describe('audiobooks', () => {
  const book = { id: 'book-1', name: 'The Alaskans', uri: 'spotify:show:book-1' };

  /** Shaped like /audiobooks/{id}/chapters: type chapter, an episode URI, and the book's release date. */
  function chapterItem(number: number, resume: { fully_played: boolean; resume_position_ms: number }) {
    return {
      type: 'chapter',
      id: `ch-${number}`,
      uri: `spotify:episode:ch-${number}`,
      name: `Chapter ${number}`,
      chapter_number: number,
      duration_ms: 1_800_000,
      release_date: '2026-10-20',
      is_playable: true,
      resume_point: resume,
    };
  }

  it.each([
    ['the furthest started chapter after the last finished one', [[true, 0], [false, 63_868], [false, 0]], 1],
    ['the chapter after the last finished one', [[true, 0], [true, 0], [false, 0]], 2],
    ['past an old started chapter to the one after the last finished', [[false, 5_000], [true, 0], [false, 0]], 2],
    ['the first chapter of an unstarted book', [[false, 0], [false, 0]], 0],
    ['the first chapter of a finished book', [[true, 0], [true, 0]], 0],
  ] as const)('resumes at %s', (_case, points, expected) => {
    const chapters = points.map(([fullyPlayed, positionMs]) => ({ resumePoint: { fullyPlayed, positionMs } }));
    expect(chapterToResume(chapters)).toBe(expected);
    expect(chapterToResume([])).toBe(0);
  });

  it('searches audiobooks with their authors', async () => {
    const api = createApi();
    vi.mocked(api.get).mockResolvedValue({
      audiobooks: {
        items: [null, {
          id: 'book-1',
          uri: 'spotify:show:book-1',
          name: 'The Alaskans',
          authors: [{ name: 'Steven Rinella' }],
          narrators: [{ name: 'Steven Rinella' }],
          total_chapters: 14,
          type: 'audiobook',
        }],
      },
    });

    await expect(new SearchService(api).searchAudiobooks('alaskans')).resolves.toEqual([
      { id: 'book-1', uri: 'spotify:show:book-1', name: 'The Alaskans', authors: ['Steven Rinella'], totalChapters: 14 },
    ]);
    expect(api.get).toHaveBeenCalledWith('/search', { query: { q: 'alaskans', type: 'audiobook', limit: 10 } });
  });

  it('lists chapters as chapters of the book, without the book\'s release date', async () => {
    const api = createApi();
    vi.mocked(api.get).mockResolvedValue({
      items: [chapterItem(0, { fully_played: false, resume_position_ms: 0 }), null],
      limit: 10,
      offset: 0,
      total: 14,
      next: 'next',
    });

    const page = await new CatalogService(api).getAudiobookChaptersPage(book);

    expect(api.get).toHaveBeenCalledWith('/audiobooks/book-1/chapters', { query: { limit: 10, offset: 0 } });
    expect(page.items).toEqual([{
      id: 'ch-0',
      uri: 'spotify:episode:ch-0',
      name: 'Chapter 0',
      show: 'The Alaskans',
      showUri: 'spotify:show:book-1',
      isAudiobookChapter: true,
      durationMs: 1_800_000,
      resumePoint: { positionMs: 0, fullyPlayed: false },
    }]);
  });

  it('finds the chapter to resume across every page, with its number', async () => {
    const api = createApi();
    vi.mocked(api.get)
      .mockResolvedValueOnce({
        items: Array.from({ length: 50 }, (_, index) => chapterItem(index, { fully_played: true, resume_position_ms: 0 })),
        limit: 50,
        offset: 0,
        total: 52,
        next: 'next',
      })
      .mockResolvedValueOnce({
        items: [
          chapterItem(50, { fully_played: false, resume_position_ms: 90_000 }),
          chapterItem(51, { fully_played: false, resume_position_ms: 0 }),
        ],
        limit: 50,
        offset: 50,
        total: 52,
        next: null,
      });

    await expect(new CatalogService(api).getAudiobookChapterToResume(book)).resolves.toMatchObject({
      chapter: { name: 'Chapter 50', resumePoint: { positionMs: 90_000 } },
      number: 51,
    });
    expect(api.get).toHaveBeenCalledTimes(2);
  });
});

