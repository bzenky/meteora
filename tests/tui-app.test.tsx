import { Text } from 'ink';
import Image, { defaultTerminalInfo, TerminalInfoContext } from 'ink-picture';
import { render } from 'ink-testing-library';
import { useEffect } from 'react';
import { describe, expect, it, vi } from 'vitest';

import type { CurrentPlayback } from '../src/services/models.js';
import { DeviceChoiceRequiredError, NoActiveDeviceError } from '../src/utils/errors.js';

type TrackPlayback = Extract<CurrentPlayback, { kind: 'track' }>;
import { TuiApp, type TuiPlayer } from '../src/tui/app.js';
import { DevelopmentQuotaExceededError } from '../src/utils/errors.js';
import type { TuiSearch } from '../src/tui/search-screen.js';

const artworkLifecycle = vi.hoisted(() => ({ mount: vi.fn(), unmount: vi.fn() }));

vi.mock('ink-picture', async (importOriginal) => {
  const actual = await importOriginal<typeof import('ink-picture')>();
  return {
    ...actual,
    // Graphics protocols leave the alt placeholder in Ink's text layer after loading.
    default: vi.fn(function MockImage({ alt }: { alt?: string }) {
      useEffect(() => {
        artworkLifecycle.mount();
        return () => {
          artworkLifecycle.unmount();
        };
      }, []);
      return <Text>{alt}</Text>;
    }),
  };
});

const playback: TrackPlayback = {
  kind: 'track',
  isPlaying: true,
  progressMs: 74_000,
  deviceName: 'Notebook',
  volumePercent: 42,
  shuffleState: true,
  repeatMode: 'track',
  track: {
    id: 'track-1',
    uri: 'spotify:track:track-1',
    name: 'Breaking the Habit',
    artists: ['Linkin Park'],
    album: 'Meteora',
    imageUrl: 'https://i.scdn.co/image/artwork',
    durationMs: 196_000,
  },
};

function createPlayer(): TuiPlayer {
  return {
    getCurrentPlayback: vi.fn().mockResolvedValue(playback),
    pause: vi.fn().mockResolvedValue(undefined),
    playContext: vi.fn().mockResolvedValue(undefined),
    playTrack: vi.fn().mockResolvedValue(undefined),
    playEpisode: vi.fn().mockResolvedValue(undefined),
    confirmEpisodeStarted: vi.fn().mockResolvedValue(undefined),
    resume: vi.fn().mockResolvedValue(undefined),
    next: vi.fn().mockResolvedValue(undefined),
    previous: vi.fn().mockResolvedValue(undefined),
    seek: vi.fn(async (position: number) => position),
    setRepeat: vi.fn().mockResolvedValue(undefined),
    setShuffle: vi.fn().mockResolvedValue(undefined),
    setVolume: vi.fn(async (volume: number) => volume),
  };
}

function createSearch(): TuiSearch {
  return {
    searchAlbums: vi.fn().mockResolvedValue([]),
    searchArtists: vi.fn().mockResolvedValue([]),
    searchPlaylists: vi.fn().mockResolvedValue([]),
    searchTracks: vi.fn().mockResolvedValue([]),
    searchShows: vi.fn().mockResolvedValue([]),
    searchEpisodes: vi.fn().mockResolvedValue([]),
    searchAudiobooks: vi.fn().mockResolvedValue([]),
  };
}

async function tabToLiked(view: ReturnType<typeof render>): Promise<void> {
  view.stdin.write('\t');
  await vi.waitFor(() => expect(view.lastFrame()).toContain('No albums found.'));
  view.stdin.write('\t');
  await vi.waitFor(() => expect(view.lastFrame()).toContain('No artists found.'));
  view.stdin.write('\t');
}

function createTuiProps(player: TuiPlayer, search: TuiSearch) {
  return {
    player,
    search,
    queue: {
      getQueue: vi.fn().mockResolvedValue({ currentlyPlaying: null, queue: [] }),
      addItem: vi.fn().mockResolvedValue(undefined),
    },
    device: {
      getDevices: vi.fn().mockResolvedValue([]),
      transferPlayback: vi.fn().mockResolvedValue(undefined),
    },
    config: {
      read: vi.fn().mockResolvedValue({
        spotifyClientId: null,
        defaultDevice: null,
        watchAfterPlay: false,
        refreshIntervalMs: 1_000,
      }),
      set: vi.fn().mockResolvedValue(undefined),
      resetKey: vi.fn().mockResolvedValue(undefined),
    },
    playlists: {
      listPlaylistsPage: vi.fn().mockResolvedValue({ items: [], nextToken: null }),
      getPlaylistItemsPage: vi.fn().mockResolvedValue({ items: [], nextToken: null }),
      updatePlaylistDetails: vi.fn().mockResolvedValue(undefined),
      addItems: vi.fn().mockResolvedValue(undefined),
      removeItem: vi.fn().mockResolvedValue(undefined),
      moveItem: vi.fn().mockResolvedValue(undefined),
      getItemAt: vi.fn().mockResolvedValue(null),
      restoreItem: vi.fn(),
    },
    auth: {
      getCurrentUser: vi.fn().mockResolvedValue({ id: 'user-1', displayName: 'Zenky' }),
    },
    library: {
      isSaved: vi.fn().mockResolvedValue(false),
      saveItem: vi.fn().mockResolvedValue(undefined),
      removeItem: vi.fn().mockResolvedValue(undefined),
      getLikedTracksPage: vi.fn().mockResolvedValue({ items: [], nextToken: null }),
      getTopTracksPage: vi.fn().mockResolvedValue({ items: [], nextToken: null }),
      getTopArtistsPage: vi.fn().mockResolvedValue({ items: [], nextToken: null }),
      getSavedAlbumsPage: vi.fn().mockResolvedValue({ items: [], nextToken: null }),
      getFollowedArtistsPage: vi.fn().mockResolvedValue({ items: [], nextToken: null }),
      getSavedShowsPage: vi.fn().mockResolvedValue({ items: [], nextToken: null }),
      getSavedEpisodesPage: vi.fn().mockResolvedValue({ items: [], nextToken: null }),
      getSavedAudiobooksPage: vi.fn().mockResolvedValue({ items: [], nextToken: null }),
      toggleSaved: vi.fn().mockResolvedValue(true),
    },
    recent: {
      getRecentlyPlayedPage: vi.fn().mockResolvedValue({ items: [], nextToken: null }),
    },
    catalog: {
      getShowEpisodesPage: vi.fn().mockResolvedValue({ items: [], nextToken: null }),
      getAudiobookChaptersPage: vi.fn().mockResolvedValue({ items: [], nextToken: null }),
      getShowEpisode: vi.fn().mockResolvedValue(null),
      getAudiobookChapterToResume: vi.fn().mockResolvedValue(null),
    },
    lyrics: {
      getLyrics: vi.fn().mockResolvedValue(null),
    },
    terminalSize: { columns: 100, rows: 30 },
  };
}

