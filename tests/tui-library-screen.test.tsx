import { render } from 'ink-testing-library';
import { describe, expect, it, vi, type Mock } from 'vitest';

import type {
  Album,
  Artist,
  Audiobook,
  Episode,
  Playlist,
  RecentlyPlayedTrack,
  Show,
  Track,
} from '../src/services/models.js';
import type { Page, OffsetToken, RecentCursorToken } from '../src/services/pagination.js';
import type { LastRemovalStore } from '../src/storage/last-removal.js';
import {
  CATEGORY_SETTLE_MS,
  LibraryScreen,
  type LibrarySessionCache,
  type LibraryPlayer,
  type TuiLibraryAuth,
  type TuiLikedLibrary,
  type TuiPlaylistLibrary,
  type TuiRecentLibrary,
  type TuiSpokenCatalog,
} from '../src/tui/library-screen.js';
import type { DeviceRequest } from '../src/tui/device-request.js';
import { DeviceChoiceRequiredError } from '../src/utils/errors.js';

const track: Track = {
  id: 'track-1',
  uri: 'spotify:track:track-1',
  name: 'Numb',
  artists: ['Linkin Park'],
  album: 'Meteora',
  durationMs: 185_000,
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

interface Dependencies {
  playlists: TuiPlaylistLibrary;
  lastRemoval: LastRemovalStore;
  auth: TuiLibraryAuth;
  library: TuiLikedLibrary;
  recent: TuiRecentLibrary;
  catalog: TuiSpokenCatalog;
  player: LibraryPlayer;
  onDeviceNeeded?: Mock<(request: DeviceRequest) => void>;
  onBack: Mock<() => void>;
}

function dependencies(): Dependencies {
  return {
    playlists: {
      listPlaylistsPage: vi.fn().mockResolvedValue({ items: [playlist], nextToken: null }),
      getPlaylistItemsPage: vi.fn().mockResolvedValue({ items: [track], nextToken: null }),
      updatePlaylistDetails: vi.fn().mockResolvedValue(undefined),
      moveItem: vi.fn().mockResolvedValue(undefined),
      getItemAt: vi.fn(),
      removeItem: vi.fn().mockResolvedValue(undefined),
      restoreItem: vi.fn().mockResolvedValue(1),
    },
    auth: { getCurrentUser: vi.fn().mockResolvedValue({ id: 'user-1', displayName: 'Zenky' }) },
    library: {
      getLikedTracksPage: vi.fn().mockResolvedValue({
        items: [{ addedAt: '2026-09-05T00:00:00Z', track }],
        nextToken: null,
      }),
      getTopTracksPage: vi.fn().mockResolvedValue({ items: [track], nextToken: null }),
      getTopArtistsPage: vi.fn().mockResolvedValue({ items: [], nextToken: null }),
      getSavedAlbumsPage: vi.fn().mockResolvedValue({ items: [], nextToken: null }),
      getFollowedArtistsPage: vi.fn().mockResolvedValue({ items: [], nextToken: null }),
      getSavedShowsPage: vi.fn().mockResolvedValue({ items: [], nextToken: null }),
      getSavedEpisodesPage: vi.fn().mockResolvedValue({ items: [], nextToken: null }),
      getSavedAudiobooksPage: vi.fn().mockResolvedValue({ items: [], nextToken: null }),
      toggleSaved: vi.fn().mockResolvedValue(true),
    },
    recent: {
      getRecentlyPlayedPage: vi.fn().mockResolvedValue({
        items: [{ playedAt: '2026-09-04T00:00:00Z', track }],
        nextToken: null,
      }),
    },
    catalog: {
      getShowEpisodesPage: vi.fn().mockResolvedValue({ items: [], nextToken: null }),
      getAudiobookChaptersPage: vi.fn().mockResolvedValue({ items: [], nextToken: null }),
    },
    player: {
      playContext: vi.fn().mockResolvedValue(undefined),
      playTrack: vi.fn().mockResolvedValue(undefined),
      playEpisode: vi.fn().mockResolvedValue(undefined),
      confirmEpisodeStarted: vi.fn().mockResolvedValue(undefined),
    },
    lastRemoval: {
      read: vi.fn().mockResolvedValue(null),
      write: vi.fn().mockResolvedValue(undefined),
      clear: vi.fn().mockResolvedValue(undefined),
    },
    onBack: vi.fn(),
  };
}

function renderLibrary(deps: Dependencies) {
  return render(
    <LibraryScreen
      playlists={deps.playlists}
      lastRemoval={deps.lastRemoval}
      auth={deps.auth}
      library={deps.library}
      recent={deps.recent}
      catalog={deps.catalog}
      player={deps.player}
      {...(deps.onDeviceNeeded ? { onDeviceNeeded: deps.onDeviceNeeded } : {})}
      onBack={deps.onBack}
    />,
  );
}

async function openLiked(view: ReturnType<typeof renderLibrary>): Promise<void> {
  view.stdin.write('\t');
  await vi.waitFor(() => expect(view.lastFrame()).toContain('No albums found.'));
  view.stdin.write('\t');
  await vi.waitFor(() => expect(view.lastFrame()).toContain('No artists found.'));
  view.stdin.write('\t');
}

/** From Playlists, goes left (wrapping) to the category `steps` places before it. */
async function leftFromPlaylists(view: ReturnType<typeof renderLibrary>, steps: number): Promise<void> {
  for (let step = 0; step < steps; step += 1) view.stdin.write('\u001B[D');
}

describe('LibraryScreen', () => {
  it('loads categories lazily and plays liked and recent tracks', async () => {
    const deps = dependencies();
    const view = renderLibrary(deps);

    await vi.waitFor(() => expect(view.lastFrame()).toContain('Workout — Zenky · 2 tracks'));
    expect(deps.playlists.listPlaylistsPage).toHaveBeenCalledWith(
      undefined,
      20,
      expect.any(AbortSignal),
    );
    expect(deps.library.getLikedTracksPage).not.toHaveBeenCalled();
    expect(deps.recent.getRecentlyPlayedPage).not.toHaveBeenCalled();

    await openLiked(view);
    await vi.waitFor(() => expect(view.lastFrame()).toContain('liked 2026-09-05T00:00:00Z'));
    expect(deps.library.getLikedTracksPage).toHaveBeenCalledWith(
      undefined,
      20,
      expect.any(AbortSignal),
    );
    view.stdin.write('\r');
    await vi.waitFor(() =>
      expect(deps.player.playTrack).toHaveBeenCalledWith(track.uri, expect.any(AbortSignal)),
    );
    await vi.waitFor(() => expect(view.lastFrame()).toContain('▶ Playing Numb'));

    view.stdin.write('\t');
    await vi.waitFor(() => expect(view.lastFrame()).toContain('played 2026-09-04T00:00:00Z'));
    expect(deps.recent.getRecentlyPlayedPage).toHaveBeenCalledWith(
      undefined,
      20,
      expect.any(AbortSignal),
    );
    view.unmount();
  });

  it('uses next tokens and restores visited pages from the session cache', async () => {
    const deps = dependencies();
    const secondPlaylist = { ...playlist, id: 'playlist-2', name: 'Focus' };
    vi.mocked(deps.playlists.listPlaylistsPage)
      .mockResolvedValueOnce({ items: [playlist], nextToken: { offset: 20 } })
      .mockResolvedValueOnce({ items: [secondPlaylist], nextToken: null });
    const view = renderLibrary(deps);

    await vi.waitFor(() => expect(view.lastFrame()).toContain('Workout'));
    view.stdin.write('n');
    await vi.waitFor(() => expect(view.lastFrame()).toContain('Focus'));
    expect(deps.playlists.listPlaylistsPage).toHaveBeenNthCalledWith(
      2,
      { offset: 20 },
      20,
      expect.any(AbortSignal),
    );

    view.stdin.write('p');
    await vi.waitFor(() => expect(view.lastFrame()).toContain('Workout'));
    view.stdin.write('n');
    await vi.waitFor(() => expect(view.lastFrame()).toContain('Focus'));
    expect(deps.playlists.listPlaylistsPage).toHaveBeenCalledTimes(2);
    view.unmount();
  });

  it('browses playlist tracks lazily, plays a selected track, and backs out one level at a time', async () => {
    const deps = dependencies();
    const secondTrack = { ...track, id: 'track-2', uri: 'spotify:track:track-2', name: 'Faint' };
    vi.mocked(deps.playlists.getPlaylistItemsPage)
      .mockResolvedValueOnce({ items: [track], nextToken: { offset: 50 } })
      .mockResolvedValueOnce({ items: [secondTrack], nextToken: null });
    const view = renderLibrary(deps);

    await vi.waitFor(() => expect(view.lastFrame()).toContain('Workout'));
    view.stdin.write('\r');
    await vi.waitFor(() => expect(view.lastFrame()).toContain('Playlist tracks'));
    expect(deps.playlists.getPlaylistItemsPage).toHaveBeenCalledWith(
      playlist.id,
      undefined,
      50,
      expect.any(AbortSignal),
    );

    view.stdin.write('n');
    await vi.waitFor(() => expect(view.lastFrame()).toContain('Faint — Linkin Park'));
    expect(deps.playlists.getPlaylistItemsPage).toHaveBeenNthCalledWith(
      2,
      playlist.id,
      { offset: 50 },
      50,
      expect.any(AbortSignal),
    );
    view.stdin.write('\r');
    await vi.waitFor(() =>
      expect(deps.player.playTrack).toHaveBeenCalledWith(secondTrack.uri, expect.any(AbortSignal)),
    );

    view.stdin.write('\u001B');
    await vi.waitFor(() => expect(view.lastFrame()).toContain('Playlists  Albums  Artists  Liked  Recent  Top tracks  Top artists  Podcasts  Episodes  Audiobooks'));
    expect(deps.onBack).not.toHaveBeenCalled();
    view.stdin.write('\u001B');
    await vi.waitFor(() => expect(deps.onBack).toHaveBeenCalledOnce());
    view.unmount();
  });

  it('edits the details of a playlist owned by the current user', async () => {
    const deps = dependencies();
    const view = renderLibrary(deps);

    await vi.waitFor(() => expect(view.lastFrame()).toContain('Workout'));
    view.stdin.write('\r');
    await vi.waitFor(() => expect(view.lastFrame()).toContain('Playlist tracks'));
    view.stdin.write('e');
    await vi.waitFor(() => expect(view.lastFrame()).toContain('Edit playlist'));
    view.stdin.write('n');
    await vi.waitFor(() => expect(view.lastFrame()).toContain('New playlist name: Workout'));
    for (let index = 0; index < ' 2026'.length; index += 1) view.stdin.write(' 2026'[index] ?? '');
    view.stdin.write('\r');

    await vi.waitFor(() =>
      expect(deps.playlists.updatePlaylistDetails).toHaveBeenCalledWith(
        playlist.id,
        { name: 'Workout 2026' },
        expect.any(AbortSignal),
      ),
    );
    await vi.waitFor(() => expect(view.lastFrame()).toContain('✓ Playlist updated.'));
    expect(view.lastFrame()).toContain('Workout 2026');
    view.unmount();
  });

  it('shows pasted control characters in a playlist name as spaces', async () => {
    const deps = dependencies();
    const view = renderLibrary(deps);

    await vi.waitFor(() => expect(view.lastFrame()).toContain('Workout'));
    view.stdin.write('\r');
    await vi.waitFor(() => expect(view.lastFrame()).toContain('Playlist tracks'));
    view.stdin.write('e');
    await vi.waitFor(() => expect(view.lastFrame()).toContain('Edit playlist'));
    view.stdin.write('n');
    await vi.waitFor(() => expect(view.lastFrame()).toContain('New playlist name: Workout'));
    view.stdin.write(' A\u0007B ');

    await vi.waitFor(() => expect(view.lastFrame()).toContain('New playlist name: Workout A B'));
    expect(view.lastFrame()).not.toContain('\u0007');
    view.unmount();
  });

  it('aborts a pending playlist save on Escape and ignores its late result', async () => {
    const deps = dependencies();
    let finishSave!: () => void;
    vi.mocked(deps.playlists.updatePlaylistDetails).mockImplementation(() =>
      new Promise<void>((resolve) => { finishSave = resolve; }),
    );
    const view = renderLibrary(deps);
    await vi.waitFor(() => expect(view.lastFrame()).toContain('Workout'));
    view.stdin.write('\r');
    await vi.waitFor(() => expect(view.lastFrame()).toContain('Playlist tracks'));
    view.stdin.write('e');
    await vi.waitFor(() => expect(view.lastFrame()).toContain('Edit playlist'));
    view.stdin.write('n');
    await vi.waitFor(() => expect(view.lastFrame()).toContain('New playlist name: Workout'));
    view.stdin.write(' changed');
    view.stdin.write('\r');
    await vi.waitFor(() => expect(deps.playlists.updatePlaylistDetails).toHaveBeenCalledOnce());
    const signal = vi.mocked(deps.playlists.updatePlaylistDetails).mock.calls[0]?.[2];
    view.stdin.write('\u001b');
    await vi.waitFor(() => expect(signal?.aborted).toBe(true));
    expect(view.lastFrame()).not.toContain('New playlist name:');
    finishSave();
    view.stdin.write('e');
    await vi.waitFor(() => expect(view.lastFrame()).toContain('Edit playlist'));
    expect(view.lastFrame()).not.toContain('✓ Playlist updated.');
    expect(view.lastFrame()).not.toContain('Workout changed');
    view.unmount();
  });

  describe('removing a playlist track', () => {
    const other: Track = { ...track, id: 'track-2', uri: 'spotify:track:track-2', name: 'Faint' };

    async function openSecondPage(deps: Dependencies) {
      vi.mocked(deps.playlists.getPlaylistItemsPage).mockImplementation(async (_id, token) =>
        token
          ? { items: [track, other], nextToken: null }
          : { items: [track], nextToken: { offset: 50 } },
      );
      const view = renderLibrary(deps);
      await vi.waitFor(() => expect(view.lastFrame()).toContain('Workout'));
      view.stdin.write('\r');
      await vi.waitFor(() => expect(view.lastFrame()).toContain('n next'));
      view.stdin.write('n');
      await vi.waitFor(() => expect(view.lastFrame()).toContain('Page 2'));
      await vi.waitFor(() => expect(view.lastFrame()).toContain('Faint'));
      view.stdin.write('\u001b[B');
      await vi.waitFor(() => expect(view.lastFrame()).toContain('› Faint'));
      view.stdin.write('e');
      await vi.waitFor(() => expect(view.lastFrame()).toContain('[r] Remove selected track'));
      view.stdin.write('r');
      await vi.waitFor(() => expect(view.lastFrame()).toContain('Every copy of this track is removed. [y/N]'));
      return view;
    }

    it('removes the selected track, stays on the same page, and confirms', async () => {
      const deps = dependencies();
      const target = { playlistId: 'playlist-1', position: 52, track: other };
      vi.mocked(deps.playlists.getItemAt).mockResolvedValue(target);
      const view = await openSecondPage(deps);
      vi.mocked(deps.playlists.getPlaylistItemsPage).mockImplementation(async (_id, token) =>
        token ? { items: [track], nextToken: null } : { items: [track], nextToken: { offset: 50 } },
      );

      view.stdin.write('y');

      await vi.waitFor(() => expect(view.lastFrame()).toContain('✓ Removed Faint'));
      expect(deps.playlists.getItemAt).toHaveBeenCalledWith('playlist-1', 52, expect.any(AbortSignal));
      expect(deps.playlists.removeItem).toHaveBeenCalledWith(target, expect.any(AbortSignal));
      await vi.waitFor(() => {
        expect(view.lastFrame()).toContain('Page 2');
        expect(view.lastFrame()).toContain('› Numb');
        expect(view.lastFrame()).not.toContain('  Faint');
      });
      view.unmount();
    });

    it('records the removal and tells the user how to undo it', async () => {
      const deps = dependencies();
      vi.mocked(deps.playlists.getItemAt).mockResolvedValue({ playlistId: 'playlist-1', position: 52, track: other });
      const view = await openSecondPage(deps);

      view.stdin.write('y');

      await vi.waitFor(() => expect(view.lastFrame()).toContain('Press u to undo.'));
      expect(deps.lastRemoval.write).toHaveBeenCalledWith(
        expect.objectContaining({
          playlistId: 'playlist-1',
          playlistName: 'Workout',
          position: 52,
          track: { uri: 'spotify:track:track-2', name: 'Faint', artists: track.artists },
        }),
      );
      view.unmount();
    });

    describe('undoing', () => {
      const removal = {
        version: 1 as const,
        playlistId: 'playlist-1',
        playlistName: 'Workout',
        position: 2,
        track: { uri: 'spotify:track:track-2', name: 'Faint', artists: ['Linkin Park'] },
        removedAt: 1_000,
      };

      async function openPlaylist(deps: Dependencies) {
        const view = renderLibrary(deps);
        await vi.waitFor(() => expect(view.lastFrame()).toContain('Workout'));
        view.stdin.write('\r');
        await vi.waitFor(() => expect(view.lastFrame()).toContain('Numb'));
        return view;
      }

      it('puts the track back when it came from this playlist', async () => {
        const deps = dependencies();
        vi.mocked(deps.lastRemoval.read).mockResolvedValue(removal);
        vi.mocked(deps.playlists.restoreItem).mockResolvedValue(2);
        const view = await openPlaylist(deps);

        view.stdin.write('u');

        await vi.waitFor(() => expect(view.lastFrame()).toContain('✓ Put back Faint — Linkin Park at position 2.'));
        expect(deps.playlists.restoreItem).toHaveBeenCalledWith(removal, expect.any(AbortSignal));
        expect(deps.lastRemoval.clear).toHaveBeenCalled();
        view.unmount();
      });

      it('warns and changes nothing when the removal came from another playlist', async () => {
        const deps = dependencies();
        vi.mocked(deps.lastRemoval.read).mockResolvedValue({ ...removal, playlistId: 'playlist-9' });
        const view = await openPlaylist(deps);

        view.stdin.write('u');

        await vi.waitFor(() => expect(view.lastFrame()).toContain('Nothing to undo in this playlist.'));
        expect(deps.playlists.restoreItem).not.toHaveBeenCalled();
        expect(deps.lastRemoval.clear).not.toHaveBeenCalled();
        view.unmount();
      });

      it('treats u as filter text while filtering', async () => {
        const deps = dependencies();
        vi.mocked(deps.lastRemoval.read).mockResolvedValue(removal);
        const view = await openPlaylist(deps);

        view.stdin.write('/');
        await vi.waitFor(() => expect(view.lastFrame()).toContain('Filter'));
        view.stdin.write('u');
        await vi.waitFor(() => expect(view.lastFrame()).toContain('u'));

        expect(deps.playlists.restoreItem).not.toHaveBeenCalled();
        view.unmount();
      });
    });

    it('cancels without calling Spotify', async () => {
      const deps = dependencies();
      const view = await openSecondPage(deps);

      view.stdin.write('n');

      await vi.waitFor(() => expect(view.lastFrame()).not.toContain('[y/N]'));
      expect(deps.playlists.getItemAt).not.toHaveBeenCalled();
      expect(deps.playlists.removeItem).not.toHaveBeenCalled();
      view.unmount();
    });

    it('refuses to delete when the playlist changed under the selection', async () => {
      const deps = dependencies();
      vi.mocked(deps.playlists.getItemAt).mockResolvedValue({
        playlistId: 'playlist-1',
        position: 52,
        track,
      });
      const view = await openSecondPage(deps);
      const loadsBefore = vi.mocked(deps.playlists.getPlaylistItemsPage).mock.calls.length;

      view.stdin.write('y');

      await vi.waitFor(() => expect(view.lastFrame()).toContain('The playlist changed'));
      expect(deps.playlists.removeItem).not.toHaveBeenCalled();
      await vi.waitFor(() =>
        expect(vi.mocked(deps.playlists.getPlaylistItemsPage).mock.calls.length).toBeGreaterThan(loadsBefore),
      );
      await vi.waitFor(() => expect(view.lastFrame()).toContain('Page 2'));
      view.unmount();
    });
  });

  it('aborts playback when leaving a cached library page', async () => {
    const deps = dependencies();
    const view = renderLibrary(deps);
    await vi.waitFor(() => expect(view.lastFrame()).toContain('Workout'));
    view.stdin.write('\r');
    await vi.waitFor(() => expect(view.lastFrame()).toContain('Playlist tracks'));
    view.stdin.write('\u001b');
    await vi.waitFor(() => expect(view.lastFrame()).not.toContain('Playlist tracks'));
    view.stdin.write('\r');
    await vi.waitFor(() => expect(view.lastFrame()).toContain('Playlist tracks'));
    let playbackSignal: AbortSignal | undefined;
    vi.mocked(deps.player.playTrack).mockImplementation((_uri, signal) => {
      playbackSignal = signal;
      return new Promise<void>((resolve) => {
        signal?.addEventListener('abort', () => resolve(), { once: true });
      });
    });
    view.stdin.write('\r');
    await vi.waitFor(() => expect(playbackSignal).toBeInstanceOf(AbortSignal));
    view.unmount();
    await vi.waitFor(() => expect(playbackSignal?.aborted).toBe(true));
    expect(deps.playlists.getPlaylistItemsPage).toHaveBeenCalledOnce();
  });

  it('does not move a track after cancelling pending ownership verification', async () => {
    const deps = dependencies();
    const view = renderLibrary(deps);
    await vi.waitFor(() => expect(view.lastFrame()).toContain('Workout'));
    view.stdin.write('\r');
    await vi.waitFor(() => expect(view.lastFrame()).toContain('Playlist tracks'));
    view.stdin.write('e');
    await vi.waitFor(() => expect(view.lastFrame()).toContain('Edit playlist'));
    let finishOwnership!: (user: { id: string; displayName: string }) => void;
    vi.mocked(deps.auth.getCurrentUser).mockImplementation(() =>
      new Promise((resolve) => { finishOwnership = resolve; }),
    );
    view.stdin.write('m');
    await vi.waitFor(() => expect(view.lastFrame()).toContain('Enter move'));
    view.stdin.write('2');
    view.stdin.write('\r');
    await vi.waitFor(() => expect(finishOwnership).toBeTypeOf('function'));
    view.stdin.write('\u001b');
    await vi.waitFor(() => expect(view.lastFrame()).not.toContain('Enter move'));
    finishOwnership({ id: 'user-1', displayName: 'Zenky' });
    await new Promise((resolve) => setImmediate(resolve));
    expect(deps.playlists.moveItem).not.toHaveBeenCalled();
    view.unmount();
  });

  it('does not reopen the edit menu after backing out of pending ownership verification', async () => {
    const deps = dependencies();
    let finishOwnership!: (user: { id: string; displayName: string }) => void;
    vi.mocked(deps.auth.getCurrentUser).mockImplementation(() =>
      new Promise((resolve) => { finishOwnership = resolve; }),
    );
    const view = renderLibrary(deps);
    await vi.waitFor(() => expect(view.lastFrame()).toContain('Workout'));
    view.stdin.write('\r');
    await vi.waitFor(() => expect(view.lastFrame()).toContain('Playlist tracks'));
    view.stdin.write('e');
    await vi.waitFor(() => expect(finishOwnership).toBeTypeOf('function'));
    view.stdin.write('\u001b');
    await vi.waitFor(() => expect(view.lastFrame()).not.toContain('Playlist tracks'));
    finishOwnership({ id: 'user-1', displayName: 'Zenky' });
    await new Promise((resolve) => setImmediate(resolve));
    expect(view.lastFrame()).not.toContain('Edit playlist');
    view.unmount();
  });

  it('does not offer edit access for a playlist owned by someone else', async () => {
    const deps = dependencies();
    vi.mocked(deps.playlists.listPlaylistsPage).mockResolvedValue({
      items: [{ ...playlist, ownerId: 'another-user' }],
      nextToken: null,
    });
    const view = renderLibrary(deps);

    await vi.waitFor(() => expect(view.lastFrame()).toContain('Workout'));
    view.stdin.write('\r');
    await vi.waitFor(() => expect(view.lastFrame()).toContain('Playlist tracks'));
    view.stdin.write('e');

    await vi.waitFor(() => expect(view.lastFrame()).toContain('You can edit only playlists you own.'));
    expect(deps.playlists.updatePlaylistDetails).not.toHaveBeenCalled();
    view.unmount();
  });

  it('keeps page failures terminal-safe and retryable', async () => {
    const deps = dependencies();
    vi.mocked(deps.playlists.listPlaylistsPage)
      .mockRejectedValueOnce(new Error('Temporary\nfailure\u001B[31m'))
      .mockResolvedValueOnce({ items: [playlist], nextToken: null });
    const view = renderLibrary(deps);

    await vi.waitFor(() => expect(view.lastFrame()).toContain('Temporary failure'));
    expect(view.lastFrame()).not.toContain('\u001B[31m');
    expect(view.lastFrame()).toContain('Press r or Enter to retry.');
    view.stdin.write('r');

    await vi.waitFor(() => expect(view.lastFrame()).toContain('Workout — Zenky'));
    expect(deps.playlists.listPlaylistsPage).toHaveBeenCalledTimes(2);
    view.unmount();
  });

  it('ignores a playlist page that resolves after Back', async () => {
    const deps = dependencies();
    let resolveTracks: ((page: Page<Track, OffsetToken>) => void) | undefined;
    vi.mocked(deps.playlists.getPlaylistItemsPage).mockImplementation(
      async () => new Promise((resolve) => { resolveTracks = resolve; }),
    );
    const view = renderLibrary(deps);

    await vi.waitFor(() => expect(view.lastFrame()).toContain('Workout'));
    view.stdin.write('\r');
    await vi.waitFor(() => expect(view.lastFrame()).toContain('Loading playlist tracks'));
    view.stdin.write('\u001B');
    await vi.waitFor(() => expect(view.lastFrame()).toContain('Workout — Zenky'));

    resolveTracks?.({ items: [{ ...track, name: 'Late result' }], nextToken: null });
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(view.lastFrame()).not.toContain('Late result');
    expect(deps.onBack).not.toHaveBeenCalled();
    view.unmount();
  });

  it('aborts active playback when unmounted', async () => {
    const deps = dependencies();
    let playbackSignal: AbortSignal | undefined;
    vi.mocked(deps.player.playTrack).mockImplementation(
      async (_uri, signal) => new Promise((resolve) => {
        playbackSignal = signal;
        signal?.addEventListener('abort', () => resolve(), { once: true });
      }),
    );
    const view = renderLibrary(deps);

    await vi.waitFor(() => expect(view.lastFrame()).toContain('Workout'));
    await openLiked(view);
    await vi.waitFor(() => expect(view.lastFrame()).toContain('liked 2026'));
    view.stdin.write('\r');
    await vi.waitFor(() => expect(playbackSignal).toBeInstanceOf(AbortSignal));

    view.unmount();
    expect(playbackSignal?.aborted).toBe(true);
  });

  it('passes recent cursor tokens without translating them', async () => {
    const deps = dependencies();
    const cursor: RecentCursorToken = { before: 1234 };
    const first: RecentlyPlayedTrack = { playedAt: 'first', track };
    const second: RecentlyPlayedTrack = { playedAt: 'second', track: { ...track, id: 'track-2' } };
    vi.mocked(deps.recent.getRecentlyPlayedPage)
      .mockResolvedValueOnce({ items: [first], nextToken: cursor })
      .mockResolvedValueOnce({ items: [second], nextToken: null });
    const view = renderLibrary(deps);

    await vi.waitFor(() => expect(view.lastFrame()).toContain('Workout'));
    await openLiked(view);
    await vi.waitFor(() => expect(view.lastFrame()).toContain('liked 2026'));
    view.stdin.write('\t');
    await vi.waitFor(() => expect(view.lastFrame()).toContain('played first'));
    view.stdin.write('n');

    await vi.waitFor(() => expect(view.lastFrame()).toContain('played second'));
    expect(deps.recent.getRecentlyPlayedPage).toHaveBeenNthCalledWith(
      2,
      cursor,
      20,
      expect.any(AbortSignal),
    );
    view.unmount();
  });

  describe('albums, followed artists, and saving from the Library', () => {
    const album: Album = {
      id: 'album-1',
      uri: 'spotify:album:album-1',
      name: 'Meteora',
      artists: ['Linkin Park'],
      totalTracks: 13,
    };
    const artist: Artist = { id: 'artist-1', uri: 'spotify:artist:artist-1', name: 'Linkin Park' };
    const savedAlbums = { items: [{ addedAt: '2026-09-01T00:00:00Z', album }], nextToken: null };
    const emptyCacheEntry = () => ({ pages: [{ rows: [], nextToken: null }], index: 0 });

    async function tabThrough(view: ReturnType<typeof renderLibrary>, frames: string[]) {
      for (const frame of frames) {
        view.stdin.write('\t');
        await vi.waitFor(() => expect(view.lastFrame()).toContain(frame));
      }
    }

    it('lists saved albums and plays the selected album', async () => {
      const deps = dependencies();
      vi.mocked(deps.library.getSavedAlbumsPage).mockResolvedValue(savedAlbums);
      const view = renderLibrary(deps);
      await vi.waitFor(() => expect(view.lastFrame()).toContain('Workout'));

      await tabThrough(view, ['Meteora — Linkin Park · saved 2026-09-01T00:00:00Z']);
      expect(deps.library.getSavedAlbumsPage).toHaveBeenCalledWith(undefined, 20, expect.any(AbortSignal));
      view.stdin.write('\r');

      await vi.waitFor(() =>
        expect(deps.player.playContext).toHaveBeenCalledWith(album.uri, expect.any(AbortSignal)),
      );
      await vi.waitFor(() => expect(view.lastFrame()).toContain('▶ Playing Meteora'));
      view.unmount();
    });

    it('pages followed artists with the cursor from the previous page and plays one', async () => {
      const deps = dependencies();
      const second: Artist = { id: 'artist-2', uri: 'spotify:artist:artist-2', name: 'Deftones' };
      vi.mocked(deps.library.getFollowedArtistsPage)
        .mockResolvedValueOnce({ items: [artist], nextToken: { after: 'artist-1' } })
        .mockResolvedValueOnce({ items: [second], nextToken: null });
      const view = renderLibrary(deps);
      await vi.waitFor(() => expect(view.lastFrame()).toContain('Workout'));

      await tabThrough(view, ['No albums found.', '› Linkin Park']);
      view.stdin.write('n');
      await vi.waitFor(() => expect(view.lastFrame()).toContain('› Deftones'));

      expect(deps.library.getFollowedArtistsPage).toHaveBeenNthCalledWith(
        2, { after: 'artist-1' }, 20, expect.any(AbortSignal),
      );
      view.stdin.write('\r');
      await vi.waitFor(() =>
        expect(deps.player.playContext).toHaveBeenCalledWith(second.uri, expect.any(AbortSignal)),
      );
      view.unmount();
    });

    it('removes the selected saved album with h and reloads the list without it', async () => {
      const deps = dependencies();
      vi.mocked(deps.library.getSavedAlbumsPage)
        .mockResolvedValueOnce(savedAlbums)
        .mockResolvedValueOnce({ items: [], nextToken: null });
      vi.mocked(deps.library.toggleSaved).mockResolvedValue(false);
      const view = renderLibrary(deps);
      await vi.waitFor(() => expect(view.lastFrame()).toContain('Workout'));
      await tabThrough(view, ['Meteora — Linkin Park']);

      view.stdin.write('h');

      await vi.waitFor(() => expect(view.lastFrame()).toContain('✓ Removed album Meteora'));
      expect(deps.library.toggleSaved).toHaveBeenCalledExactlyOnceWith(album.uri, expect.any(AbortSignal));
      await vi.waitFor(() => expect(view.lastFrame()).toContain('No albums found.'));
      expect(view.lastFrame()).not.toContain('Meteora — Linkin Park');
      view.unmount();
    });

    it('unfollows an artist from Top artists and drops the followed-artists cache', async () => {
      const deps = dependencies();
      vi.mocked(deps.library.getTopArtistsPage).mockResolvedValue({ items: [artist], nextToken: null });
      vi.mocked(deps.library.toggleSaved).mockResolvedValue(false);
      const cache: LibrarySessionCache = new Map([
        ['artists', emptyCacheEntry()],
        ['albums', emptyCacheEntry()],
      ]);
      const view = render(<LibraryScreen {...deps} sessionCache={cache} />);
      await vi.waitFor(() => expect(view.lastFrame()).toContain('Workout'));
      vi.mocked(deps.library.getTopTracksPage).mockResolvedValue({ items: [], nextToken: null });
      await tabThrough(view, [
        'No albums found.', 'No artists found.', 'liked 2026', 'played 2026', 'No top tracks found.', '› Linkin Park',
      ]);

      view.stdin.write('h');

      await vi.waitFor(() => expect(view.lastFrame()).toContain('✓ Unfollowed artist Linkin Park'));
      expect(deps.library.toggleSaved).toHaveBeenCalledExactlyOnceWith(artist.uri, expect.any(AbortSignal));
      expect(cache.has('artists')).toBe(false);
      expect(cache.has('albums')).toBe(true);
      view.unmount();
    });

    it('unlikes the selected liked track with h', async () => {
      const deps = dependencies();
      vi.mocked(deps.library.toggleSaved).mockResolvedValue(false);
      const view = renderLibrary(deps);
      await vi.waitFor(() => expect(view.lastFrame()).toContain('Workout'));
      await openLiked(view);
      await vi.waitFor(() => expect(view.lastFrame()).toContain('liked 2026'));

      view.stdin.write('h');

      await vi.waitFor(() => expect(view.lastFrame()).toContain('✓ Unliked track Numb — Linkin Park'));
      expect(deps.library.toggleSaved).toHaveBeenCalledExactlyOnceWith(track.uri, expect.any(AbortSignal));
      await vi.waitFor(() => expect(deps.library.getLikedTracksPage).toHaveBeenCalledTimes(2));
      view.unmount();
    });

    it('refuses to unfollow a playlist the user owns and keeps the list on screen', async () => {
      const deps = dependencies();
      const view = renderLibrary(deps);
      await vi.waitFor(() => expect(view.lastFrame()).toContain('Workout — Zenky · 2 tracks'));

      view.stdin.write('h');

      await vi.waitFor(() => expect(view.lastFrame()).toContain('You own Workout.'));
      expect(view.lastFrame()).toContain('meteora does not unfollow playlists you own');
      expect(view.lastFrame()).toContain('Workout — Zenky · 2 tracks');
      expect(deps.library.toggleSaved).not.toHaveBeenCalled();
      expect(deps.playlists.listPlaylistsPage).toHaveBeenCalledOnce();
      view.unmount();
    });

    it('unfollows a playlist owned by someone else and refreshes the playlists list', async () => {
      const deps = dependencies();
      const followed = { ...playlist, ownerId: 'someone-else' };
      vi.mocked(deps.playlists.listPlaylistsPage)
        .mockResolvedValueOnce({ items: [followed], nextToken: null })
        .mockResolvedValueOnce({ items: [], nextToken: null });
      vi.mocked(deps.library.toggleSaved).mockResolvedValue(false);
      const view = renderLibrary(deps);
      await vi.waitFor(() => expect(view.lastFrame()).toContain('Workout — Zenky · 2 tracks'));

      view.stdin.write('h');

      await vi.waitFor(() => expect(view.lastFrame()).toContain('✓ Unfollowed playlist Workout'));
      expect(deps.library.toggleSaved).toHaveBeenCalledExactlyOnceWith(
        followed.uri, expect.any(AbortSignal),
      );
      await vi.waitFor(() => expect(view.lastFrame()).toContain('No playlists found.'));
      view.unmount();
    });

    it('likes a track from a playlist and drops only the liked-tracks cache', async () => {
      const deps = dependencies();
      vi.mocked(deps.library.toggleSaved).mockResolvedValue(true);
      const cache: LibrarySessionCache = new Map([
        ['liked', emptyCacheEntry()],
        ['albums', emptyCacheEntry()],
      ]);
      const view = render(<LibraryScreen {...deps} sessionCache={cache} />);
      await vi.waitFor(() => expect(view.lastFrame()).toContain('Workout'));
      view.stdin.write('\r');
      await vi.waitFor(() => expect(view.lastFrame()).toContain('Numb — Linkin Park'));

      view.stdin.write('h');

      await vi.waitFor(() => expect(view.lastFrame()).toContain('✓ Liked track Numb — Linkin Park'));
      expect(deps.library.toggleSaved).toHaveBeenCalledExactlyOnceWith(track.uri, expect.any(AbortSignal));
      expect(cache.has('liked')).toBe(false);
      expect(cache.has('albums')).toBe(true);
      expect(deps.playlists.getPlaylistItemsPage).toHaveBeenCalledOnce();
      view.unmount();
    });

    it('shows a failed change and leaves the cache alone', async () => {
      const deps = dependencies();
      vi.mocked(deps.library.toggleSaved).mockRejectedValue(new Error('Insufficient client scope'));
      const cache: LibrarySessionCache = new Map();
      const view = render(<LibraryScreen {...deps} sessionCache={cache} />);
      await vi.waitFor(() => expect(view.lastFrame()).toContain('Workout'));
      view.stdin.write('\r');
      await vi.waitFor(() => expect(view.lastFrame()).toContain('Numb — Linkin Park'));
      cache.set('liked', emptyCacheEntry());

      view.stdin.write('h');

      await vi.waitFor(() =>
        expect(view.lastFrame()).toContain('Unable to update your library: Insufficient client scope'),
      );
      expect(cache.has('liked')).toBe(true);
      view.unmount();
    });

    it('types h into the playlist filter instead of changing the library', async () => {
      const deps = dependencies();
      const view = renderLibrary(deps);
      await vi.waitFor(() => expect(view.lastFrame()).toContain('Workout'));
      view.stdin.write('\r');
      await vi.waitFor(() => expect(view.lastFrame()).toContain('Numb — Linkin Park'));
      view.stdin.write('/');
      await vi.waitFor(() => expect(view.lastFrame()).toContain('Filter:'));

      view.stdin.write('h');

      await vi.waitFor(() => expect(view.lastFrame()).toContain('Filter: h'));
      expect(deps.library.toggleSaved).not.toHaveBeenCalled();
      view.unmount();
    });

    it('types h into a playlist edit field instead of changing the library', async () => {
      const deps = dependencies();
      const view = renderLibrary(deps);
      await vi.waitFor(() => expect(view.lastFrame()).toContain('Workout'));
      view.stdin.write('\r');
      await vi.waitFor(() => expect(view.lastFrame()).toContain('Numb — Linkin Park'));
      view.stdin.write('e');
      await vi.waitFor(() => expect(view.lastFrame()).toContain('Edit playlist'));

      view.stdin.write('h');
      view.stdin.write('n');
      await vi.waitFor(() => expect(view.lastFrame()).toContain('New playlist name: Workout'));
      view.stdin.write('h');

      await vi.waitFor(() => expect(view.lastFrame()).toContain('New playlist name: Workouth'));
      expect(deps.library.toggleSaved).not.toHaveBeenCalled();
      view.unmount();
    });
  });

  it('loads a category at once when the listener switches after a pause', async () => {
    const deps = dependencies();
    const view = renderLibrary(deps);
    await vi.waitFor(() => expect(view.lastFrame()).toContain('Workout'));
    await new Promise((resolve) => setTimeout(resolve, CATEGORY_SETTLE_MS));

    // With setTimeout frozen, the load can only happen if it did not wait for the burst debounce.
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    try {
      view.stdin.write('\t');
      for (let turn = 0; turn < 100 && !vi.mocked(deps.library.getSavedAlbumsPage).mock.calls.length; turn += 1) {
        await new Promise((resolve) => setImmediate(resolve));
      }
      expect(deps.library.getSavedAlbumsPage).toHaveBeenCalledOnce();
    } finally {
      vi.useRealTimers();
      view.unmount();
    }
  });

  it('sends no request for the categories a burst of Tabs passes, and loads where it stops', async () => {
    const deps = dependencies();
    const view = renderLibrary(deps);
    await vi.waitFor(() => expect(view.lastFrame()).toContain('Workout'));
    await new Promise((resolve) => setTimeout(resolve, CATEGORY_SETTLE_MS));

    for (let press = 0; press < 4; press += 1) view.stdin.write('\t');
    await vi.waitFor(() => expect(view.lastFrame()).toContain('played 2026'));

    expect(deps.library.getSavedAlbumsPage).not.toHaveBeenCalled();
    expect(deps.library.getFollowedArtistsPage).not.toHaveBeenCalled();
    expect(deps.library.getLikedTracksPage).not.toHaveBeenCalled();
    expect(deps.recent.getRecentlyPlayedPage).toHaveBeenCalledOnce();
    view.unmount();
  });

  it('moves on from a category whose request is in flight and cancels that request', async () => {
    const deps = dependencies();
    let albumsSignal: AbortSignal | undefined;
    vi.mocked(deps.library.getSavedAlbumsPage).mockImplementation((_token, _limit, signal) => {
      albumsSignal = signal;
      return new Promise(() => undefined);
    });
    const view = renderLibrary(deps);
    await vi.waitFor(() => expect(view.lastFrame()).toContain('Workout'));

    view.stdin.write('\t');
    await vi.waitFor(() => expect(deps.library.getSavedAlbumsPage).toHaveBeenCalledOnce());
    view.stdin.write('\t');
    await vi.waitFor(() => expect(view.lastFrame()).toContain('No artists found.'));
    expect(albumsSignal?.aborted).toBe(true);
    view.unmount();
  });

  it('hands playback that found no active device to Devices, with a retry that plays the same row', async () => {
    const deps = { ...dependencies(), onDeviceNeeded: vi.fn<(request: DeviceRequest) => void>() };
    vi.mocked(deps.player.playTrack).mockRejectedValueOnce(new DeviceChoiceRequiredError());
    const view = renderLibrary(deps);
    await vi.waitFor(() => expect(view.lastFrame()).toContain('Workout'));
    await openLiked(view);
    await vi.waitFor(() => expect(view.lastFrame()).toContain('liked 2026'));

    view.stdin.write('\r');
    await vi.waitFor(() => expect(deps.onDeviceNeeded).toHaveBeenCalledOnce());
    expect(view.lastFrame()).not.toContain('Unable to start playback');
    const request = deps.onDeviceNeeded.mock.calls[0]![0];
    expect(request.purpose).toBe('play Numb — Linkin Park');
    await expect(request.retry()).resolves.toBe('▶ Playing Numb — Linkin Park');
    expect(deps.player.playTrack).toHaveBeenCalledTimes(2);
    view.unmount();
  });

  describe('podcasts and audiobooks', () => {
    const show: Show = { id: 'show-1', uri: 'spotify:show:show-1', name: 'The Rest Is History', totalEpisodes: 746, hasVideo: false };
    const episode: Episode = {
      id: 'ep-727',
      uri: 'spotify:episode:ep-727',
      name: '727. Age of Extinction',
      show: show.name,
      showUri: show.uri,
      isAudiobookChapter: false,
      durationMs: 4_580_117,
      releaseDate: '2026-11-30',
      resumePoint: { positionMs: 600_000, fullyPlayed: false },
    };
    const book: Audiobook = {
      id: 'book-1', uri: 'spotify:show:book-1', name: 'The Alaskans', authors: ['Steven Rinella'], totalChapters: 14,
    };
    const chapter: Episode = {
      id: 'ch-2',
      uri: 'spotify:episode:ch-2',
      name: 'Chapter 1: Sourdoughs',
      show: book.name,
      showUri: book.uri,
      isAudiobookChapter: true,
      durationMs: 2_620_000,
    };


    it('opens a saved podcast, plays an episode where the listener stopped, and backs out to Podcasts', async () => {
      const deps = dependencies();
      vi.mocked(deps.library.getSavedShowsPage).mockResolvedValue({ items: [show], nextToken: null });
      vi.mocked(deps.catalog.getShowEpisodesPage).mockResolvedValue({ items: [episode], nextToken: null });
      const view = renderLibrary(deps);
      await vi.waitFor(() => expect(view.lastFrame()).toContain('Workout'));

      await leftFromPlaylists(view, 3);
      await vi.waitFor(() => expect(view.lastFrame()).toContain('› The Rest Is History · 746 episodes'));
      expect(view.lastFrame()).toContain('Enter open/play');
      view.stdin.write('\r');
      await vi.waitFor(() => expect(view.lastFrame()).toContain('Podcast episodes'));
      expect(deps.catalog.getShowEpisodesPage).toHaveBeenCalledWith(show, undefined, 20, expect.any(AbortSignal));
      expect(view.lastFrame()).toContain('› 727. Age of Extinction · 2026-11-30 · 1:16:20 · stopped at 10:00');

      view.stdin.write('\r');
      await vi.waitFor(() => expect(view.lastFrame()).toContain('▶ Playing 727. Age of Extinction — The Rest Is History'));
      expect(deps.player.playEpisode).toHaveBeenCalledWith(episode, expect.any(AbortSignal));

      view.stdin.write('\u001B');
      await vi.waitFor(() => expect(view.lastFrame()).toContain('› The Rest Is History · 746 episodes'));
      expect(deps.onBack).not.toHaveBeenCalled();
      view.unmount();
    });

    it('lists saved episodes with their show and plays the selected one', async () => {
      const deps = dependencies();
      vi.mocked(deps.library.getSavedEpisodesPage).mockResolvedValue({ items: [episode], nextToken: null });
      const view = renderLibrary(deps);
      await vi.waitFor(() => expect(view.lastFrame()).toContain('Workout'));

      await leftFromPlaylists(view, 2);
      await vi.waitFor(() => expect(view.lastFrame()).toContain('› 727. Age of Extinction — The Rest Is History'));
      view.stdin.write('\r');
      await vi.waitFor(() => expect(deps.player.playEpisode).toHaveBeenCalledWith(episode, expect.any(AbortSignal)));
      view.unmount();
    });

    it('opens a saved audiobook, and h on a chapter saves the audiobook', async () => {
      const deps = dependencies();
      vi.mocked(deps.library.getSavedAudiobooksPage).mockResolvedValue({ items: [book], nextToken: null });
      vi.mocked(deps.catalog.getAudiobookChaptersPage).mockResolvedValue({ items: [chapter], nextToken: null });
      vi.mocked(deps.library.toggleSaved).mockResolvedValue(false);
      const view = renderLibrary(deps);
      await vi.waitFor(() => expect(view.lastFrame()).toContain('Workout'));

      await leftFromPlaylists(view, 1);
      await vi.waitFor(() => expect(view.lastFrame()).toContain('› The Alaskans — Steven Rinella · 14 chapters'));
      view.stdin.write('\r');
      await vi.waitFor(() => expect(view.lastFrame()).toContain('Audiobook chapters'));
      expect(view.lastFrame()).toContain('› Chapter 1: Sourdoughs · 43:40');

      view.stdin.write('h');
      await vi.waitFor(() => expect(view.lastFrame()).toContain('✓ Removed audiobook The Alaskans'));
      expect(deps.library.toggleSaved).toHaveBeenCalledWith(book.uri, expect.any(AbortSignal));
      view.unmount();
    });
  });
});

