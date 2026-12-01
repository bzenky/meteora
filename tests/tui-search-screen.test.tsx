import { render } from 'ink-testing-library';
import { describe, expect, it, vi } from 'vitest';

import type { Album, Audiobook, Episode, Playlist, Show, Track } from '../src/services/models.js';
import type { TuiSavedToggle, TuiToggleAuth } from '../src/tui/library-toggle.js';
import { SearchScreen, type SearchCatalog, type SearchPlayer, type TuiSearch } from '../src/tui/search-screen.js';

const tracks: Track[] = Array.from({ length: 10 }, (_, index) => ({
  id: `track-${index + 1}`,
  uri: `spotify:track:${index + 1}`,
  name: `Result ${index + 1}`,
  artists: ['Artist'],
  album: 'Album',
  durationMs: 180_000,
}));

const album: Album = {
  id: 'album-1',
  uri: 'spotify:album:album-1',
  name: 'Meteora',
  artists: ['Linkin Park'],
  totalTracks: 13,
};

const playlist: Playlist = {
  id: 'playlist-1',
  uri: 'spotify:playlist:playlist-1',
  name: 'Workout',
  description: '',
  ownerId: 'user-1',
  ownerName: 'Zenky',
  isPublic: false,
  totalTracks: 2,
};

function dependencies(): {
  search: TuiSearch;
  player: SearchPlayer;
  catalog: SearchCatalog;
  library: TuiSavedToggle;
  auth: TuiToggleAuth;
} {
  return {
    library: { toggleSaved: vi.fn().mockResolvedValue(true) },
    auth: { getCurrentUser: vi.fn().mockResolvedValue({ id: 'user-1', displayName: 'Zenky' }) },
    search: {
      searchTracks: vi.fn().mockResolvedValue(tracks),
      searchAlbums: vi.fn().mockResolvedValue([]),
      searchArtists: vi.fn().mockResolvedValue([]),
      searchPlaylists: vi.fn().mockResolvedValue([]),
      searchShows: vi.fn().mockResolvedValue([]),
      searchEpisodes: vi.fn().mockResolvedValue([]),
      searchAudiobooks: vi.fn().mockResolvedValue([]),
    },
    player: {
      playTrack: vi.fn().mockResolvedValue(undefined),
      playContext: vi.fn().mockResolvedValue(undefined),
      playEpisode: vi.fn().mockResolvedValue(undefined),
    },
    catalog: {
      getShowEpisode: vi.fn().mockResolvedValue(null),
      getAudiobookChapterToResume: vi.fn().mockResolvedValue(null),
    },
  };
}