describe('TuiApp', () => {
  it.each([
    { columns: 80, rows: 24 },
    { columns: 100, rows: 28 },
  ])('keeps every Library row on its own line at $columns x $rows', async (size) => {
    const props = createTuiProps(createPlayer(), createSearch());
    const name = (index: number) => `Playlist ${String(index + 1).padStart(2, '0')}`;
    props.playlists.listPlaylistsPage.mockResolvedValue({
      items: Array.from({ length: 20 }, (_, index) => ({ id: `p${index}`, uri: `spotify:playlist:p${index}`, name: name(index), ownerName: 'Owner', totalTracks: 10 })),
      nextToken: 'next',
    });
    props.playlists.getPlaylistItemsPage.mockResolvedValue({
      items: Array.from({ length: 21 }, (_, index) => ({ ...playback.track, id: `t${index}`, uri: `spotify:track:t${index}`, name: `Song ${String(index + 1).padStart(2, '0')}`, artists: ['Band'] })),
      nextToken: null,
    });
    const expectRowsIntact = (frame: string, row: RegExp, footer: string) => {
      const lines = frame.split('\n');
      expect(lines.length).toBeLessThanOrEqual(size.rows);
      const listed = lines.filter((line) => row.test(line));
      expect(listed.length).toBeGreaterThan(3);
      for (const line of listed) expect(line).toMatch(new RegExp(`^│ [› ] ${row.source} — \\S+ · \\d+ tracks? *│$|^│ [› ] ${row.source} — Band *│$`));
      const numbers = listed.map((line) => Number(/(\d\d)/.exec(line)?.[1]));
      expect(numbers).toEqual(numbers.map((_, index) => numbers[0]! + index));
      expect(frame).toContain(footer);
      expect(frame).toContain('[Ctrl+X] Exit');
    };
    const view = render(<TuiApp {...props} terminalSize={size} refreshIntervalMs={60_000} />);
    try {
      await vi.waitFor(() => expect(props.library.isSaved).toHaveBeenCalledOnce());
      view.stdin.write('l');
      await vi.waitFor(() => expect(view.lastFrame()).toContain('Page 1'));
      expectRowsIntact(view.lastFrame() ?? '', /Playlist \d\d/, 'n next');
      view.stdin.write('\r');
      await vi.waitFor(() => expect(view.lastFrame()).toContain('Playlist tracks'));
      await vi.waitFor(() => expect(view.lastFrame()).toContain('Page 1'));
      expectRowsIntact(view.lastFrame() ?? '', /Song \d\d/, 'n unavailable');
    } finally { view.unmount(); }
  });

  it('keeps the Library footer right under a short list', async () => {
    const props = createTuiProps(createPlayer(), createSearch());
    props.playlists.listPlaylistsPage.mockResolvedValue({
      items: ['Morning', 'Evening'].map((name) => ({ id: name, uri: `spotify:playlist:${name}`, name, ownerName: 'Owner', totalTracks: 3 })),
      nextToken: null,
    });
    const view = render(<TuiApp {...props} terminalSize={{ columns: 80, rows: 40 }} refreshIntervalMs={60_000} />);
    try {
      await vi.waitFor(() => expect(props.library.isSaved).toHaveBeenCalledOnce());
      view.stdin.write('l');
      await vi.waitFor(() => expect(view.lastFrame()).toContain('Page 1'));
      const lines = (view.lastFrame() ?? '').split('\n');
      const first = lines.findIndex((line) => line.includes('Morning'));
      expect(lines.slice(first, first + 4).map((line) => line.replace(/^│ | *│$/g, ''))).toEqual([
        '› Morning — Owner · 3 tracks',
        '  Evening — Owner · 3 tracks',
        'Page 1 · p unavailable · n unavailable',
        '',
      ]);
      expect(lines[first + 4]).toContain('Enter open/play');
    } finally { view.unmount(); }
  });

  it('refits the Library list when the terminal is resized', async () => {
    const props = createTuiProps(createPlayer(), createSearch());
    props.playlists.listPlaylistsPage.mockResolvedValue({
      items: Array.from({ length: 30 }, (_, index) => ({ id: `p${index}`, uri: `spotify:playlist:p${index}`, name: `Playlist ${String(index + 1).padStart(2, '0')}`, ownerName: 'Owner', totalTracks: 10 })),
      nextToken: null,
    });
    const listed = () => (view.lastFrame() ?? '').split('\n').filter((line) => /Playlist \d\d/.test(line)).length;
    const view = render(<TuiApp {...props} terminalSize={{ columns: 80, rows: 24 }} refreshIntervalMs={60_000} />);
    try {
      await vi.waitFor(() => expect(props.library.isSaved).toHaveBeenCalledOnce());
      view.stdin.write('l');
      await vi.waitFor(() => expect(view.lastFrame()).toContain('Page 1'));
      const short = listed();
      view.rerender(<TuiApp {...props} terminalSize={{ columns: 120, rows: 24 }} refreshIntervalMs={60_000} />);
      await vi.waitFor(() => expect(listed()).toBeGreaterThan(short));
      view.rerender(<TuiApp {...props} terminalSize={{ columns: 80, rows: 34 }} refreshIntervalMs={60_000} />);
      await vi.waitFor(() => expect(listed()).toBe(short + 10));
      view.rerender(<TuiApp {...props} terminalSize={{ columns: 80, rows: 24 }} refreshIntervalMs={60_000} />);
      await vi.waitFor(() => expect(listed()).toBe(short));
      expect(view.lastFrame()?.split('\n').length).toBeLessThanOrEqual(24);
      expect(view.lastFrame()).toContain('Esc back');
    } finally { view.unmount(); }
  });

  it('keeps filtering within a small TUI viewport', async () => {
    const props = createTuiProps(createPlayer(), createSearch());
    props.playlists.listPlaylistsPage.mockResolvedValue({ items: [{ id: 'workout', uri: 'spotify:playlist:workout', name: 'Workout '.repeat(40), ownerName: 'Me', totalTracks: 16 }], nextToken: null });
    props.playlists.getPlaylistItemsPage.mockResolvedValue({ items: Array.from({ length: 16 }, (_, index) => ({ ...playback.track, id: `track-${index}`, name: index === 15 ? 'Final track ' + 'a very long title '.repeat(10) : `Playlist song ${index}`, artists: ['Linkin Park ' + 'long artist '.repeat(10)] })), nextToken: null });
    const view = render(<TuiApp {...props} terminalSize={{ columns: 100, rows: 30 }} refreshIntervalMs={60_000} />);
    try {
      await vi.waitFor(() => expect(props.library.isSaved).toHaveBeenCalledOnce());
      view.stdin.write('l');
      await vi.waitFor(() => expect(view.lastFrame()).toContain('Workout'));
      view.stdin.write('\r');
      await vi.waitFor(() => expect(view.lastFrame()).toContain('Playlist tracks'));
      view.stdin.write('/'); view.stdin.write('linkin '.repeat(15));
      await vi.waitFor(() => expect(view.lastFrame()).toContain('Filter: linkin'));
      await vi.waitFor(() => expect(view.lastFrame()).toContain('16 matches'));
      view.rerender(<TuiApp {...props} terminalSize={{ columns: 40, rows: 18 }} refreshIntervalMs={60_000} />);
      await vi.waitFor(() => expect(view.lastFrame()).toContain('Filter: linkin'));
      view.stdin.write('\u001b[A');
      await vi.waitFor(() => expect(view.lastFrame()).toContain('› Final track'));
      const lines = (view.lastFrame() ?? '').split('\n');
      expect(view.lastFrame()).toContain('[Ctrl+X] Exit');
      expect(lines.length).toBeLessThanOrEqual(18);
      expect(lines.every(line => Array.from(line).length <= 40)).toBe(true);
      view.stdin.write('\u001b');
      await vi.waitFor(() => expect(view.lastFrame()).not.toContain('Filter:'));
    } finally { view.unmount(); }
  });

  it('documents playlist filtering and retry shortcuts', async () => {
    const view = render(<TuiApp {...createTuiProps(createPlayer(), createSearch())} terminalSize={{ columns: 110, rows: 110 }} refreshIntervalMs={60_000} />);
    try {
      await vi.waitFor(() => expect(view.lastFrame()).toContain('Breaking the Habit'));
      view.stdin.write('?');
      await vi.waitFor(() => expect(view.lastFrame()).toContain('Filter tracks in a playlist by title or artist'));
      expect(view.lastFrame()).toContain('Retry playlist filter loading');
      const lines = (view.lastFrame() ?? '').split('\n');
      expect(lines.find(line => line.includes('Filter tracks in a playlist'))).toMatch(/\/\s+Filter tracks/);
      expect(lines.find(line => line.includes('Retry playlist filter loading'))).toMatch(/Ctrl\+R\s+Retry playlist filter loading/);
    } finally { view.unmount(); }
  });

  it.each(['player', 'lyrics'] as const)('toggles liked status on %s without changing playback', async (screen) => {
    const props = createTuiProps(createPlayer(), createSearch());
    const view = render(<TuiApp {...props} refreshIntervalMs={60_000} />);
    try {
      await vi.waitFor(() => expect(view.lastFrame()).toContain('♡ Not liked'));
      expect(props.library.isSaved).toHaveBeenCalledWith(playback.track.uri, expect.any(AbortSignal));
      if (screen === 'lyrics') {
        view.stdin.write('y');
        await vi.waitFor(() => expect(view.lastFrame()).toContain('Lyrics from LRCLIB'));
      }
      view.stdin.write('h');
      await vi.waitFor(() => expect(view.lastFrame()).toContain('♥ Liked'));
      expect(view.lastFrame()).toContain('[h] Unlike');
      const titleLine = view.lastFrame()?.split('\n').find((line) => line.includes(playback.track.name));
      expect(titleLine).toBeDefined();
      expect(titleLine).not.toMatch(/♥|♡|[Ll]iked/);
      expect(props.library.saveItem).toHaveBeenCalledExactlyOnceWith(playback.track.uri);
      view.stdin.write('h');
      await vi.waitFor(() => expect(view.lastFrame()).toContain('♡ Not liked'));
      expect(view.lastFrame()).toContain('[h] Like');
      expect(props.library.removeItem).toHaveBeenCalledExactlyOnceWith(playback.track.uri);
      expect(props.player.pause).not.toHaveBeenCalled();
      expect(props.player.resume).not.toHaveBeenCalled();
      expect(props.player.getCurrentPlayback).toHaveBeenCalledOnce();
      expect(props.library.isSaved).toHaveBeenCalledOnce();
    } finally {
      view.unmount();
    }
  });

  it('unlikes an already saved track and preserves its status if the request fails', async () => {
    const props = createTuiProps(createPlayer(), createSearch());
    props.library.isSaved.mockResolvedValue(true);
    props.library.removeItem.mockRejectedValueOnce(new Error('Spotify save failed'));
    const view = render(<TuiApp {...props} refreshIntervalMs={60_000} />);
    try {
      await vi.waitFor(() => expect(view.lastFrame()).toContain('♥ Liked'));
      view.stdin.write('h');
      await vi.waitFor(() => expect(view.lastFrame()).toContain('Spotify save failed'));
      expect(view.lastFrame()).toContain('♥ Liked');
      expect(props.library.saveItem).not.toHaveBeenCalled();
      view.stdin.write('h');
      await vi.waitFor(() => expect(view.lastFrame()).toContain('♡ Not liked'));
      expect(view.lastFrame()).not.toContain('Spotify save failed');
    } finally {
      view.unmount();
    }
  });

  it('waits for saved status and prevents overlapping toggle requests', async () => {
    const props = createTuiProps(createPlayer(), createSearch());
    let finishRead!: (liked: boolean) => void;
    let finishSave!: () => void;
    props.library.isSaved.mockReturnValue(new Promise((resolve) => { finishRead = resolve; }));
    props.library.saveItem.mockReturnValue(new Promise<void>((resolve) => { finishSave = resolve; }));
    const view = render(<TuiApp {...props} refreshIntervalMs={60_000} />);
    try {
      await vi.waitFor(() => expect(view.lastFrame()).toContain('Checking liked status'));
      view.stdin.write('h');
      await new Promise((resolve) => setTimeout(resolve, 30));
      expect(props.library.saveItem).not.toHaveBeenCalled();
      expect(props.library.removeItem).not.toHaveBeenCalled();
      finishRead(false);
      await vi.waitFor(() => expect(view.lastFrame()).toContain('♡ Not liked'));
      view.stdin.write('h');
      await vi.waitFor(() => expect(props.library.saveItem).toHaveBeenCalledOnce());
      view.stdin.write('h');
      await new Promise((resolve) => setTimeout(resolve, 30));
      expect(props.library.saveItem).toHaveBeenCalledOnce();
      expect(props.library.removeItem).not.toHaveBeenCalled();
      finishSave();
      await vi.waitFor(() => expect(view.lastFrame()).toContain('♥ Liked'));
    } finally {
      view.unmount();
    }
  });

  it('retries a failed status lookup without treating failure as an unliked track', async () => {
    const props = createTuiProps(createPlayer(), createSearch());
    props.library.isSaved.mockRejectedValueOnce(new Error('Run: spoti login')).mockResolvedValue(true);
    const view = render(<TuiApp {...props} refreshIntervalMs={60_000} />);
    try {
      await vi.waitFor(() => expect(view.lastFrame()).toContain('Run: spoti login'));
      expect(view.lastFrame()).toContain('Like status unavailable');
      expect(view.lastFrame()).not.toContain('♡ Not liked');
      view.stdin.write('h');
      await vi.waitFor(() => expect(view.lastFrame()).toContain('♥ Liked'));
      expect(props.library.saveItem).not.toHaveBeenCalled();
      expect(props.library.removeItem).not.toHaveBeenCalled();
    } finally {
      view.unmount();
    }
  });

  it('ignores an old saved-status response after the playing track changes', async () => {
    const props = createTuiProps(createPlayer(), createSearch());
    let finishRead!: (liked: boolean) => void;
    props.library.isSaved.mockReturnValueOnce(new Promise((resolve) => { finishRead = resolve; }))
      .mockResolvedValue(true);
    const nextPlayback = { ...playback, track: { ...playback.track, uri: 'spotify:track:track-2', id: 'track-2', name: 'Faint' } };
    const view = render(<TuiApp {...props} refreshIntervalMs={60_000} />);
    try {
      await vi.waitFor(() => expect(props.library.isSaved).toHaveBeenCalledOnce());
      const signal = props.library.isSaved.mock.calls[0]?.[1] as AbortSignal;
      vi.mocked(props.player.getCurrentPlayback).mockResolvedValue(nextPlayback);
      view.stdin.write('n');
      await vi.waitFor(() => expect(view.lastFrame()).toContain('Faint'));
      await vi.waitFor(() => expect(view.lastFrame()).toContain('♥ Liked'));
      expect(signal.aborted).toBe(true);
      finishRead(false);
      view.stdin.write('h');
      await vi.waitFor(() => expect(props.library.removeItem).toHaveBeenCalledWith(nextPlayback.track.uri));
      expect(props.library.saveItem).not.toHaveBeenCalled();
    } finally {
      view.unmount();
    }
  });

  it('refreshes saved status manually but reuses it for normal same-track polling', async () => {
    const props = createTuiProps(createPlayer(), createSearch());
    const view = render(<TuiApp {...props} refreshIntervalMs={80} />);
    try {
      await vi.waitFor(() => expect(vi.mocked(props.player.getCurrentPlayback).mock.calls.length).toBeGreaterThanOrEqual(2));
      expect(props.library.isSaved).toHaveBeenCalledOnce();
      props.library.isSaved.mockResolvedValue(true);
      view.stdin.write('\u0012');
      await vi.waitFor(() => expect(view.lastFrame()).toContain('♥ Liked'));
      expect(props.library.isSaved).toHaveBeenCalledTimes(2);
    } finally {
      view.unmount();
    }
  });

  it('does not query or change saved status when no playable track is selected', async () => {
    const props = createTuiProps(createPlayer(), createSearch());
    vi.mocked(props.player.getCurrentPlayback).mockResolvedValue(null);
    const view = render(<TuiApp {...props} refreshIntervalMs={60_000} />);
    try {
      await vi.waitFor(() => expect(view.lastFrame()).toContain('Nothing is currently playing'));
      view.stdin.write('h');
      await vi.waitFor(() => expect(view.lastFrame()).toContain('Nothing is currently playing.'));
      expect(props.library.isSaved).not.toHaveBeenCalled();
      expect(props.library.saveItem).not.toHaveBeenCalled();
      expect(props.library.removeItem).not.toHaveBeenCalled();
    } finally {
      view.unmount();
    }
  });

  it('invalidates cached liked pages after a successful toggle', async () => {
    const props = createTuiProps(createPlayer(), createSearch());
    props.library.isSaved.mockResolvedValue(true);
    props.library.getLikedTracksPage.mockResolvedValueOnce({
      items: [{ addedAt: '2026-11-04T00:00:00Z', track: playback.track }], nextToken: null,
    });
    const view = render(<TuiApp {...props} refreshIntervalMs={60_000} />);
    try {
      await vi.waitFor(() => expect(view.lastFrame()).toContain('♥ Liked'));
      view.stdin.write('l');
      await vi.waitFor(() => expect(view.lastFrame()).toContain('No playlists found'));
      await tabToLiked(view);
      await vi.waitFor(() => expect(props.library.getLikedTracksPage).toHaveBeenCalledOnce());
      await vi.waitFor(() => expect(view.lastFrame()).toContain('Breaking the Habit'));
      view.stdin.write('\u001B');
      await vi.waitFor(() => expect(view.lastFrame()).toContain('♥ Liked'));
      view.stdin.write('h');
      await vi.waitFor(() => expect(view.lastFrame()).toContain('♡ Not liked'));
      view.stdin.write('l');
      await vi.waitFor(() => expect(view.lastFrame()).toContain('No playlists found'));
      await tabToLiked(view);
      await vi.waitFor(() => expect(props.library.getLikedTracksPage).toHaveBeenCalledTimes(2));
      await vi.waitFor(() => expect(view.lastFrame()).not.toContain('Breaking the Habit'));
    } finally {
      view.unmount();
    }
  });

  it('invalidates cached liked pages after saving a track from Search', async () => {
    const search = createSearch();
    vi.mocked(search.searchTracks).mockResolvedValue([
      { ...playback.track, id: 'numb', uri: 'spotify:track:numb', name: 'Numb' },
    ]);
    const props = createTuiProps(createPlayer(), search);
    props.library.isSaved.mockResolvedValue(true);
    props.library.getLikedTracksPage.mockResolvedValue({
      items: [{ addedAt: '2026-11-04T00:00:00Z', track: playback.track }], nextToken: null,
    });
    const view = render(<TuiApp {...props} refreshIntervalMs={60_000} />);
    try {
      await vi.waitFor(() => expect(view.lastFrame()).toContain('♥ Liked'));
      view.stdin.write('l');
      await vi.waitFor(() => expect(view.lastFrame()).toContain('No playlists found'));
      await tabToLiked(view);
      await vi.waitFor(() => expect(props.library.getLikedTracksPage).toHaveBeenCalledOnce());
      view.stdin.write('\u001B');
      await vi.waitFor(() => expect(view.lastFrame()).toContain('♥ Liked'));

      view.stdin.write('/');
      await vi.waitFor(() => expect(view.lastFrame()).toContain('Spotify search'));
      view.stdin.write('numb');
      await vi.waitFor(() => expect(view.lastFrame()).toContain('Search: numb'));
      view.stdin.write('\r');
      await vi.waitFor(() => expect(view.lastFrame()).toContain('› Numb — Linkin Park'));
      view.stdin.write('h');
      await vi.waitFor(() => expect(view.lastFrame()).toContain('✓ Liked track Numb — Linkin Park'));
      expect(props.library.toggleSaved).toHaveBeenCalledExactlyOnceWith(
        'spotify:track:numb', expect.any(AbortSignal),
      );

      view.stdin.write('\u001B');
      await vi.waitFor(() => expect(view.lastFrame()).toContain('♥ Liked'));
      view.stdin.write('l');
      await vi.waitFor(() => expect(view.lastFrame()).toContain('No playlists found'));
      await tabToLiked(view);
      await vi.waitFor(() => expect(props.library.getLikedTracksPage).toHaveBeenCalledTimes(2));
    } finally {
      view.unmount();
    }
  });

  it('documents the h shortcut for Library and Search in Help', async () => {
    const view = render(<TuiApp {...createTuiProps(createPlayer(), createSearch())} terminalSize={{ columns: 110, rows: 110 }} refreshIntervalMs={60_000} />);
    try {
      await vi.waitFor(() => expect(view.lastFrame()).toContain('Breaking the Habit'));
      view.stdin.write('?');
      await vi.waitFor(() => expect(view.lastFrame()).toContain('Like, save, or follow the selected result, or undo it'));
      expect(view.lastFrame()).toContain('Like, save, or follow the selected item, or undo it (not your own playlists)');
    } finally {
      view.unmount();
    }
  });

  it.each(['kitty', 'iterm2', 'sixel'] as const)(
    'keeps the %s artwork text layer blank',
    async (protocol) => {
      vi.mocked(Image).mockClear();
      const view = render(
        <TerminalInfoContext.Provider
          value={{
            ...defaultTerminalInfo,
            supportsKittyGraphics: protocol === 'kitty',
            supportsITerm2Graphics: protocol === 'iterm2',
            supportsSixelGraphics: protocol === 'sixel',
          }}
        >
          <TuiApp {...createTuiProps(createPlayer(), createSearch())} refreshIntervalMs={60_000} />
        </TerminalInfoContext.Provider>,
      );

      try {
        await vi.waitFor(() => expect(view.lastFrame()).toContain('Breaking the Habit'));
        expect(Image).toHaveBeenCalledWith(
          expect.objectContaining({
            src: playback.track.imageUrl,
            protocol,
            width: 18,
            height: 9,
            alt: ' ',
          }),
          undefined,
        );
        expect(view.lastFrame()).not.toContain('Album artwork');
        const lines = (view.lastFrame() ?? '').split('\n');
        const artist = lines.findIndex((line) => line.includes('Linkin Park'));
        expect(lines[artist + 1]).toContain('Meteora');
      } finally {
        view.unmount();
      }
    },
  );

  it.each([
    [9, 20, 8],
    [8, 16, 9],
    [10, 24, 8],
    [0, 20, 9],
    [9, 0, 9],
    [Number.NaN, 20, 9],
    [9, Number.POSITIVE_INFINITY, 9],
  ])('sizes artwork for %s×%s pixel cells to %s rows', async (cellWidth, cellHeight, height) => {
    vi.mocked(Image).mockClear();
    const view = render(
      <TerminalInfoContext.Provider
        value={{ ...defaultTerminalInfo, supportsKittyGraphics: true, cellWidth, cellHeight }}
      >
        <TuiApp {...createTuiProps(createPlayer(), createSearch())} refreshIntervalMs={60_000} />
      </TerminalInfoContext.Provider>,
    );
    try {
      await vi.waitFor(() => expect(view.lastFrame()).toContain('Breaking the Habit'));
      expect(Image).toHaveBeenCalledWith(
        expect.objectContaining({ width: 18, height, objectFit: 'contain' }),
        undefined,
      );
    } finally {
      view.unmount();
    }
  });

  it('shows the progress time below the artwork and redraws the artwork when playback pauses', async () => {
    const player = createPlayer();
    const view = render(
      <TerminalInfoContext.Provider value={{ ...defaultTerminalInfo, supportsKittyGraphics: true }}>
        <TuiApp {...createTuiProps(player, createSearch())} refreshIntervalMs={60_000} />
      </TerminalInfoContext.Provider>,
    );
    try {
      await vi.waitFor(() => expect(view.lastFrame()).toContain('1:14'));
      const lines = (view.lastFrame() ?? '').split('\n');
      const title = lines.findIndex((line) => line.includes('Breaking the Habit'));
      const progress = lines.findIndex((line) => line.includes('1:14'));
      // The mocked image is one line of alt text, so the artwork occupies the title's row only.
      expect(progress).toBeGreaterThan(title + 1);
      expect(lines[progress]).toMatch(/^│ 1:14/);
      vi.mocked(Image).mockClear();
      vi.mocked(player.getCurrentPlayback).mockResolvedValue({ ...playback, isPlaying: false });
      view.stdin.write(' ');
      await vi.waitFor(() => expect(view.lastFrame()).toContain('⏸'));
      expect(Image).toHaveBeenCalled();
    } finally {
      view.unmount();
    }
  });

  it('keeps the artwork from re-rendering while the progress time advances', async () => {
    const view = render(
      <TerminalInfoContext.Provider value={{ ...defaultTerminalInfo, supportsSixelGraphics: true }}>
        <TuiApp {...createTuiProps(createPlayer(), createSearch())} refreshIntervalMs={60_000} />
      </TerminalInfoContext.Provider>,
    );
    try {
      await vi.waitFor(() => expect(view.lastFrame()).toContain('1:14'));
      vi.mocked(Image).mockClear();
      // Any later time: a slow machine can skip a second between frames.
      await vi.waitFor(() => expect(view.lastFrame()).toMatch(/1:1[5-9]/));
      // ink-picture blanks a graphics image before each re-render, so a re-render each second flickers.
      expect(Image).not.toHaveBeenCalled();
    } finally {
      view.unmount();
    }
  });

  it.each(['kitty', 'iterm2', 'sixel'] as const)(
    'reloads %s artwork after resizing without refreshing playback',
    async (protocol) => {
      artworkLifecycle.mount.mockClear();
      artworkLifecycle.unmount.mockClear();
      const player = createPlayer();
      const props = createTuiProps(player, createSearch());
      const terminalInfo = {
        ...defaultTerminalInfo,
        supportsKittyGraphics: protocol === 'kitty',
        supportsITerm2Graphics: protocol === 'iterm2',
        supportsSixelGraphics: protocol === 'sixel',
      };
      const app = (columns: number, rows: number) => (
        <TerminalInfoContext.Provider value={terminalInfo}>
          <TuiApp {...props} terminalSize={{ columns, rows }} refreshIntervalMs={60_000} />
        </TerminalInfoContext.Provider>
      );
      const view = render(app(100, 30));

      try {
        await vi.waitFor(() => expect(artworkLifecycle.mount).toHaveBeenCalledTimes(1));
        // Ordinary renders must not reload the artwork.
        view.rerender(app(100, 30));
        await new Promise((resolve) => setTimeout(resolve, 30));
        expect(artworkLifecycle.mount).toHaveBeenCalledTimes(1);

        view.rerender(app(90, 30));
        await vi.waitFor(() => expect(artworkLifecycle.mount).toHaveBeenCalledTimes(2));
        expect(artworkLifecycle.unmount).toHaveBeenCalledTimes(1);

        view.rerender(app(90, 25));
        await vi.waitFor(() => expect(artworkLifecycle.mount).toHaveBeenCalledTimes(3));
        expect(artworkLifecycle.unmount).toHaveBeenCalledTimes(2);

        view.rerender(app(40, 12));
        await vi.waitFor(() => expect(artworkLifecycle.unmount).toHaveBeenCalledTimes(3));
        expect(artworkLifecycle.mount).toHaveBeenCalledTimes(3);

        view.rerender(app(100, 30));
        await vi.waitFor(() => expect(artworkLifecycle.mount).toHaveBeenCalledTimes(4));
        expect(view.lastFrame()).toContain('Breaking the Habit');
        expect(view.lastFrame()).not.toContain('Album artwork');
        expect(player.getCurrentPlayback).toHaveBeenCalledOnce();
      } finally {
        view.unmount();
      }
    },
  );

  it('plays, saves, and explains a podcast episode on Player and Lyrics', async () => {
    const episodePlayback: CurrentPlayback = {
      kind: 'episode',
      isPlaying: true,
      progressMs: 60_000,
      deviceName: 'Notebook',
      episode: {
        id: 'ep-1',
        uri: 'spotify:episode:ep-1',
        name: '727. Age of Extinction',
        show: 'The Rest Is History',
        showUri: 'spotify:show:show-1',
        isAudiobookChapter: false,
        durationMs: 4_580_117,
      },
    };
    const props = createTuiProps(createPlayer(), createSearch());
    vi.mocked(props.player.getCurrentPlayback).mockResolvedValue(episodePlayback);
    props.library.isSaved.mockResolvedValue(false);
    const view = render(<TuiApp {...props} refreshIntervalMs={60_000} />);
    try {
      await vi.waitFor(() => expect(view.lastFrame()).toContain('♡ Not saved'));
      const frame = view.lastFrame() ?? '';
      expect(frame).toContain('727. Age of Extinction');
      expect(frame).toContain('The Rest Is History');
      expect(frame).toContain('1:00 ──────────────────────── 1:16:20');
      expect(frame).toContain('[h] Save');
      expect(props.library.isSaved).toHaveBeenCalledWith('spotify:episode:ep-1', expect.any(AbortSignal));

      view.stdin.write('h');
      await vi.waitFor(() => expect(view.lastFrame()).toContain('♥ Saved'));
      expect(props.library.saveItem).toHaveBeenCalledWith('spotify:episode:ep-1');

      view.stdin.write('a');
      await vi.waitFor(() => expect(view.lastFrame()).toContain('spoti adds only songs to playlists'));

      view.stdin.write('y');
      await vi.waitFor(() => expect(view.lastFrame()).toContain('Podcasts and audiobooks have no lyrics.'));
      expect(view.lastFrame()).toContain('727. Age of Extinction — The Rest Is History');
      expect(props.lyrics.getLyrics).not.toHaveBeenCalled();
    } finally {
      view.unmount();
    }
  });

  it('saves the audiobook, not the chapter, while a chapter plays', async () => {
    const props = createTuiProps(createPlayer(), createSearch());
    vi.mocked(props.player.getCurrentPlayback).mockResolvedValue({
      kind: 'episode',
      isPlaying: true,
      progressMs: 6_000,
      episode: {
        id: 'ch-1',
        uri: 'spotify:episode:ch-1',
        name: 'Introduction',
        show: 'The Alaskans',
        showUri: 'spotify:show:book-1',
        isAudiobookChapter: true,
        durationMs: 150_625,
      },
    });
    props.library.isSaved.mockResolvedValue(false);
    const view = render(<TuiApp {...props} refreshIntervalMs={60_000} />);
    try {
      await vi.waitFor(() => expect(view.lastFrame()).toContain('♡ Audiobook not saved'));
      expect(view.lastFrame()).toContain('[h] Save');
      view.stdin.write('h');
      await vi.waitFor(() => expect(view.lastFrame()).toContain('♥ Audiobook saved'));
      expect(props.library.isSaved).toHaveBeenCalledWith('spotify:show:book-1', expect.any(AbortSignal));
      expect(props.library.saveItem).toHaveBeenCalledExactlyOnceWith('spotify:show:book-1');
    } finally {
      view.unmount();
    }
  });

  it('opens a podcast from Search, plays an episode, and returns to the same results', async () => {
    const show = { id: 'show-1', uri: 'spotify:show:show-1', name: 'Flow Podcast', totalEpisodes: 1516, hasVideo: true };
    const episode = {
      id: 'ep-679', uri: 'spotify:episode:ep-679', name: 'JOSÉ KOBORI - Flow #679', show: 'Flow Podcast',
      showUri: show.uri, isAudiobookChapter: false, durationMs: 7_200_000, releaseDate: '2026-11-30', hasVideo: true,
    };
    const search = createSearch();
    vi.mocked(search.searchShows).mockResolvedValue([show]);
    const props = createTuiProps(createPlayer(), search);
    vi.mocked(props.catalog.getShowEpisodesPage).mockResolvedValue({ items: [episode], nextToken: null });
    const view = render(<TuiApp {...props} refreshIntervalMs={60_000} />);
    try {
      await vi.waitFor(() => expect(view.lastFrame()).toContain('Breaking the Habit'));
      view.stdin.write('/');
      await vi.waitFor(() => expect(view.lastFrame()).toContain('Spotify search'));
      view.stdin.write('flow');
      await vi.waitFor(() => expect(view.lastFrame()).toContain('Search: flow'));
      view.stdin.write('\r');
      await vi.waitFor(() => expect(view.lastFrame()).toContain('No tracks found.'));
      for (const empty of ['No albums found.', 'No artists found.', 'No playlists found.']) {
        view.stdin.write('\t');
        await vi.waitFor(() => expect(view.lastFrame()).toContain(empty));
      }
      view.stdin.write('\t');
      await vi.waitFor(() => expect(view.lastFrame()).toContain('› Flow Podcast · video · 1516 episodes'));
      const searchesBeforeOpening = vi.mocked(search.searchShows).mock.calls.length;

      view.stdin.write('\r');
      await vi.waitFor(() => expect(view.lastFrame()).toContain('Podcast episodes'));
      await vi.waitFor(() => expect(view.lastFrame()).toContain('› JOSÉ KOBORI - Flow #679 · 2026-11-30'));
      view.stdin.write('\r');
      await vi.waitFor(() => expect(view.lastFrame()).toContain('▶ Playing JOSÉ KOBORI - Flow #679 — Flow Podcast'));
      expect(props.player.playEpisode).toHaveBeenCalledWith(episode, expect.any(AbortSignal));
      expect(props.player.confirmEpisodeStarted).toHaveBeenCalledWith(episode, expect.any(AbortSignal));

      view.stdin.write('\u001B');
      await vi.waitFor(() => expect(view.lastFrame()).toContain('› Flow Podcast · video · 1516 episodes'));
      expect(view.lastFrame()).toContain('Search: flow');
      expect(search.searchShows).toHaveBeenCalledTimes(searchesBeforeOpening);

      view.stdin.write('\u001B');
      await vi.waitFor(() => expect(view.lastFrame()).toContain('[space] Play/Pause'));
    } finally {
      view.unmount();
    }
  });

  describe('when no device is active', () => {
    const laptop = {
      id: 'laptop-id', isActive: false, isPrivateSession: false, isRestricted: false,
      name: 'Laptop', type: 'Computer', volumePercent: 42, supportsVolume: true,
    };

    it('opens Devices from Search, then plays the result on the chosen device', async () => {
      const search = createSearch();
      vi.mocked(search.searchTracks).mockResolvedValue([playback.track]);
      const props = createTuiProps(createPlayer(), search);
      vi.mocked(props.player.playTrack).mockRejectedValueOnce(new DeviceChoiceRequiredError());
      vi.mocked(props.device.getDevices).mockResolvedValue([laptop]);
      const view = render(<TuiApp {...props} refreshIntervalMs={60_000} />);
      try {
        await vi.waitFor(() => expect(view.lastFrame()).toContain('Breaking the Habit'));
        view.stdin.write('/');
        await vi.waitFor(() => expect(view.lastFrame()).toContain('Spotify search'));
        view.stdin.write('habit');
        await vi.waitFor(() => expect(view.lastFrame()).toContain('Search: habit'));
        view.stdin.write('\r');
        await vi.waitFor(() => expect(view.lastFrame()).toContain('› Breaking the Habit — Linkin Park'));
        view.stdin.write('\r');

        await vi.waitFor(() =>
          expect(view.lastFrame()).toContain('No device is active. Choose one to play Breaking the Habit — Linkin Park'),
        );
        await vi.waitFor(() => expect(view.lastFrame()).toContain('Laptop'));
        view.stdin.write('\r');

        await vi.waitFor(() => expect(view.lastFrame()).toContain('▶ Playing Breaking the Habit — Linkin Park'));
        expect(props.device.transferPlayback).toHaveBeenCalledWith('laptop-id', undefined, expect.any(AbortSignal));
        expect(props.player.playTrack).toHaveBeenCalledTimes(2);
        expect(view.lastFrame()).toContain('[space] Play/Pause');
      } finally {
        view.unmount();
      }
    });

    it('returns to Search without playing when the listener presses Esc on Devices', async () => {
      const search = createSearch();
      vi.mocked(search.searchTracks).mockResolvedValue([playback.track]);
      const props = createTuiProps(createPlayer(), search);
      vi.mocked(props.player.playTrack).mockRejectedValueOnce(new NoActiveDeviceError());
      const view = render(<TuiApp {...props} refreshIntervalMs={60_000} />);
      try {
        await vi.waitFor(() => expect(view.lastFrame()).toContain('Breaking the Habit'));
        view.stdin.write('/');
        await vi.waitFor(() => expect(view.lastFrame()).toContain('Spotify search'));
        view.stdin.write('habit');
        await vi.waitFor(() => expect(view.lastFrame()).toContain('Search: habit'));
        view.stdin.write('\r');
        await vi.waitFor(() => expect(view.lastFrame()).toContain('› Breaking the Habit — Linkin Park'));
        view.stdin.write('\r');
        await vi.waitFor(() => expect(view.lastFrame()).toContain('No device is active.'));
        // Devices listens for keys once it has loaded, so wait for that before pressing Esc.
        await vi.waitFor(() => expect(view.lastFrame()).toContain('No Spotify Connect devices found.'));

        view.stdin.write('\u001B');
        await vi.waitFor(() => expect(view.lastFrame()).toContain('Spotify search'));
        expect(props.player.playTrack).toHaveBeenCalledOnce();
      } finally {
        view.unmount();
      }
    });

    it('opens Devices from a Player action, then repeats it on the chosen device', async () => {
      const props = createTuiProps(createPlayer(), createSearch());
      vi.mocked(props.player.pause).mockRejectedValueOnce(new DeviceChoiceRequiredError());
      vi.mocked(props.device.getDevices).mockResolvedValue([laptop]);
      const view = render(<TuiApp {...props} refreshIntervalMs={60_000} />);
      try {
        await vi.waitFor(() => expect(view.lastFrame()).toContain('Breaking the Habit'));
        view.stdin.write(' ');
        await vi.waitFor(() => expect(view.lastFrame()).toContain('No device is active. Choose one to continue playback'));
        await vi.waitFor(() => expect(view.lastFrame()).toContain('Laptop'));
        view.stdin.write('\r');
        await vi.waitFor(() => expect(props.player.pause).toHaveBeenCalledTimes(2));
        await vi.waitFor(() => expect(view.lastFrame()).toContain('[space] Play/Pause'));
      } finally {
        view.unmount();
      }
    });
  });

  it('renders the current playback and keyboard help', async () => {
    const player = createPlayer();
    const view = render(
      <TuiApp {...createTuiProps(player, createSearch())} refreshIntervalMs={60_000} />,
    );

    await vi.waitFor(() => {
      expect(view.lastFrame()).toContain('Breaking the Habit');
      expect(view.lastFrame()).toContain('♡ Not liked');
    });

    const frame = view.lastFrame() ?? '';
    expect(frame).toContain('Linkin Park · Meteora');
    expect(frame).not.toContain('Artwork unavailable');
    expect(frame).not.toContain('Open in Spotify');
    expect(frame).toContain('Volume: 42%');
    expect(frame).toContain('Shuffle: On');
    expect(frame).toContain('Repeat: Track');
    expect(frame).toContain('Device: Notebook');
    expect(frame).toContain('[space] Play/Pause');
    expect(frame).toContain('[a] Add');
    expect(frame).toContain('[y] Lyrics');
    expect(frame).toContain('[/] Search');
    expect(frame).toContain('[?] Help');
    view.unmount();
  });

  it.each([
    [' ', 'pause', 1],
    ['n', 'next', 2],
    ['p', 'previous', 2],
  ] as const)('handles the %s playback shortcut', async (input, method, playbackReads) => {
    const player = createPlayer();
    const view = render(
      <TuiApp {...createTuiProps(player, createSearch())} refreshIntervalMs={60_000} />,
    );
    await vi.waitFor(() => expect(view.lastFrame()).toContain('Breaking the Habit'));

    view.stdin.write(input);

    await vi.waitFor(() => expect(player[method]).toHaveBeenCalledOnce());
    await vi.waitFor(() => expect(player.getCurrentPlayback).toHaveBeenCalledTimes(playbackReads));
    view.unmount();
  });

  it.each([
    ['-', 'setVolume', 37],
    ['+', 'setVolume', 47],
    ['\u001B[D', 'seek', 64_000],
    ['\u001B[C', 'seek', 84_000],
    ['0', 'seek', 0],
    ['s', 'setShuffle', false],
    ['r', 'setRepeat', 'context'],
  ] as const)('handles the %s player control', async (input, method, value) => {
    const player = createPlayer();
    const view = render(
      <TuiApp {...createTuiProps(player, createSearch())} refreshIntervalMs={60_000} />,
    );
    await vi.waitFor(() => expect(view.lastFrame()).toContain('Breaking the Habit'));

    view.stdin.write(input);

    await vi.waitFor(() => expect(player[method]).toHaveBeenCalledWith(value));
    expect(player.getCurrentPlayback).toHaveBeenCalledOnce();
    view.unmount();
  });

  it.each(['player', 'lyrics'] as const)('restarts the track with 0 on %s', async (screen) => {
    const player = createPlayer();
    const view = render(<TuiApp {...createTuiProps(player, createSearch())} refreshIntervalMs={60_000} />);
    try {
      await vi.waitFor(() => expect(view.lastFrame()).toContain('1:14'));
      if (screen === 'lyrics') view.stdin.write('y');
      view.stdin.write('0');
      await vi.waitFor(() => expect(view.lastFrame()).toMatch(/0:0[01]/));
      expect(player.seek).toHaveBeenCalledWith(0);
      expect(view.lastFrame()).not.toContain('1:14');
    } finally {
      view.unmount();
    }
  });

  it('adds the current track to a selected playlist and shows confirmation on Player', async () => {
    const player = createPlayer();
    const props = createTuiProps(player, createSearch());
    const playlist = {
      id: 'playlist-1',
      uri: 'spotify:playlist:playlist-1',
      name: 'Workout',
      description: '',
      ownerName: 'Zenky',
      isPublic: false,
      totalTracks: 3,
    };
    vi.mocked(props.playlists.listPlaylistsPage).mockResolvedValue({
      items: [playlist],
      nextToken: null,
    });
    const view = render(<TuiApp {...props} refreshIntervalMs={60_000} />);
    await vi.waitFor(() => expect(view.lastFrame()).toContain('Breaking the Habit'));

    view.stdin.write('a');
    await vi.waitFor(() => expect(view.lastFrame()).toContain('Add track to playlist'));
    expect(view.lastFrame()).toContain('Workout — Zenky · 3 tracks');
    view.stdin.write('\r');

    await vi.waitFor(() =>
      expect(props.playlists.addItems).toHaveBeenCalledWith(
        playlist.id,
        [playback.track.uri],
        expect.any(AbortSignal),
      ),
    );
    await vi.waitFor(() =>
      expect(view.lastFrame()).toContain('Added Breaking the Habit to Workout.'),
    );
    await vi.waitFor(() => expect(view.lastFrame()).toContain('♡ Not liked'));
    expect(view.lastFrame()).toContain('[a] Add');
    view.unmount();
  });

  it('adds a track selected in Search to a playlist', async () => {
    const player = createPlayer();
    const search = createSearch();
    const props = createTuiProps(player, search);
    const playlist = {
      id: 'playlist-1',
      uri: 'spotify:playlist:playlist-1',
      name: 'Workout',
      description: '',
      ownerName: 'Zenky',
      isPublic: false,
      totalTracks: 3,
    };
    vi.mocked(search.searchTracks).mockResolvedValue([playback.track]);
    vi.mocked(props.playlists.listPlaylistsPage).mockResolvedValue({ items: [playlist], nextToken: null });
    const view = render(<TuiApp {...props} refreshIntervalMs={60_000} />);
    await vi.waitFor(() => expect(view.lastFrame()).toContain('Breaking the Habit'));

    view.stdin.write('/');
    await vi.waitFor(() => expect(view.lastFrame()).toContain('Spotify search'));
    view.stdin.write('Numb');
    await vi.waitFor(() => expect(view.lastFrame()).toContain('Search: Numb'));
    view.stdin.write('\r');
    await vi.waitFor(() => expect(view.lastFrame()).toContain('› Breaking the Habit'));
    view.stdin.write('a');

    await vi.waitFor(() => expect(view.lastFrame()).toContain('Add track to playlist'));
    await vi.waitFor(() => expect(view.lastFrame()).toContain('Workout — Zenky · 3 tracks'));
    view.stdin.write('\r');

    await vi.waitFor(() =>
      expect(props.playlists.addItems).toHaveBeenCalledWith(
        playlist.id,
        [playback.track.uri],
        expect.any(AbortSignal),
      ),
    );
    await vi.waitFor(() =>
      expect(view.lastFrame()).toContain('Added Breaking the Habit to Workout.'),
    );
    view.unmount();
  });

  it('does not open the playlist picker when nothing is currently playing', async () => {
    const player = createPlayer();
    vi.mocked(player.getCurrentPlayback).mockResolvedValue(null);
    const props = createTuiProps(player, createSearch());
    const view = render(<TuiApp {...props} refreshIntervalMs={60_000} />);
    await vi.waitFor(() => expect(view.lastFrame()).toContain('Nothing is currently playing.'));

    view.stdin.write('a');

    await vi.waitFor(() =>
      expect(view.lastFrame()).toContain('Nothing is currently playing to add.'),
    );
    expect(props.playlists.listPlaylistsPage).not.toHaveBeenCalled();
    expect(props.playlists.addItems).not.toHaveBeenCalled();
    view.unmount();
  });

  it('uses Ctrl+R for refresh without changing repeat', async () => {
    const player = createPlayer();
    const view = render(
      <TuiApp {...createTuiProps(player, createSearch())} refreshIntervalMs={60_000} />,
    );
    await vi.waitFor(() => expect(view.lastFrame()).toContain('Breaking the Habit'));

    view.stdin.write('\u0012');

    await vi.waitFor(() => expect(player.getCurrentPlayback).toHaveBeenCalledTimes(2));
    expect(player.setRepeat).not.toHaveBeenCalled();
    view.unmount();
  });

  it.each([
    ['/', 'Spotify search'],
    ['q', 'Playback queue'],
    ['d', 'Spotify Connect devices'],
    ['l', 'Library'],
    ['?', 'Keyboard shortcuts'],
  ] as const)('opens a TUI screen with %s', async (input, expectedContent) => {
    const player = createPlayer();
    const view = render(
      <TuiApp {...createTuiProps(player, createSearch())} refreshIntervalMs={60_000} />,
    );
    await vi.waitFor(() => expect(view.lastFrame()).toContain('Breaking the Habit'));

    view.stdin.write(input);

    await vi.waitFor(() => expect(view.lastFrame()).toContain(expectedContent));
    expect(view.lastFrame()).toContain('[Esc] Back');
    view.unmount();
  });

  it('controls playback from Lyrics without reloading lyrics or stealing scroll keys', async () => {
    const player = createPlayer();
    const props = createTuiProps(player, createSearch());
    vi.mocked(props.lyrics.getLyrics).mockResolvedValue({
      id: 1, trackName: playback.track.name, artistName: 'Linkin Park',
      albumName: 'Meteora', durationSeconds: 196, instrumental: false,
      plainLyrics: null,
      syncedLyrics: '[01:00]First line\n[01:10]Second line\n[01:20]Third line',
    });
    const view = render(<TuiApp {...props} refreshIntervalMs={60_000} />);
    await vi.waitFor(() => expect(view.lastFrame()).toContain('Breaking the Habit'));
    view.stdin.write('y');
    await vi.waitFor(() => expect(view.lastFrame()).toContain('▶ Second line'));

    view.stdin.write(' ');
    await vi.waitFor(() => expect(view.lastFrame()).toContain('Paused'));
    expect(player.pause).toHaveBeenCalledOnce();
    view.stdin.write('\u001B[C');
    await vi.waitFor(() => expect(view.lastFrame()).toContain('▶ Third line'));
    expect(player.seek).toHaveBeenCalledWith(expect.any(Number));
    view.stdin.write('\u001B[D');
    await vi.waitFor(() => expect(player.seek).toHaveBeenCalledTimes(2));
    view.stdin.write('-');
    await vi.waitFor(() => expect(view.lastFrame()).toContain('Volume: 37%'));
    view.stdin.write('+');
    await vi.waitFor(() => expect(view.lastFrame()).toContain('Volume: 42%'));
    view.stdin.write('s');
    await vi.waitFor(() => expect(view.lastFrame()).toContain('Shuffle: Off'));
    view.stdin.write('r');
    await vi.waitFor(() => expect(view.lastFrame()).toContain('Repeat: Context'));
    view.stdin.write('\u001B[A');
    await vi.waitFor(() => expect(view.lastFrame()).toContain('Resume follow'));
    view.stdin.write('f');
    await vi.waitFor(() => expect(view.lastFrame()).toContain('[f] Following'));
    view.stdin.write(' ');
    await vi.waitFor(() => expect(player.resume).toHaveBeenCalledOnce());
    expect(props.lyrics.getLyrics).toHaveBeenCalledOnce();
    view.unmount();
  });

  it.each(['n', 'p'] as const)('loads the new lyrics after %s changes tracks', async (input) => {
    const player = createPlayer();
    vi.mocked(player.getCurrentPlayback).mockResolvedValueOnce(playback).mockResolvedValue({
      ...playback, track: { ...playback.track, id: 'track-2', uri: 'spotify:track:track-2', name: 'Faint' },
    });
    const props = createTuiProps(player, createSearch());
    const view = render(<TuiApp {...props} refreshIntervalMs={60_000} />);
    await vi.waitFor(() => expect(view.lastFrame()).toContain('Breaking the Habit'));
    view.stdin.write('y');
    await vi.waitFor(() => expect(props.lyrics.getLyrics).toHaveBeenCalledOnce());
    view.stdin.write(input);
    await vi.waitFor(() => expect(view.lastFrame()).toContain('Faint'));
    expect(player[input === 'n' ? 'next' : 'previous']).toHaveBeenCalledOnce();
    await vi.waitFor(() => expect(props.lyrics.getLyrics).toHaveBeenCalledTimes(2));
    view.unmount();
  });

  it('shows a loading state instead of the old lyrics when a song ends, and fetches the next one right away', async () => {
    const player = createPlayer();
    const endingPlayback: CurrentPlayback = { ...playback, progressMs: playback.track.durationMs - 200 };
    const nextPlayback: CurrentPlayback = {
      ...playback,
      progressMs: 0,
      track: { ...playback.track, id: 'track-2', uri: 'spotify:track:track-2', name: 'Faint' },
    };
    let releaseNext: (() => void) | undefined;
    vi.mocked(player.getCurrentPlayback)
      .mockResolvedValueOnce(endingPlayback)
      .mockImplementation(async () => {
        await new Promise<void>((resolve) => { releaseNext = resolve; });
        return nextPlayback;
      });
    const props = createTuiProps(player, createSearch());
    vi.mocked(props.lyrics.getLyrics).mockImplementation(async (track) => ({
      id: 1, trackName: track.name, artistName: 'Linkin Park', albumName: 'Meteora',
      durationSeconds: 196, instrumental: false, syncedLyrics: null,
      plainLyrics: track.id === playback.track.id ? 'First track lyrics' : 'Next track lyrics',
    }));
    // Freeze Date so the song cannot end before the first lyrics show, however slow the machine is.
    vi.useFakeTimers({ toFake: ['Date'] });
    const view = render(<TuiApp {...props} refreshIntervalMs={60_000} />);
    try {
      await vi.waitFor(() => expect(view.lastFrame()).toContain('Breaking the Habit'));
      view.stdin.write('y');
      await vi.waitFor(() => expect(view.lastFrame()).toContain('First track lyrics'));

      // End the song: the Player's one-second clock tick sees the new time.
      vi.setSystemTime(Date.now() + 1_000);
      await vi.waitFor(() => expect(view.lastFrame()).toContain('Loading the next song…'), { timeout: 3_000 });
      expect(view.lastFrame()).not.toContain('First track lyrics');
      // The refresh starts in an effect after the loading frame, and well before the 60 s poll.
      await vi.waitFor(() => expect(player.getCurrentPlayback).toHaveBeenCalledTimes(2));

      releaseNext?.();
      await vi.waitFor(() => expect(view.lastFrame()).toContain('Next track lyrics'));
      expect(view.lastFrame()).toContain('Faint');
    } finally {
      vi.useRealTimers();
      view.unmount();
    }
  });

  it('shows a loading state instead of the old lyrics while n skips the track', async () => {
    const player = createPlayer();
    let finishSkip: (() => void) | undefined;
    vi.mocked(player.next).mockImplementation(
      async () => new Promise<void>((resolve) => { finishSkip = resolve; }),
    );
    const props = createTuiProps(player, createSearch());
    vi.mocked(props.lyrics.getLyrics).mockResolvedValue({
      id: 1, trackName: playback.track.name, artistName: 'Linkin Park', albumName: 'Meteora',
      durationSeconds: 196, instrumental: false, syncedLyrics: null, plainLyrics: 'First track lyrics',
    });
    const view = render(<TuiApp {...props} refreshIntervalMs={60_000} />);
    await vi.waitFor(() => expect(view.lastFrame()).toContain('Breaking the Habit'));
    view.stdin.write('y');
    await vi.waitFor(() => expect(view.lastFrame()).toContain('First track lyrics'));

    view.stdin.write('n');

    await vi.waitFor(() => expect(view.lastFrame()).toContain('Loading the next song…'));
    expect(view.lastFrame()).not.toContain('First track lyrics');
    finishSkip?.();
    view.unmount();
  });

  it('keeps the loading state when Spotify still reports the old song right after n', async () => {
    const player = createPlayer();
    const nextPlayback: CurrentPlayback = {
      ...playback,
      progressMs: 0,
      track: { ...playback.track, id: 'track-2', uri: 'spotify:track:track-2', name: 'Faint' },
    };
    // Spotify answers the first read after a skip with the song it just left.
    vi.mocked(player.getCurrentPlayback)
      .mockResolvedValueOnce(playback)
      .mockResolvedValueOnce(playback)
      .mockResolvedValue(nextPlayback);
    const props = createTuiProps(player, createSearch());
    vi.mocked(props.lyrics.getLyrics).mockImplementation(async (track) => ({
      id: 1, trackName: track.name, artistName: 'Linkin Park', albumName: 'Meteora',
      durationSeconds: 196, instrumental: false, syncedLyrics: null,
      plainLyrics: track.id === playback.track.id ? 'First track lyrics' : 'Next track lyrics',
    }));
    const view = render(<TuiApp {...props} refreshIntervalMs={60_000} />);
    await vi.waitFor(() => expect(view.lastFrame()).toContain('Breaking the Habit'));
    view.stdin.write('y');
    await vi.waitFor(() => expect(view.lastFrame()).toContain('First track lyrics'));

    view.stdin.write('n');

    await vi.waitFor(() => expect(view.lastFrame()).toContain('Next track lyrics'), { timeout: 5_000 });
    const afterSkip = view.frames.slice(view.frames.findIndex((frame) => frame.includes('Loading the next song…')));
    expect(afterSkip.length).toBeGreaterThan(0);
    expect(afterSkip.filter((frame) => frame.includes('First track lyrics'))).toEqual([]);
    view.unmount();
  });

  it('waits for the new song on Lyrics after playing a track from Search', async () => {
    const search = createSearch();
    const numb = { ...playback.track, id: 'numb', uri: 'spotify:track:numb', name: 'Numb' };
    vi.mocked(search.searchTracks).mockResolvedValue([numb]);
    const player = createPlayer();
    let readsAfterPlay = -1;
    vi.mocked(player.playTrack).mockImplementation(async () => { readsAfterPlay = 0; });
    // Spotify answers the first read after a play request with the song it is leaving.
    vi.mocked(player.getCurrentPlayback).mockImplementation(async () => {
      if (readsAfterPlay < 0) return playback;
      readsAfterPlay += 1;
      return readsAfterPlay === 1 ? playback : { ...playback, progressMs: 0, track: numb };
    });
    const props = createTuiProps(player, search);
    vi.mocked(props.lyrics.getLyrics).mockImplementation(async (track) => ({
      id: 1, trackName: track.name, artistName: 'Linkin Park', albumName: 'Meteora',
      durationSeconds: 196, instrumental: false, syncedLyrics: null,
      plainLyrics: track.id === playback.track.id ? 'First track lyrics' : 'Numb lyrics',
    }));
    const view = render(<TuiApp {...props} refreshIntervalMs={60_000} />);
    try {
      await vi.waitFor(() => expect(view.lastFrame()).toContain('Breaking the Habit'));
      view.stdin.write('/');
      await vi.waitFor(() => expect(view.lastFrame()).toContain('Spotify search'));
      view.stdin.write('numb');
      await vi.waitFor(() => expect(view.lastFrame()).toContain('Search: numb'));
      view.stdin.write('\r');
      await vi.waitFor(() => expect(view.lastFrame()).toContain('› Numb — Linkin Park'));
      view.stdin.write('\r');
      await vi.waitFor(() => expect(view.lastFrame()).toContain('▶ Playing'));
      view.stdin.write('\u001B');
      await vi.waitFor(() => expect(view.lastFrame()).toContain('Shuffle: On'));
      const lyricsFrom = view.frames.length;
      view.stdin.write('y');

      await vi.waitFor(() => expect(view.lastFrame()).toContain('Numb lyrics'), { timeout: 5_000 });
      expect(view.frames.slice(lyricsFrom).filter((frame) => frame.includes('First track lyrics'))).toEqual([]);
      expect(props.lyrics.getLyrics).toHaveBeenCalledExactlyOnceWith(numb, expect.any(AbortSignal));
    } finally {
      view.unmount();
    }
  });

  it('shows the lyrics again when p restarts the same song', async () => {
    const player = createPlayer();
    vi.mocked(player.getCurrentPlayback)
      .mockResolvedValueOnce(playback)
      .mockResolvedValue({ ...playback, progressMs: 0 });
    const props = createTuiProps(player, createSearch());
    vi.mocked(props.lyrics.getLyrics).mockResolvedValue({
      id: 1, trackName: playback.track.name, artistName: 'Linkin Park', albumName: 'Meteora',
      durationSeconds: 196, instrumental: false, syncedLyrics: null, plainLyrics: 'First track lyrics',
    });
    const view = render(<TuiApp {...props} refreshIntervalMs={60_000} />);
    await vi.waitFor(() => expect(view.lastFrame()).toContain('Breaking the Habit'));
    view.stdin.write('y');
    await vi.waitFor(() => expect(view.lastFrame()).toContain('First track lyrics'));

    view.stdin.write('p');

    await vi.waitFor(() => expect(player.previous).toHaveBeenCalledOnce());
    await vi.waitFor(() => expect(view.lastFrame()).toContain('0:00 /'));
    await vi.waitFor(() => expect(view.lastFrame()).toContain('First track lyrics'));
    expect(view.lastFrame()).not.toContain('Loading the next song…');
    expect(props.lyrics.getLyrics).toHaveBeenCalledOnce();
    view.unmount();
  });

  it('shows playback action errors on Lyrics and keeps r available during a lyrics error', async () => {
    const player = createPlayer();
    vi.mocked(player.pause).mockRejectedValue(new Error('Playback failed'));
    const props = createTuiProps(player, createSearch());
    vi.mocked(props.lyrics.getLyrics).mockRejectedValue(new Error('LRCLIB failed'));
    const view = render(<TuiApp {...props} refreshIntervalMs={60_000} />);
    await vi.waitFor(() => expect(view.lastFrame()).toContain('Breaking the Habit'));
    view.stdin.write('y');
    await vi.waitFor(() => expect(view.lastFrame()).toContain('Press Enter to retry.'));
    view.stdin.write('r');
    await vi.waitFor(() => expect(player.setRepeat).toHaveBeenCalledWith('context'));
    expect(props.lyrics.getLyrics).toHaveBeenCalledOnce();
    view.stdin.write(' ');
    await vi.waitFor(() => expect(view.lastFrame()).toContain('Playback failed'));
    view.stdin.write('\r');
    await vi.waitFor(() => expect(props.lyrics.getLyrics).toHaveBeenCalledTimes(2));
    view.unmount();
  });

  it('opens Lyrics for the current track and fetches it once with an AbortSignal', async () => {
    const player = createPlayer();
    const props = createTuiProps(player, createSearch());
    vi.mocked(props.lyrics.getLyrics).mockResolvedValue({
      id: 1,
      trackName: playback.track.name,
      artistName: playback.track.artists[0] ?? '',
      albumName: playback.track.album,
      durationSeconds: 196,
      instrumental: false,
      plainLyrics: 'Memories consume',
      syncedLyrics: null,
    });
    const view = render(<TuiApp {...props} refreshIntervalMs={60_000} />);
    await vi.waitFor(() => expect(view.lastFrame()).toContain('Breaking the Habit'));

    view.stdin.write('y');

    await vi.waitFor(() => expect(view.lastFrame()).toContain('Memories consume'));
    expect(props.lyrics.getLyrics).toHaveBeenCalledOnce();
    expect(props.lyrics.getLyrics).toHaveBeenCalledWith(playback.track, expect.any(AbortSignal));
    expect(view.lastFrame()).toContain('Lyrics from LRCLIB: https://lrclib.net');
    view.unmount();
  });

  it('does not call LRCLIB when there is no current playback', async () => {
    const player = createPlayer();
    vi.mocked(player.getCurrentPlayback).mockResolvedValue(null);
    const props = createTuiProps(player, createSearch());
    const view = render(<TuiApp {...props} refreshIntervalMs={60_000} />);
    await vi.waitFor(() => expect(view.lastFrame()).toContain('Nothing is currently playing.'));

    view.stdin.write('y');

    await vi.waitFor(() => expect(view.lastFrame()).toContain('Start playback in Spotify'));
    expect(props.lyrics.getLyrics).not.toHaveBeenCalled();
    view.unmount();
  });

  it('refreshes playback at the normal interval on Lyrics and loads a changed track', async () => {
    const player = createPlayer();
    const changedPlayback: CurrentPlayback = {
      ...playback,
      progressMs: 5_000,
      track: {
        ...playback.track,
        id: 'track-2',
        uri: 'spotify:track:track-2',
        name: 'Faint',
      },
    };
    const playbackReadTimes: number[] = [];
    vi.mocked(player.getCurrentPlayback).mockImplementation(async () => {
      playbackReadTimes.push(Date.now());
      return playbackReadTimes.length === 1 ? playback : changedPlayback;
    });
    const props = createTuiProps(player, createSearch());
    vi.mocked(props.lyrics.getLyrics).mockImplementation(async (track) => ({
      id: track.id === playback.track.id ? 1 : 2,
      trackName: track.name,
      artistName: track.artists[0] ?? '',
      albumName: track.album,
      durationSeconds: track.durationMs / 1_000,
      instrumental: false,
      plainLyrics: track.id === playback.track.id ? 'First track lyrics' : 'Changed track lyrics',
      syncedLyrics: null,
    }));
    const view = render(<TuiApp {...props} refreshIntervalMs={300} />);
    await vi.waitFor(() => expect(view.lastFrame()).toContain('Breaking the Habit'));

    view.stdin.write('y');
    await vi.waitFor(() => expect(view.lastFrame()).toContain('First track lyrics'));
    await vi.waitFor(() => expect(player.getCurrentPlayback).toHaveBeenCalledTimes(2));
    expect((playbackReadTimes[1] ?? 0) - (playbackReadTimes[0] ?? 0)).toBeGreaterThanOrEqual(250);
    await vi.waitFor(() => expect(view.lastFrame()).toContain('Changed track lyrics'));
    expect(view.lastFrame()).toContain('Faint');
    expect(props.lyrics.getLyrics).toHaveBeenCalledTimes(2);
    expect(props.lyrics.getLyrics).toHaveBeenLastCalledWith(
      changedPlayback.track,
      expect.any(AbortSignal),
    );
    view.unmount();
  });

  it('does not reload lyrics for same-track playback snapshots', async () => {
    const player = createPlayer();
    vi.mocked(player.getCurrentPlayback).mockImplementation(async () => ({
      ...playback,
      progressMs: playback.progressMs + 1_000,
      track: { ...playback.track },
    }));
    const props = createTuiProps(player, createSearch());
    vi.mocked(props.lyrics.getLyrics).mockResolvedValue({
      id: 1,
      trackName: playback.track.name,
      artistName: playback.track.artists[0] ?? '',
      albumName: playback.track.album,
      durationSeconds: 196,
      instrumental: false,
      plainLyrics: 'Stable lyrics',
      syncedLyrics: null,
    });
    const view = render(<TuiApp {...props} refreshIntervalMs={50} />);
    await vi.waitFor(() => expect(view.lastFrame()).toContain('Breaking the Habit'));

    view.stdin.write('y');
    await vi.waitFor(() => expect(view.lastFrame()).toContain('Stable lyrics'));
    await vi.waitFor(() => {
      expect(vi.mocked(player.getCurrentPlayback).mock.calls.length).toBeGreaterThanOrEqual(2);
    });

    expect(props.lyrics.getLyrics).toHaveBeenCalledOnce();
    view.unmount();
  });

  it('keeps the local Lyrics progress clock advancing between Spotify refreshes', async () => {
    const player = createPlayer();
    const props = createTuiProps(player, createSearch());
    vi.mocked(props.lyrics.getLyrics).mockResolvedValue({
      id: 1,
      trackName: playback.track.name,
      artistName: playback.track.artists[0] ?? '',
      albumName: playback.track.album,
      durationSeconds: 196,
      instrumental: false,
      plainLyrics: null,
      syncedLyrics: '[01:14.00]First line\n[01:15.00]Second line',
    });
    const view = render(<TuiApp {...props} refreshIntervalMs={60_000} />);
    await vi.waitFor(() => expect(view.lastFrame()).toContain('Breaking the Habit'));

    view.stdin.write('y');
    await vi.waitFor(() => expect(view.lastFrame()).toContain('▶ First line'));
    await new Promise((resolve) => setTimeout(resolve, 1_100));

    expect(player.getCurrentPlayback).toHaveBeenCalledOnce();
    expect(view.lastFrame()).toContain('▶ Second line');
    view.unmount();
  });

  it('refreshes immediately when returning from Lyrics to Player', async () => {
    const player = createPlayer();
    const props = createTuiProps(player, createSearch());
    const view = render(<TuiApp {...props} refreshIntervalMs={60_000} />);
    await vi.waitFor(() => expect(view.lastFrame()).toContain('Breaking the Habit'));

    view.stdin.write('y');
    await vi.waitFor(() => expect(view.lastFrame()).toContain('Lyrics'));
    expect(player.getCurrentPlayback).toHaveBeenCalledOnce();
    view.stdin.write('\u001B');

    await vi.waitFor(() => expect(player.getCurrentPlayback).toHaveBeenCalledTimes(2));
    expect(view.lastFrame()).toContain('Breaking the Habit');
    view.unmount();
  });

  it('keeps a Lyrics refresh single-flight when returning to Player', async () => {
    const player = createPlayer();
    let resolvePlayback: ((value: CurrentPlayback) => void) | undefined;
    vi.mocked(player.getCurrentPlayback)
      .mockResolvedValueOnce(playback)
      .mockImplementation(
        async () => new Promise<CurrentPlayback>((resolve) => { resolvePlayback = resolve; }),
      );
    const view = render(
      <TuiApp {...createTuiProps(player, createSearch())} refreshIntervalMs={50} />,
    );
    await vi.waitFor(() => expect(view.lastFrame()).toContain('Breaking the Habit'));

    view.stdin.write('y');
    await vi.waitFor(() => expect(player.getCurrentPlayback).toHaveBeenCalledTimes(2));
    view.stdin.write('\u001B');
    await new Promise((resolve) => setTimeout(resolve, 20));

    expect(player.getCurrentPlayback).toHaveBeenCalledTimes(2);
    resolvePlayback?.(playback);
    await vi.waitFor(() => expect(view.lastFrame()).toContain('Breaking the Habit'));
    view.unmount();
  });

  it('lists Lyrics navigation and shortcuts in Help', async () => {
    const player = createPlayer();
    const view = render(
      <TuiApp {...createTuiProps(player, createSearch())} refreshIntervalMs={60_000} />,
    );
    await vi.waitFor(() => expect(view.lastFrame()).toContain('Breaking the Habit'));

    view.stdin.write('?');

    await vi.waitFor(() => expect(view.lastFrame()).toContain('Keyboard shortcuts'));
    expect(view.lastFrame()).toContain('Open Lyrics');
    expect(view.lastFrame()).toContain('Add the current track to a playlist');
    await vi.waitFor(() => {
      if (!view.lastFrame()?.includes('Resume following synced lyrics')) view.stdin.write('\u001B[B');
      expect(view.lastFrame()).toContain('Resume following synced lyrics');
    });
    view.unmount();
  });

  it('returns to Player with Escape from another screen', async () => {
    const player = createPlayer();
    const view = render(
      <TuiApp {...createTuiProps(player, createSearch())} refreshIntervalMs={60_000} />,
    );
    await vi.waitFor(() => expect(view.lastFrame()).toContain('Breaking the Habit'));

    view.stdin.write('?');
    await vi.waitFor(() => expect(view.lastFrame()).toContain('Keyboard shortcuts'));
    view.stdin.write('\u001B');

    await vi.waitFor(() => expect(view.lastFrame()).toContain('Breaking the Habit'));
    view.unmount();
  });

  it.each(['y', 'q', 'l'])('handles Escape after shrinking the terminal on screen %s', async (screen) => {
    const props = createTuiProps(createPlayer(), createSearch());
    const view = render(<TuiApp {...props} refreshIntervalMs={60_000} />);
    await vi.waitFor(() => expect(view.lastFrame()).toContain('Breaking the Habit'));
    view.stdin.write(screen);
    const load = screen === 'y' ? props.lyrics.getLyrics
      : screen === 'q' ? props.queue.getQueue : props.playlists.listPlaylistsPage;
    await vi.waitFor(() => expect(load).toHaveBeenCalled());
    view.rerender(<TuiApp {...props} terminalSize={{ columns: 100, rows: 8 }} refreshIntervalMs={60_000} />);
    await vi.waitFor(() => expect(view.lastFrame()).toContain('Terminal too small'));
    view.stdin.write('\u001b');
    await new Promise((resolve) => setTimeout(resolve, 20));
    view.rerender(<TuiApp {...props} refreshIntervalMs={60_000} />);
    await vi.waitFor(() => expect(view.lastFrame()).toContain('[a] Add'));
    view.unmount();
  });

  it('keeps player-only shortcuts inactive on other screens', async () => {
    const player = createPlayer();
    const view = render(
      <TuiApp {...createTuiProps(player, createSearch())} refreshIntervalMs={60_000} />,
    );
    await vi.waitFor(() => expect(view.lastFrame()).toContain('Breaking the Habit'));

    view.stdin.write('q');
    await vi.waitFor(() => expect(view.lastFrame()).toContain('Playback queue'));
    view.stdin.write('p');

    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(player.previous).not.toHaveBeenCalled();
    view.unmount();
  });

  it('searches tracks and plays the selected result', async () => {
    const player = createPlayer();
    const search = createSearch();
    vi.mocked(search.searchTracks).mockResolvedValue([playback.track]);
    const view = render(
      <TuiApp {...createTuiProps(player, search)} refreshIntervalMs={60_000} />,
    );
    await vi.waitFor(() => expect(view.lastFrame()).toContain('Breaking the Habit'));

    view.stdin.write('/');
    await vi.waitFor(() => expect(view.lastFrame()).toContain('Spotify search'));
    view.stdin.write('Numb');
    await vi.waitFor(() => expect(view.lastFrame()).toContain('Search: Numb'));
    view.stdin.write('\r');

    await vi.waitFor(() => {
      expect(search.searchTracks).toHaveBeenCalledWith('Numb', 10, expect.any(AbortSignal));
      expect(view.lastFrame()).toContain('Breaking the Habit — Linkin Park');
    });
    view.stdin.write('\r');

    await vi.waitFor(() =>
      expect(player.playTrack).toHaveBeenCalledWith(playback.track.uri, expect.any(AbortSignal)),
    );
    await vi.waitFor(() => expect(view.lastFrame()).toContain('▶ Playing Breaking the Habit'));
    view.unmount();
  });

  it('switches search categories and plays Spotify contexts', async () => {
    const player = createPlayer();
    const search = createSearch();
    vi.mocked(search.searchTracks).mockResolvedValue([playback.track]);
    vi.mocked(search.searchAlbums).mockResolvedValue([
      {
        id: 'album-1',
        uri: 'spotify:album:album-1',
        name: 'Meteora',
        artists: ['Linkin Park'],
        totalTracks: 13,
      },
    ]);
    const view = render(
      <TuiApp {...createTuiProps(player, search)} refreshIntervalMs={60_000} />,
    );
    await vi.waitFor(() => expect(view.lastFrame()).toContain('Breaking the Habit'));

    view.stdin.write('/');
    await vi.waitFor(() => expect(view.lastFrame()).toContain('Spotify search'));
    view.stdin.write('Linkin Park');
    await vi.waitFor(() => expect(view.lastFrame()).toContain('Search: Linkin Park'));
    view.stdin.write('\r');
    await vi.waitFor(() => expect(search.searchTracks).toHaveBeenCalledOnce());
    view.stdin.write('\t');

    await vi.waitFor(() => {
      expect(search.searchAlbums).toHaveBeenCalledWith(
        'Linkin Park',
        10,
        expect.any(AbortSignal),
      );
      expect(view.lastFrame()).toContain('Meteora — Linkin Park');
    });
    view.stdin.write('\r');

    await vi.waitFor(() =>
      expect(player.playContext).toHaveBeenCalledWith(
        'spotify:album:album-1',
        expect.any(AbortSignal),
      ),
    );
    view.unmount();
  });

  it('keeps search failures visible and retryable', async () => {
    const player = createPlayer();
    const search = createSearch();
    vi.mocked(search.searchTracks)
      .mockRejectedValueOnce(new Error('Temporary failure\ntry again'))
      .mockResolvedValueOnce([playback.track]);
    const view = render(
      <TuiApp {...createTuiProps(player, search)} refreshIntervalMs={60_000} />,
    );
    await vi.waitFor(() => expect(view.lastFrame()).toContain('Breaking the Habit'));

    view.stdin.write('/');
    await vi.waitFor(() => expect(view.lastFrame()).toContain('Spotify search'));
    view.stdin.write('Numb');
    await vi.waitFor(() => expect(view.lastFrame()).toContain('Search: Numb'));
    view.stdin.write('\r');
    await vi.waitFor(() => expect(view.lastFrame()).toContain('Temporary failure try again'));
    view.stdin.write('\r');

    await vi.waitFor(() => expect(search.searchTracks).toHaveBeenCalledTimes(2));
    await vi.waitFor(() => expect(view.lastFrame()).toContain('Breaking the Habit — Linkin Park'));
    view.unmount();
  });

  it('cancels an active search when returning to Player', async () => {
    const player = createPlayer();
    const search = createSearch();
    let searchSignal: AbortSignal | undefined;
    vi.mocked(search.searchTracks).mockImplementation(
      async (_query, _limit, signal) =>
        new Promise((resolve) => {
          searchSignal = signal;
          signal?.addEventListener('abort', () => resolve([]), { once: true });
        }),
    );
    const view = render(
      <TuiApp {...createTuiProps(player, search)} refreshIntervalMs={60_000} />,
    );
    await vi.waitFor(() => expect(view.lastFrame()).toContain('Breaking the Habit'));

    view.stdin.write('/');
    await vi.waitFor(() => expect(view.lastFrame()).toContain('Spotify search'));
    view.stdin.write('Numb');
    await vi.waitFor(() => expect(view.lastFrame()).toContain('Search: Numb'));
    view.stdin.write('\r');
    await vi.waitFor(() => expect(searchSignal).toBeInstanceOf(AbortSignal));
    view.stdin.write('\u001B');

    await vi.waitFor(() => expect(view.lastFrame()).toContain('Breaking the Habit'));
    expect(searchSignal?.aborted).toBe(true);
    view.unmount();
  });

  it('coalesces manual refreshes while playback loading is in flight', async () => {
    const player = createPlayer();
    let resolvePlayback: ((value: CurrentPlayback) => void) | undefined;
    vi.mocked(player.getCurrentPlayback).mockImplementation(
      async () => new Promise<CurrentPlayback>((resolve) => { resolvePlayback = resolve; }),
    );
    const view = render(
      <TuiApp {...createTuiProps(player, createSearch())} refreshIntervalMs={10} />,
    );
    await vi.waitFor(() => expect(player.getCurrentPlayback).toHaveBeenCalledOnce());

    view.stdin.write('\u0012');
    view.stdin.write('\u0012');
    await new Promise((resolve) => setTimeout(resolve, 30));

    expect(player.getCurrentPlayback).toHaveBeenCalledOnce();
    resolvePlayback?.(playback);
    await vi.waitFor(() => expect(view.lastFrame()).toContain('Breaking the Habit'));
    view.unmount();
  });

  it('aborts an active playback request when leaving Player', async () => {
    const player = createPlayer();
    let playbackSignal: AbortSignal | undefined;
    vi.mocked(player.getCurrentPlayback).mockImplementation(
      async (signal) => new Promise<CurrentPlayback | null>((resolve) => {
        playbackSignal = signal;
        signal?.addEventListener('abort', () => resolve(null), { once: true });
      }),
    );
    const view = render(
      <TuiApp {...createTuiProps(player, createSearch())} refreshIntervalMs={60_000} />,
    );
    await vi.waitFor(() => expect(playbackSignal).toBeInstanceOf(AbortSignal));

    view.stdin.write('?');

    await vi.waitFor(() => expect(view.lastFrame()).toContain('Keyboard shortcuts'));
    expect(playbackSignal?.aborted).toBe(true);
    view.unmount();
  });

  it('pauses automatic polling after quota exhaustion and permits a manual retry', async () => {
    const player = createPlayer();
    vi.mocked(player.getCurrentPlayback)
      .mockRejectedValueOnce(new DevelopmentQuotaExceededError(3_600))
      .mockResolvedValue(playback);
    const view = render(
      <TuiApp {...createTuiProps(player, createSearch())} refreshIntervalMs={10} />,
    );

    await vi.waitFor(() => expect(view.lastFrame()).toContain('development quota exceeded'));
    await new Promise((resolve) => setTimeout(resolve, 30));
    expect(player.getCurrentPlayback).toHaveBeenCalledOnce();

    view.stdin.write('\u0012');
    await vi.waitFor(() => expect(player.getCurrentPlayback).toHaveBeenCalledTimes(2));
    await vi.waitFor(() => expect(view.lastFrame()).toContain('Breaking the Habit'));
    view.unmount();
  });

  it.each(['player', 'lyrics'] as const)('keeps quota-paused Lyrics polling stopped until a manual %s retry', async (screen) => {
    const player = createPlayer();
    vi.mocked(player.getCurrentPlayback)
      .mockResolvedValueOnce(playback)
      .mockRejectedValueOnce(new DevelopmentQuotaExceededError(3_600))
      .mockResolvedValue(playback);
    const view = render(
      <TuiApp {...createTuiProps(player, createSearch())} refreshIntervalMs={20} />,
    );
    await vi.waitFor(() => expect(view.lastFrame()).toContain('Breaking the Habit'));

    view.stdin.write('y');
    await vi.waitFor(() => expect(player.getCurrentPlayback).toHaveBeenCalledTimes(2));
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(player.getCurrentPlayback).toHaveBeenCalledTimes(2);

    if (screen === 'player') {
      view.stdin.write('\u001B');
      await new Promise((resolve) => setTimeout(resolve, 20));
      expect(player.getCurrentPlayback).toHaveBeenCalledTimes(2);
    } else {
      expect(view.lastFrame()).toContain('development quota exceeded');
    }
    view.stdin.write('\u0012');

    await vi.waitFor(() => expect(player.getCurrentPlayback).toHaveBeenCalledTimes(3));
    view.unmount();
  });

  it.each([{ columns: 32, rows: 10 }, { columns: 40, rows: 12 }])(
    'keeps Lyrics within a $columns×$rows terminal', async (terminalSize) => {
      const player = createPlayer();
      const view = render(<TuiApp {...createTuiProps(player, createSearch())} terminalSize={terminalSize} />);
      await vi.waitFor(() => expect(player.getCurrentPlayback).toHaveBeenCalledOnce());
      view.stdin.write('y');
      await vi.waitFor(() => expect(view.lastFrame()).toContain('Lyrics'));
      expect((view.lastFrame() ?? '').split('\n').length).toBeLessThanOrEqual(terminalSize.rows);
      view.stdin.write(' ');
      await vi.waitFor(() => expect(player.pause).toHaveBeenCalledOnce());
      view.unmount();
    },
  );

  it('renders a minimum-size fallback and compact navigation without overflowing rows', async () => {
    const player = createPlayer();
    const props = createTuiProps(player, createSearch());
    const tiny = render(<TuiApp {...props} terminalSize={{ columns: 31, rows: 9 }} />);
    expect(tiny.lastFrame()).toContain('Terminal too small');
    tiny.unmount();

    const compact = render(<TuiApp {...props} terminalSize={{ columns: 40, rows: 12 }} />);
    await vi.waitFor(() => expect(compact.lastFrame()).toContain('Breaking the Habit'));
    const frame = compact.lastFrame() ?? '';
    expect(frame.split('\n')).toHaveLength(12);
    expect(frame).toContain('[1]  [y]  [/]  [q]  [d]  [l]  [?]');
    expect(frame).not.toContain('[1] Player');
    compact.unmount();
  });

  it('truncates long playback metadata within a narrow terminal', async () => {
    const player = createPlayer();
    vi.mocked(player.getCurrentPlayback).mockResolvedValue({
      ...playback,
      deviceName: 'A very long device name that should never wrap onto another terminal row',
      track: {
        ...playback.track,
        name: 'A very long track title that should be safely truncated at the viewport edge',
        artists: ['A very long artist name that should be clipped'],
        album: 'A very long album name that should also be clipped',
      },
    });
    const view = render(
      <TuiApp
        {...createTuiProps(player, createSearch())}
        terminalSize={{ columns: 40, rows: 14 }}
        refreshIntervalMs={60_000}
      />,
    );

    await vi.waitFor(() => expect(view.lastFrame()).toContain('A very long track'));
    expect((view.lastFrame() ?? '').split('\n')).toHaveLength(14);
    view.unmount();
  });

  it('shows actionable errors without terminating the interface', async () => {
    const player = createPlayer();
    vi.mocked(player.getCurrentPlayback).mockRejectedValue(new Error('Spotify unavailable\nretry'));
    const view = render(
      <TuiApp {...createTuiProps(player, createSearch())} refreshIntervalMs={60_000} />,
    );

    await vi.waitFor(() => {
      expect(view.lastFrame()).toContain('Spotify unavailable retry');
    });

    expect(view.lastFrame()).not.toContain('Spotify unavailable\nretry');
    expect(view.lastFrame()).not.toContain('Nothing is currently playing.');
    view.unmount();
  });
});
