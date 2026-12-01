import { render } from 'ink-testing-library';
import { describe, expect, it, vi } from 'vitest';

import type { Album, Playlist, Track } from '../src/services/models.js';
import type { TuiSavedToggle, TuiToggleAuth } from '../src/tui/library-toggle.js';
import { SearchScreen, type SearchPlayer, type TuiSearch } from '../src/tui/search-screen.js';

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
    },
    player: {
      playTrack: vi.fn().mockResolvedValue(undefined),
      playContext: vi.fn().mockResolvedValue(undefined),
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
});