describe('SearchScreen', () => {
  it('keeps results scrollable instead of clipping them in a short screen', async () => {
    const deps = dependencies();
    const view = render(
      <SearchScreen
        search={deps.search}
        player={deps.player}
        catalog={deps.catalog}
        library={deps.library}
        auth={deps.auth}
        availableRows={10}
        onBack={vi.fn()}
        onExit={vi.fn()}
      />,
    );

    view.stdin.write('n');
    await vi.waitFor(() => expect(view.lastFrame()).toContain('Search: n▌'));
    view.stdin.write('\r');
    await vi.waitFor(() => expect(view.lastFrame()).toContain('Result 1'));

    expect(view.lastFrame()).toContain('↓ 9 more');
    expect(view.lastFrame()).not.toContain('Result 2');

    view.stdin.write('\u001B[B');
    await vi.waitFor(() => expect(view.lastFrame()).toContain('› Result 2'));
    expect(view.lastFrame()).toContain('↑ 1 more');
    view.unmount();
  });

  async function searchAndWait(deps: ReturnType<typeof dependencies>, categoryFrames: string[] = []) {
    const onLibraryChange = vi.fn();
    const view = render(
      <SearchScreen
        search={deps.search}
        player={deps.player}
        catalog={deps.catalog}
        library={deps.library}
        auth={deps.auth}
        availableRows={20}
        onLibraryChange={onLibraryChange}
        onBack={vi.fn()}
        onExit={vi.fn()}
      />,
    );
    view.stdin.write('x');
    await vi.waitFor(() => expect(view.lastFrame()).toContain('Search: x▌'));
    view.stdin.write('\r');
    await vi.waitFor(() => expect(view.lastFrame()).toContain('Result 1'));
    for (const frame of categoryFrames) {
      view.stdin.write('\t');
      await vi.waitFor(() => expect(view.lastFrame()).toContain(frame));
    }
    return { view, onLibraryChange };
  }

  it('likes the selected track with h and reports the library change', async () => {
    const deps = dependencies();
    vi.mocked(deps.library.toggleSaved).mockResolvedValue(true);
    const { view, onLibraryChange } = await searchAndWait(deps);

    view.stdin.write('\u001B[B');
    await vi.waitFor(() => expect(view.lastFrame()).toContain('› Result 2'));
    view.stdin.write('h');

    await vi.waitFor(() => expect(view.lastFrame()).toContain('✓ Liked track Result 2 — Artist'));
    expect(deps.library.toggleSaved).toHaveBeenCalledExactlyOnceWith('spotify:track:2', expect.any(AbortSignal));
    expect(onLibraryChange).toHaveBeenCalledExactlyOnceWith('track');
    expect(view.lastFrame()).toContain('Search: x▌');
    view.unmount();
  });

  it('removes a saved album with h from the Albums results', async () => {
    const deps = dependencies();
    vi.mocked(deps.search.searchAlbums).mockResolvedValue([album]);
    vi.mocked(deps.library.toggleSaved).mockResolvedValue(false);
    const { view, onLibraryChange } = await searchAndWait(deps, ['Meteora — Linkin Park']);

    view.stdin.write('h');

    await vi.waitFor(() => expect(view.lastFrame()).toContain('✓ Removed album Meteora'));
    expect(deps.library.toggleSaved).toHaveBeenCalledWith(album.uri, expect.any(AbortSignal));
    expect(onLibraryChange).toHaveBeenCalledWith('album');
    view.unmount();
  });

  it('refuses to unfollow a playlist the user owns', async () => {
    const deps = dependencies();
    vi.mocked(deps.search.searchPlaylists).mockResolvedValue([playlist]);
    const { view, onLibraryChange } = await searchAndWait(deps, ['No albums found.', 'No artists found.', 'Workout — Zenky']);

    view.stdin.write('h');

    await vi.waitFor(() => expect(view.lastFrame()).toContain('You own Workout.'));
    expect(view.lastFrame()).toContain('spoti does not unfollow playlists you own');
    expect(deps.library.toggleSaved).not.toHaveBeenCalled();
    expect(onLibraryChange).not.toHaveBeenCalled();
    view.unmount();
  });

  it('follows a playlist owned by someone else', async () => {
    const deps = dependencies();
    vi.mocked(deps.search.searchPlaylists).mockResolvedValue([{ ...playlist, ownerId: 'someone-else' }]);
    const { view, onLibraryChange } = await searchAndWait(deps, ['No albums found.', 'No artists found.', 'Workout — Zenky']);

    view.stdin.write('h');

    await vi.waitFor(() => expect(view.lastFrame()).toContain('✓ Followed playlist Workout'));
    expect(onLibraryChange).toHaveBeenCalledWith('playlist');
    view.unmount();
  });

  it('shows a failed library change without clearing the results', async () => {
    const deps = dependencies();
    vi.mocked(deps.library.toggleSaved).mockRejectedValue(new Error('Insufficient client scope'));
    const { view, onLibraryChange } = await searchAndWait(deps);

    view.stdin.write('h');

    await vi.waitFor(() => expect(view.lastFrame()).toContain('Insufficient client scope'));
    expect(view.lastFrame()).toContain('Result 1');
    expect(onLibraryChange).not.toHaveBeenCalled();
    view.unmount();
  });

  it('types h into the query while there are no results to act on', async () => {
    const deps = dependencies();
    const view = render(
      <SearchScreen
        search={deps.search}
        player={deps.player}
        catalog={deps.catalog}
        library={deps.library}
        auth={deps.auth}
        onBack={vi.fn()}
        onExit={vi.fn()}
      />,
    );

    view.stdin.write('h');

    await vi.waitFor(() => expect(view.lastFrame()).toContain('Search: h▌'));
    expect(deps.library.toggleSaved).not.toHaveBeenCalled();
    view.unmount();
  });

  it('shows a typed space right away instead of on the next letter', async () => {
    const deps = dependencies();
    const view = render(
      <SearchScreen
        search={deps.search}
        player={deps.player}
        catalog={deps.catalog}
        library={deps.library}
        auth={deps.auth}
        onBack={vi.fn()}
        onExit={vi.fn()}
      />,
    );

    for (const key of 'linkin ') view.stdin.write(key);

    await vi.waitFor(() => expect(view.lastFrame()).toContain('Search: linkin ▌'));
    view.unmount();
  });

  it('keeps every key when several arrive before the screen redraws', async () => {
    const deps = dependencies();
    const view = render(
      <SearchScreen
        search={deps.search}
        player={deps.player}
        catalog={deps.catalog}
        library={deps.library}
        auth={deps.auth}
        onBack={vi.fn()}
        onExit={vi.fn()}
      />,
    );

    for (const key of 'linkin park') view.stdin.write(key);
    await vi.waitFor(() => expect(view.lastFrame()).toContain('Search: linkin park▌'));
    for (let deleted = 0; deleted < 5; deleted += 1) view.stdin.write('\x7f');
    view.stdin.write('\r');

    await vi.waitFor(() => {
      expect(deps.search.searchTracks).toHaveBeenCalledWith('linkin', 10, expect.any(AbortSignal));
    });
    view.unmount();
  });

  it('plays a podcast\'s newest episode, continues an audiobook, and plays an episode', async () => {
    const deps = dependencies();
    const show: Show = { id: 'show-1', uri: 'spotify:show:show-1', name: 'The Rest Is History', totalEpisodes: 746 };
    const book: Audiobook = {
      id: 'book-1', uri: 'spotify:show:book-1', name: 'The Alaskans', authors: ['Steven Rinella'], totalChapters: 14,
    };
    const latest: Episode = {
      id: 'ep-727', uri: 'spotify:episode:ep-727', name: '727. Age of Extinction', show: show.name,
      showUri: show.uri, isAudiobookChapter: false, durationMs: 4_580_117, releaseDate: '2026-11-30',
    };
    const chapter: Episode = {
      id: 'ch-2', uri: 'spotify:episode:ch-2', name: 'Chapter 1: Sourdoughs', show: book.name,
      showUri: book.uri, isAudiobookChapter: true, durationMs: 2_620_000,
    };
    vi.mocked(deps.search.searchShows).mockResolvedValue([show]);
    vi.mocked(deps.search.searchEpisodes).mockResolvedValue([{ ...latest, show: '' }]);
    vi.mocked(deps.search.searchAudiobooks).mockResolvedValue([book]);
    vi.mocked(deps.catalog.getShowEpisode).mockResolvedValue(latest);
    vi.mocked(deps.catalog.getAudiobookChapterToResume).mockResolvedValue({ chapter, number: 3 });
    const view = render(
      <SearchScreen
        search={deps.search}
        player={deps.player}
        catalog={deps.catalog}
        library={deps.library}
        auth={deps.auth}
        onBack={vi.fn()}
        onExit={vi.fn()}
      />,
    );

    view.stdin.write('h');
    view.stdin.write('i');
    await vi.waitFor(() => expect(view.lastFrame()).toContain('Search: hi▌'));
    for (const empty of ['No albums found.', 'No artists found.', 'No playlists found.']) {
      view.stdin.write('\t');
      await vi.waitFor(() => expect(view.lastFrame()).toContain(empty));
    }
    view.stdin.write('\t');
    await vi.waitFor(() => expect(view.lastFrame()).toContain('› The Rest Is History · 746 episodes'));
    view.stdin.write('\r');
    await vi.waitFor(() =>
      expect(view.lastFrame()).toContain('▶ Playing 727. Age of Extinction — The Rest Is History'),
    );
    expect(deps.catalog.getShowEpisode).toHaveBeenCalledWith(show, 1, expect.any(AbortSignal));
    expect(deps.player.playEpisode).toHaveBeenLastCalledWith(latest, expect.any(AbortSignal));

    view.stdin.write('\t');
    await vi.waitFor(() => expect(view.lastFrame()).toContain('› 727. Age of Extinction · 2026-11-30'));
    view.stdin.write('\r');
    await vi.waitFor(() => expect(deps.player.playEpisode).toHaveBeenCalledTimes(2));

    view.stdin.write('\t');
    await vi.waitFor(() => expect(view.lastFrame()).toContain('› The Alaskans — Steven Rinella'));
    view.stdin.write('\r');
    await vi.waitFor(() =>
      expect(view.lastFrame()).toContain('▶ Playing Chapter 1: Sourdoughs — The Alaskans, chapter 3'),
    );
    expect(deps.player.playEpisode).toHaveBeenLastCalledWith(chapter, expect.any(AbortSignal));
    view.unmount();
  });

  it('accepts Enter again after switching category while playback was starting', async () => {
    const deps = dependencies();
    vi.mocked(deps.player.playTrack).mockReturnValueOnce(new Promise(() => undefined));
    const view = render(
      <SearchScreen
        search={deps.search}
        player={deps.player}
        catalog={deps.catalog}
        library={deps.library}
        auth={deps.auth}
        onBack={vi.fn()}
        onExit={vi.fn()}
      />,
    );

    view.stdin.write('n');
    await vi.waitFor(() => expect(view.lastFrame()).toContain('Search: n▌'));
    view.stdin.write('\r');
    await vi.waitFor(() => expect(view.lastFrame()).toContain('Result 1'));
    view.stdin.write('\r');
    await vi.waitFor(() => expect(view.lastFrame()).toContain('Starting playback…'));
    view.stdin.write('\t');
    await vi.waitFor(() => expect(view.lastFrame()).toContain('No albums found.'));
    expect(view.lastFrame()).not.toContain('Starting playback…');

    view.stdin.write('\u001B[D');
    await vi.waitFor(() => expect(view.lastFrame()).toContain('Result 1'));
    view.stdin.write('\r');
    await vi.waitFor(() => expect(view.lastFrame()).toContain('▶ Playing'));
    expect(deps.player.playTrack).toHaveBeenCalledTimes(2);
    view.unmount();
  });

  it('counts every Tab pressed faster than the screen redraws', async () => {
    const deps = dependencies();
    const view = render(
      <SearchScreen
        search={deps.search}
        player={deps.player}
        catalog={deps.catalog}
        library={deps.library}
        auth={deps.auth}
        onBack={vi.fn()}
        onExit={vi.fn()}
      />,
    );
    view.stdin.write('n');
    await vi.waitFor(() => expect(view.lastFrame()).toContain('Search: n▌'));

    for (let press = 0; press < 4; press += 1) view.stdin.write('\t');
    await vi.waitFor(() => expect(deps.search.searchShows).toHaveBeenCalledWith('n', 10, expect.any(AbortSignal)));
    await vi.waitFor(() => expect(view.lastFrame()).toContain('No podcasts found.'));
    view.unmount();
  });
});

