import { describe, expect, it, vi } from 'vitest';

import { createProgram, LEGACY_COMMANDS, runCli } from '../src/app.js';
import type { AuthService } from '../src/services/auth.service.js';
import type { CatalogService } from '../src/services/catalog.service.js';
import type { DeviceService } from '../src/services/device.service.js';
import type { LibraryService } from '../src/services/library.service.js';
import type { LyricsService } from '../src/services/lyrics.service.js';
import type { Album, Artist, Audiobook, CurrentPlayback, Episode, Playlist, Show, Track } from '../src/services/models.js';
import type { PlayerService } from '../src/services/player.service.js';
import type { PlaylistService } from '../src/services/playlist.service.js';
import type { QueueService } from '../src/services/queue.service.js';
import type { RecentService } from '../src/services/recent.service.js';
import type { SearchService } from '../src/services/search.service.js';
import type { UpdateService } from '../src/services/update.service.js';
import { DEFAULT_CONFIG, type ConfigStore } from '../src/storage/config.js';
import type { PlaylistRemoval } from '../src/storage/last-removal.js';
import type { ProgressRunner } from '../src/ui/progress.js';
import type { PlaybackWatcher } from '../src/ui/watch.js';
import {
  AuthenticationRequiredError,
  ClientIdRequiredError,
  EpisodeNotStartedError,
} from '../src/utils/errors.js';
import { VERSION } from '../src/version.js';

const CLIENT_ID = '0123456789abcdef0123456789abcdef';

const track: Track = {
  id: '1',
  uri: 'spotify:track:1',
  name: 'Numb',
  artists: ['Linkin Park'],
  album: 'Meteora',
  durationMs: 185_000,
};

const album: Album = {
  id: 'album-1',
  uri: 'spotify:album:album-1',
  name: 'Meteora',
  artists: ['Linkin Park'],
  totalTracks: 13,
};

const artist: Artist = {
  id: 'artist-1',
  uri: 'spotify:artist:artist-1',
  name: 'Linkin Park',
};

const playlist: Playlist = {
  id: 'playlist-1',
  uri: 'spotify:playlist:playlist-1',
  name: 'Workout',
  description: 'Training tracks',
  ownerId: 'user-1',
  ownerName: 'Bruno',
  isPublic: false,
  totalTracks: 1,
};

function dependencies() {
  const messages: string[] = [];
  return {
    messages,
    auth: {
      login: vi.fn(),
      logout: vi.fn(),
      isAuthenticated: vi.fn(),
      getCurrentUser: vi.fn(),
      getAccessToken: vi.fn(),
    } as unknown as AuthService,
    catalog: {
      getAlbum: vi.fn(),
      getArtist: vi.fn(),
      getArtistAlbums: vi.fn(),
      getArtistAlbumsPage: vi.fn(),
      getShowEpisodesPage: vi.fn(),
      getShowEpisode: vi.fn(),
      getAudiobookChaptersPage: vi.fn(),
      getAudiobookChapter: vi.fn(),
      getAudiobookChapterToResume: vi.fn(),
    } as unknown as CatalogService,
    player: {
      playTrack: vi.fn(),
      playContext: vi.fn(),
      playEpisode: vi.fn(),
      confirmEpisodeStarted: vi.fn(),
      getShuffleState: vi.fn(),
      setShuffle: vi.fn(),
      getRepeatState: vi.fn(),
      setRepeat: vi.fn(),
      resume: vi.fn(),
      pause: vi.fn(),
      next: vi.fn(),
      previous: vi.fn(),
      getVolume: vi.fn(),
      setVolume: vi.fn(),
      changeVolume: vi.fn(),
      seek: vi.fn(),
      changePosition: vi.fn(),
      getCurrentPlayback: vi.fn(),
    } as unknown as PlayerService,
    search: {
      searchTracks: vi.fn(),
      searchAlbums: vi.fn(),
      searchArtists: vi.fn(),
      searchPlaylists: vi.fn(),
      searchShows: vi.fn(),
      searchEpisodes: vi.fn(),
      searchAudiobooks: vi.fn(),
    } as unknown as SearchService,
    playlist: {
      listPlaylists: vi.fn(),
      listPlaylistsPage: vi.fn(),
      getPlaylistByNumber: vi.fn(),
      getPlaylist: vi.fn(),
      getPlaylistItemsPage: vi.fn(),
      createPlaylist: vi.fn(),
      updatePlaylistDetails: vi.fn(),
      moveItem: vi.fn(),
      restoreItem: vi.fn(),
      getItemAt: vi.fn(),
      removeItem: vi.fn(),
      addItems: vi.fn(),
    } as unknown as PlaylistService,
    library: {
      getLikedTracks: vi.fn(),
      getLikedTracksPage: vi.fn(),
      getTopTracksPage: vi.fn(),
      getTopArtistsPage: vi.fn(),
      getSavedAlbumsPage: vi.fn(),
      getFollowedArtistsPage: vi.fn(),
      getSavedShowsPage: vi.fn(),
      getSavedEpisodesPage: vi.fn(),
      getSavedAudiobooksPage: vi.fn(),
      saveItem: vi.fn(),
      removeItem: vi.fn(),
      saveCurrentItem: vi.fn(),
      removeCurrentItem: vi.fn(),
    } as unknown as LibraryService,
    lyrics: {
      getLyrics: vi.fn(),
    } as unknown as LyricsService,
    recent: {
      getRecentlyPlayed: vi.fn(),
      getRecentlyPlayedPage: vi.fn(),
    } as unknown as RecentService,
    update: {
      checkForeground: vi.fn(),
      installLatest: vi.fn(),
    } as unknown as UpdateService,
    device: {
      getDevices: vi.fn(),
      findDevice: vi.fn(),
      transferPlayback: vi.fn(),
    } as unknown as DeviceService,
    queue: {
      getQueue: vi.fn(),
      addItem: vi.fn(),
    } as unknown as QueueService,
    config: {
      read: vi.fn().mockResolvedValue({ ...DEFAULT_CONFIG }),
      write: vi.fn(),
      path: '/tmp/spoti/config.json',
      set: vi.fn(),
      resetKey: vi.fn(),
      reset: vi.fn(),
    } as unknown as ConfigStore,
    output: { log: (message: string) => messages.push(message), error: vi.fn() },
    chooseTrack: vi.fn(),
    chooseAlbum: vi.fn(),
    chooseArtist: vi.fn(),
    choosePlaylist: vi.fn(),
    chooseShow: vi.fn(),
    chooseAudiobook: vi.fn(),
    chooseEpisode: vi.fn(),
    choosePageAction: vi.fn().mockResolvedValue({ type: 'cancel' }),
    chooseAlbumAction: vi.fn(),
    chooseArtistAction: vi.fn(),
    choosePlaylistAction: vi.fn(),
    requestSpotifyClientId: vi.fn(),
    environment: {} as NodeJS.ProcessEnv,
    confirmUpdate: vi.fn(),
    confirmPlaylistRemoval: vi.fn(),
    progress: vi.fn(async (_label: string, task: () => Promise<unknown>) => task()) as ProgressRunner,
    watchPlayback: vi.fn() as PlaybackWatcher,
    startTui: vi.fn().mockResolvedValue(undefined),
    openExternal: vi.fn().mockResolvedValue(undefined),
    isInteractive: false,
  };
}

function fakeLastRemoval(initial: PlaylistRemoval | null = null) {
  const fake = {
    stored: initial,
    read: vi.fn(async () => fake.stored),
    write: vi.fn(async (removal: PlaylistRemoval) => {
      fake.stored = removal;
    }),
    clear: vi.fn(async () => {
      fake.stored = null;
    }),
  };
  return fake;
}

async function run(args: string[], deps: ReturnType<typeof dependencies>): Promise<void> {
  await createProgram(deps).exitOverride().parseAsync(['node', 'spoti', ...args]);
}

describe('CLI application', () => {
  it('uses the package version', () => {
    expect(createProgram(dependencies()).version()).toBe(VERSION);
  });

  it('prints help for a bare command without opening the TUI', async () => {
    const deps = dependencies();
    deps.isInteractive = true;

    await run([], deps);

    expect(deps.startTui).not.toHaveBeenCalled();
  });

  it('opens the TUI only through the interactive command in a TTY', async () => {
    const deps = dependencies();

    await run(['interactive'], deps);
    expect(deps.startTui).not.toHaveBeenCalled();

    deps.isInteractive = true;
    vi.mocked(deps.auth.isAuthenticated).mockResolvedValue(true);
    await run(['i'], deps);
    expect(deps.startTui).toHaveBeenCalledOnce();
    expect(deps.auth.login).not.toHaveBeenCalled();
  });

  it('logs in before opening the TUI when there are no credentials', async () => {
    const deps = dependencies();
    deps.isInteractive = true;
    vi.mocked(deps.auth.isAuthenticated).mockResolvedValue(false);
    vi.mocked(deps.auth.login).mockResolvedValue({ id: 'user', displayName: 'Bruno' });

    await run(['i'], deps);

    expect(deps.messages).toEqual(['You are not logged in to Spotify yet.\n', '✓ Logged in as Bruno']);
    expect(deps.device.getDevices).not.toHaveBeenCalled();
    expect(deps.startTui).toHaveBeenCalledOnce();
  });

  it('does not open the TUI when login fails', async () => {
    const deps = dependencies();
    deps.isInteractive = true;
    vi.mocked(deps.auth.isAuthenticated).mockResolvedValue(false);
    vi.mocked(deps.auth.login).mockRejectedValue(new Error('timed out'));

    await expect(run(['i'], deps)).rejects.toThrow('timed out');
    expect(deps.startTui).not.toHaveBeenCalled();
  });

  it('reports unknown commands instead of excess root arguments', async () => {
    const deps = dependencies();

    await expect(run(['stop'], deps)).rejects.toThrow(
      'Unknown command "stop".\n\nRun: spoti --help',
    );
  });


  it('saves a provided or interactively entered Spotify client ID', async () => {
    const deps = dependencies();
    await run(['setup', CLIENT_ID], deps);
    expect(deps.config.set).toHaveBeenNthCalledWith(1, 'spotifyClientId', CLIENT_ID);
    expect(deps.messages).toEqual(['✓ Spotify client ID saved.', '\nNext: spoti login']);

    deps.requestSpotifyClientId.mockResolvedValue(` ${CLIENT_ID.toUpperCase()} `);
    await run(['setup'], deps);
    expect(deps.config.set).toHaveBeenNthCalledWith(2, 'spotifyClientId', CLIENT_ID.toUpperCase());
    expect(deps.messages.slice(-2)).toEqual(['✓ Spotify client ID saved.', '\nNext: spoti login']);
    expect(deps.auth.login).not.toHaveBeenCalled();
  });

  it('guides first-time setup with the dashboard link and exact redirect URI', async () => {
    const deps = dependencies();
    deps.isInteractive = true;
    deps.requestSpotifyClientId.mockImplementation(async (options) => {
      await options?.openDashboard?.();
      return CLIENT_ID;
    });
    vi.mocked(deps.auth.login).mockResolvedValue({ id: 'user', displayName: 'Bruno', product: 'premium' });
    vi.mocked(deps.device.getDevices).mockResolvedValue([]);

    await run(['setup'], deps);

    const guide = deps.messages[0];
    expect(guide).toContain('https://developer.spotify.com/dashboard');
    expect(guide).toContain('Spotify Premium');
    expect(guide).toContain('     http://127.0.0.1:43821/callback');
    expect(deps.openExternal).toHaveBeenCalledWith('https://developer.spotify.com/dashboard');
    expect(deps.config.set).toHaveBeenCalledWith('spotifyClientId', CLIENT_ID);
    expect(deps.auth.login).toHaveBeenCalledOnce();
    expect(deps.messages).toContain('✓ Logged in as Bruno');
  });

  it('saves a client ID passed as an argument without logging in, even in a terminal', async () => {
    const deps = dependencies();
    deps.isInteractive = true;

    await run(['setup', CLIENT_ID], deps);

    expect(deps.config.set).toHaveBeenCalledWith('spotifyClientId', CLIENT_ID);
    expect(deps.messages).toEqual(['✓ Spotify client ID saved.', '\nNext: spoti login']);
    expect(deps.auth.login).not.toHaveBeenCalled();
  });

  it('warns when SPOTIFY_CLIENT_ID overrides the saved client ID', async () => {
    const deps = dependencies();
    deps.environment = { SPOTIFY_CLIENT_ID: 'stale' };

    await run(['setup', CLIENT_ID], deps);

    expect(deps.messages[1]).toContain('SPOTIFY_CLIENT_ID is set in your environment');
  });

  it('rejects a client ID that does not look like a Spotify client ID', async () => {
    const deps = dependencies();

    await expect(run(['setup', 'abc123'], deps)).rejects.toThrow(
      'expected the 32-character Client ID',
    );
    expect(deps.config.set).not.toHaveBeenCalled();
  });

  it('prints the authorization URL while waiting and next steps after login', async () => {
    const deps = dependencies();
    vi.mocked(deps.auth.login).mockImplementation(async (options) => {
      options?.onAwaitingAuthorization?.('https://accounts.spotify.com/authorize?x=1');
      return { id: 'user', displayName: 'Bruno', product: 'premium' };
    });
    vi.mocked(deps.device.getDevices).mockResolvedValue([
      {
        id: 'd1',
        isActive: true,
        isPrivateSession: false,
        isRestricted: false,
        name: 'Desk Speaker',
        type: 'Speaker',
        volumePercent: 40,
        supportsVolume: true,
      },
    ]);

    await run(['login'], deps);

    expect(deps.messages[0]).toBe(
      'Opening Spotify in your browser to approve access…\n' +
        'If it does not open, visit this URL:\n' +
        '  https://accounts.spotify.com/authorize?x=1\n\n' +
        'Waiting for approval (Ctrl+C to cancel)…',
    );
    expect(deps.messages[1]).toBe('✓ Logged in as Bruno');
    expect(deps.messages[2]).toContain('Devices online: Desk Speaker');
    expect(deps.messages[2]).toContain('spoti i');
  });

  it('explains how to bring a device online after login', async () => {
    const deps = dependencies();
    vi.mocked(deps.auth.login).mockResolvedValue({ id: 'user', displayName: 'Bruno' });
    vi.mocked(deps.device.getDevices).mockResolvedValue([]);

    await run(['login'], deps);

    expect(deps.messages[1]).toContain('No Spotify devices are online');
  });

  it('still finishes login when devices cannot be loaded', async () => {
    const deps = dependencies();
    vi.mocked(deps.auth.login).mockResolvedValue({ id: 'user', displayName: 'Bruno' });
    vi.mocked(deps.device.getDevices).mockRejectedValue(new Error('network down'));

    await run(['login'], deps);

    expect(deps.messages[0]).toBe('✓ Logged in as Bruno');
    expect(deps.messages[1]).not.toContain('Devices');
    expect(deps.messages[1]).toContain('Try:');
  });

  it('runs setup from login when no client ID is configured', async () => {
    const deps = dependencies();
    deps.isInteractive = true;
    deps.requestSpotifyClientId.mockResolvedValue(CLIENT_ID);
    vi.mocked(deps.auth.login)
      .mockRejectedValueOnce(new ClientIdRequiredError())
      .mockResolvedValueOnce({ id: 'user', displayName: 'Bruno', product: 'premium' });
    vi.mocked(deps.device.getDevices).mockResolvedValue([]);

    await run(['login'], deps);

    expect(deps.messages[0]).toBe('spoti is not connected to a Spotify app yet.\n');
    expect(deps.messages[1]).toContain('Connect spoti to Spotify');
    expect(deps.config.set).toHaveBeenCalledWith('spotifyClientId', CLIENT_ID);
    expect(deps.auth.login).toHaveBeenCalledTimes(2);
    expect(deps.messages).toContain('✓ Logged in as Bruno');
  });

  it('reports the missing client ID from login outside a terminal', async () => {
    const deps = dependencies();
    vi.mocked(deps.auth.login).mockRejectedValue(new ClientIdRequiredError());

    await expect(run(['login'], deps)).rejects.toThrow('Run: spoti setup');
    expect(deps.requestSpotifyClientId).not.toHaveBeenCalled();
  });

  it('shows the changelog since the previous version, or for one version', async () => {
    const deps = dependencies();
    const older = '0.1.0';
    Object.assign(deps, {
      readChangelog: async () =>
        `## [${VERSION}] - 2026-12-01\n\n### Added\n\n- New.\n\n## [${older}] - 2026-11-01\n\n- Old.\n`,
      versionHistory: {
        read: vi.fn().mockResolvedValue({ lastRunVersion: VERSION, previousVersion: older }),
        write: vi.fn(),
      },
    });

    await run(['changelog'], deps);
    expect(deps.messages[0]).toBe(`spoti ${VERSION} (2026-12-01)\n\nAdded\n\n- New.`);

    await run(['whats-new', `v${older}`], deps);
    expect(deps.messages[1]).toBe(`spoti ${older} (2026-11-01)\n\n- Old.`);

    await expect(run(['changelog', '0.0.1'], deps)).rejects.toThrow('No changelog entry for spoti 0.0.1.');
  });

  it('offers to log in and re-runs the command when credentials need renewing', async () => {
    const deps = dependencies();
    deps.isInteractive = true;
    const confirmLogin = vi.fn().mockResolvedValue(true);
    Object.assign(deps, { confirmLogin });
    vi.mocked(deps.player.pause)
      .mockRejectedValueOnce(
        new AuthenticationRequiredError('spoti needs new Spotify permissions (user-follow-read).\n\nRun: spoti login'),
      )
      .mockResolvedValueOnce(undefined);
    vi.mocked(deps.auth.login).mockResolvedValue({ id: 'user', displayName: 'Bruno' });

    await runCli(['node', 'spoti', 'pause'], deps);

    expect(confirmLogin).toHaveBeenCalledWith('spoti needs new Spotify permissions (user-follow-read).');
    expect(deps.auth.login).toHaveBeenCalledOnce();
    expect(deps.device.getDevices).not.toHaveBeenCalled();
    expect(deps.player.pause).toHaveBeenCalledTimes(2);
  });

  it('keeps the login error when the user declines or no terminal is attached', async () => {
    const authError = new AuthenticationRequiredError();
    const declined = dependencies();
    declined.isInteractive = true;
    Object.assign(declined, { confirmLogin: vi.fn().mockResolvedValue(false) });
    vi.mocked(declined.player.pause).mockRejectedValue(authError);
    await expect(runCli(['node', 'spoti', 'pause'], declined)).rejects.toBe(authError);
    expect(declined.auth.login).not.toHaveBeenCalled();

    const piped = dependencies();
    const confirmLogin = vi.fn();
    Object.assign(piped, { confirmLogin });
    vi.mocked(piped.player.pause).mockRejectedValue(authError);
    await expect(runCli(['node', 'spoti', 'pause'], piped)).rejects.toBe(authError);
    expect(confirmLogin).not.toHaveBeenCalled();
  });

  it('does not re-run a command after it already reached Spotify', async () => {
    const deps = dependencies();
    deps.isInteractive = true;
    const confirmLogin = vi.fn();
    Object.assign(deps, { confirmLogin, countSuccessfulSpotifyRequests: () => 1 });
    const authError = new AuthenticationRequiredError();
    vi.mocked(deps.player.pause).mockRejectedValue(authError);

    await expect(runCli(['node', 'spoti', 'pause'], deps)).rejects.toBe(authError);
    expect(confirmLogin).not.toHaveBeenCalled();
    expect(deps.player.pause).toHaveBeenCalledOnce();
  });

  it('does not offer a login retry for authentication commands', async () => {
    const deps = dependencies();
    deps.isInteractive = true;
    const confirmLogin = vi.fn();
    Object.assign(deps, { confirmLogin });
    vi.mocked(deps.auth.isAuthenticated).mockResolvedValue(true);
    vi.mocked(deps.auth.getCurrentUser).mockRejectedValue(new AuthenticationRequiredError());

    await expect(runCli(['node', 'spoti', 'status'], deps)).rejects.toBeInstanceOf(
      AuthenticationRequiredError,
    );
    expect(confirmLogin).not.toHaveBeenCalled();
  });

  it('fails spoti doctor when a check fails', async () => {
    const deps = dependencies();
    Object.assign(deps, { isCallbackPortFree: vi.fn().mockResolvedValue(true) });
    vi.mocked(deps.config.read).mockResolvedValue({ ...DEFAULT_CONFIG });
    Object.assign(deps.auth, { getCredentialStatus: vi.fn().mockResolvedValue({ state: 'logged-out' }) });

    await expect(run(['doctor'], deps)).rejects.toThrow('2 checks failed.');
    expect(deps.messages[0]).toContain('✗ Client ID');
    expect(deps.messages[0]).toContain('✗ Login');
  });

  it('reads and updates configuration values', async () => {
    const deps = dependencies();
    await run(['config'], deps);
    expect(deps.messages).toEqual([
      'spotifyClientId: null\ndefaultDevice: null\nwatchAfterPlay: false\nrefreshIntervalMs: 1000',
    ]);

    await run(['config', 'set', 'watchAfterPlay', 'true'], deps);
    expect(deps.config.set).toHaveBeenCalledWith('watchAfterPlay', true);

    await run(['config', 'unset', 'spotifyClientId'], deps);
    expect(deps.config.resetKey).toHaveBeenCalledWith('spotifyClientId');

    await run(['config', 'path'], deps);
    expect(deps.messages).toContain('/tmp/spoti/config.json');
  });

  it('watches after play when enabled in configuration', async () => {
    const deps = dependencies();
    vi.mocked(deps.config.read).mockResolvedValue({
      spotifyClientId: null,
      defaultDevice: null,
      watchAfterPlay: true,
      refreshIntervalMs: 2_000,
    });
    vi.mocked(deps.search.searchTracks).mockResolvedValue([track]);

    await run(['play', 'Numb', '--first'], deps);

    expect(deps.watchPlayback).toHaveBeenCalledWith({
      player: deps.player,
      refreshIntervalMs: 2_000,
    });
  });

  it('allows --no-watch to override configuration', async () => {
    const deps = dependencies();
    vi.mocked(deps.config.read).mockResolvedValue({
      spotifyClientId: null,
      defaultDevice: null,
      watchAfterPlay: true,
      refreshIntervalMs: 1_000,
    });
    vi.mocked(deps.search.searchTracks).mockResolvedValue([track]);

    await run(['play', 'Numb', '--first', '--no-watch'], deps);

    expect(deps.watchPlayback).not.toHaveBeenCalled();
  });


  it('uses the configured interval for now --watch', async () => {
    const deps = dependencies();
    vi.mocked(deps.config.read).mockResolvedValue({
      spotifyClientId: null,
      defaultDevice: null,
      watchAfterPlay: false,
      refreshIntervalMs: 3_000,
    });

    await run(['now', '--watch'], deps);

    expect(deps.watchPlayback).toHaveBeenCalledWith({
      player: deps.player,
      refreshIntervalMs: 3_000,
    });
  });

  it('prints compact playback and rejects combining it with watch mode', async () => {
    const deps = dependencies();
    vi.mocked(deps.player.getCurrentPlayback).mockResolvedValue({
      kind: 'track',
      isPlaying: true,
      progressMs: 1_000,
      track,
    });

    await run(['now', '--short'], deps);

    expect(deps.messages).toContain('▶ Linkin Park — Numb');
    await expect(run(['now', '--short', '--watch'], deps)).rejects.toThrow(
      '--watch and --short cannot be used together.',
    );
  });

  it('opens the current track in Spotify', async () => {
    const deps = dependencies();
    vi.mocked(deps.player.getCurrentPlayback).mockResolvedValue({
      kind: 'track',
      isPlaying: true,
      progressMs: 1_000,
      track: { ...track, externalUrl: 'https://open.spotify.com/track/1' },
    });

    await run(['open'], deps);

    expect(deps.openExternal).toHaveBeenCalledWith('https://open.spotify.com/track/1');
    expect(deps.messages).toContain('✓ Opened Numb in Spotify');
  });

  it('shows, opens, and saves a playing podcast episode, and refuses lyrics and playlists', async () => {
    const episode = {
      id: 'ep-1',
      uri: 'spotify:episode:ep-1',
      name: '727. Age of Extinction',
      show: 'The Rest Is History',
      showUri: 'spotify:show:show-1',
      isAudiobookChapter: false,
      durationMs: 4_580_117,
    };
    const playback: CurrentPlayback = { kind: 'episode', isPlaying: true, progressMs: 60_000, episode };
    const deps = dependencies();
    vi.mocked(deps.player.getCurrentPlayback).mockResolvedValue(playback);
    vi.mocked(deps.library.saveCurrentItem).mockResolvedValue({ kind: 'episode', episode });
    vi.mocked(deps.library.removeCurrentItem).mockResolvedValue({ kind: 'episode', episode });

    await run(['now', '--short'], deps);
    await run(['now'], deps);
    await run(['open'], deps);
    await run(['like'], deps);
    await run(['unlike'], deps);

    expect(deps.messages[0]).toBe('▶ The Rest Is History — 727. Age of Extinction');
    expect(deps.messages[1]).toContain('▶ 727. Age of Extinction\nThe Rest Is History\n');
    expect(deps.openExternal).toHaveBeenCalledWith('https://open.spotify.com/episode/ep-1');
    expect(deps.messages).toContain('♥ Saved episode 727. Age of Extinction — The Rest Is History');
    expect(deps.messages).toContain('♡ Removed episode 727. Age of Extinction — The Rest Is History');
    await expect(run(['lyrics'], deps)).rejects.toThrow('Podcasts and audiobooks have no lyrics.');
    await expect(run(['playlist', 'add', '1'], deps)).rejects.toThrow('spoti adds only songs to playlists');
    expect(deps.lyrics.getLyrics).not.toHaveBeenCalled();
  });

  it('saves and removes the audiobook of a playing chapter', async () => {
    const chapter = {
      id: 'ch-1',
      uri: 'spotify:episode:ch-1',
      name: 'Introduction',
      show: 'The Alaskans',
      showUri: 'spotify:show:book-1',
      isAudiobookChapter: true,
      durationMs: 150_625,
    };
    const deps = dependencies();
    vi.mocked(deps.library.saveCurrentItem).mockResolvedValue({ kind: 'episode', episode: chapter });
    vi.mocked(deps.library.removeCurrentItem).mockResolvedValue({ kind: 'episode', episode: chapter });

    await run(['like'], deps);
    await run(['unlike'], deps);

    expect(deps.messages).toEqual(['♥ Saved audiobook The Alaskans', '♡ Removed audiobook The Alaskans']);
  });

  it('launches the local Spotify app through the spotify URI handler', async () => {
    const deps = dependencies();

    await run(['launch'], deps);
    await run(['app'], deps);

    expect(deps.openExternal).toHaveBeenCalledTimes(2);
    expect(deps.openExternal).toHaveBeenLastCalledWith('spotify:');
    expect(deps.messages).toEqual([
      '✓ Requested local Spotify app launch',
      '✓ Requested local Spotify app launch',
    ]);
  });

  it('reports a friendly local-app launch error', async () => {
    const deps = dependencies();
    deps.openExternal.mockRejectedValueOnce(new Error('No handler'));

    await expect(run(['launch'], deps)).rejects.toThrow(
      'Unable to open the local Spotify app.',
    );
  });

  it('reports when there is no current track to open', async () => {
    const deps = dependencies();
    vi.mocked(deps.player.getCurrentPlayback).mockResolvedValue(null);

    await expect(run(['open'], deps)).rejects.toThrow('Nothing is currently playing');
    expect(deps.openExternal).not.toHaveBeenCalled();
  });

  it('shows LRCLIB lyrics for the current track', async () => {
    const deps = dependencies();
    vi.mocked(deps.player.getCurrentPlayback).mockResolvedValue({
      kind: 'track',
      isPlaying: true,
      progressMs: 1_000,
      track,
    });
    vi.mocked(deps.lyrics.getLyrics).mockResolvedValue({
      id: 123,
      trackName: 'Numb',
      artistName: 'Linkin Park',
      albumName: 'Meteora',
      durationSeconds: 185,
      instrumental: false,
      plainLyrics: 'I have become so numb',
      syncedLyrics: '[00:01.00]I have become so numb',
    });

    await run(['lyrics'], deps);

    expect(deps.lyrics.getLyrics).toHaveBeenCalledWith(track);
    expect(deps.messages[0]).toContain('I have become so numb');
    expect(deps.messages[0]).toContain('Lyrics from LRCLIB: https://lrclib.net');
  });

  it('searches for lyrics and handles unavailable results', async () => {
    const deps = dependencies();
    vi.mocked(deps.search.searchTracks).mockResolvedValue([track]);
    vi.mocked(deps.lyrics.getLyrics).mockResolvedValue(null);

    await run(['lyrics', 'Numb', '--first'], deps);

    expect(deps.search.searchTracks).toHaveBeenCalledWith('Numb', 10);
    expect(deps.lyrics.getLyrics).toHaveBeenCalledWith(track);
    expect(deps.messages).toContain('Lyrics not found for Numb — Linkin Park.');
  });

  it('lists and selects playback devices', async () => {
    const deps = dependencies();
    const device = {
      id: 'device-id',
      name: 'Laptop',
      type: 'Computer',
      isActive: true,
      isPrivateSession: false,
      isRestricted: false,
      volumePercent: 50,
      supportsVolume: true,
    };
    vi.mocked(deps.device.getDevices).mockResolvedValue([device]);
    vi.mocked(deps.device.findDevice).mockResolvedValue(device);

    await run(['device'], deps);
    expect(deps.messages[0]).toContain('1. Laptop · Computer · active · 50%');
    expect(deps.messages[0]).toContain(
      'To switch playback, run: spoti device 1 (replace 1 with a listed number, name, or ID).',
    );

    await run(['device', 'Laptop', '--default'], deps);
    await run(['device', '1'], deps);
    expect(deps.device.findDevice).toHaveBeenNthCalledWith(1, 'Laptop');
    expect(deps.device.findDevice).toHaveBeenNthCalledWith(2, '1');
    expect(deps.device.transferPlayback).toHaveBeenCalledWith('device-id');
    expect(deps.config.set).toHaveBeenCalledWith('defaultDevice', 'Laptop');
    expect(deps.messages).toContain('✓ Active device: Laptop · saved as default');
  });

  it('explains how to make devices available when listing finds none', async () => {
    const deps = dependencies();
    vi.mocked(deps.device.getDevices).mockResolvedValue([]);

    await run(['device'], deps);

    expect(deps.messages[0]).toContain('No Spotify Connect devices are available.');
    expect(deps.messages[0]).toContain('spoti launch');
    expect(deps.messages[0]).toContain('Then run spoti device again.');
  });

  it('stores a device ID as the default when selection used a numeric position', async () => {
    const deps = dependencies();
    const device = {
      id: 'device-id',
      name: 'Living Room',
      type: 'Speaker',
      isActive: false,
      isPrivateSession: false,
      isRestricted: false,
      volumePercent: 50,
      supportsVolume: true,
    };
    vi.mocked(deps.device.findDevice).mockResolvedValue(device);

    await run(['device', '1', '--default'], deps);

    expect(deps.config.set).toHaveBeenCalledWith('defaultDevice', 'device-id');
  });

  it('seeks to absolute and relative positions', async () => {
    const deps = dependencies();
    vi.mocked(deps.player.seek).mockResolvedValue(90_000);
    vi.mocked(deps.player.changePosition).mockResolvedValue(80_000);

    await run(['seek', '1:30'], deps);
    expect(deps.player.seek).toHaveBeenCalledWith(90_000);

    await run(['seek', '-10'], deps);
    expect(deps.player.changePosition).toHaveBeenCalledWith(-10_000);
  });

  it('creates a playlist with the requested visibility', async () => {
    const deps = dependencies();
    vi.mocked(deps.playlist.createPlaylist).mockResolvedValue({ ...playlist, name: 'Road trip', isPublic: true });

    await run(['playlist', 'create', 'Road', 'trip', '--public'], deps);

    expect(deps.playlist.createPlaylist).toHaveBeenCalledWith('Road trip', true);
    expect(deps.messages).toContain('✓ Created public playlist Road trip');
  });

  describe('playlist create --from', () => {
    const numbered = (count: number, from = 1): Track[] =>
      Array.from({ length: count }, (_, index) => ({
        ...track,
        id: `t${from + index}`,
        uri: `spotify:track:t${from + index}`,
        name: `Song ${from + index}`,
      }));

    function created(deps: ReturnType<typeof dependencies>, name = 'Dec 2026') {
      vi.mocked(deps.playlist.createPlaylist).mockResolvedValue({ ...playlist, id: 'new', name });
    }

    it('adds your top 50 tracks of the last 4 weeks by default', async () => {
      const deps = dependencies();
      created(deps);
      vi.mocked(deps.library.getTopTracksPage).mockResolvedValue({ items: numbered(50), nextToken: { offset: 50 }, total: 99 });

      await run(['playlist', 'create', 'Dec', '2026', '--from', 'top'], deps);

      expect(deps.library.getTopTracksPage).toHaveBeenCalledExactlyOnceWith(undefined, 'short_term', 50);
      expect(deps.playlist.createPlaylist).toHaveBeenCalledWith('Dec 2026', undefined);
      expect(deps.playlist.addItems).toHaveBeenCalledWith('new', numbered(50).map((item) => item.uri));
      expect(deps.messages).toContain(
        '✓ Created private playlist Dec 2026 with 50 tracks from your top tracks of the last 4 weeks',
      );
    });

    it('takes another range and limit for top tracks, paging past 50', async () => {
      const deps = dependencies();
      created(deps);
      vi.mocked(deps.library.getTopTracksPage)
        .mockResolvedValueOnce({ items: numbered(50), nextToken: { offset: 50 }, total: 99 })
        .mockResolvedValueOnce({ items: numbered(49, 51), nextToken: null, total: 99 });

      await run(['playlist', 'create', 'Year', '--from', 'top', '--range', 'long', '--limit', '70', '--public'], deps);

      expect(deps.library.getTopTracksPage).toHaveBeenNthCalledWith(2, { offset: 50 }, 'long_term', 50);
      expect(vi.mocked(deps.playlist.addItems).mock.calls[0]?.[1]).toHaveLength(70);
      expect(deps.messages).toContain(
        '✓ Created public playlist Dec 2026 with 70 tracks from your top tracks of the last year',
      );
    });

    it('adds each recently played song once and skips local files', async () => {
      const deps = dependencies();
      created(deps);
      const [first, second] = numbered(2);
      const local = { ...track, uri: 'spotify:local:Artist:Album:Song:180' };
      vi.mocked(deps.recent.getRecentlyPlayedPage).mockResolvedValue({
        items: [first, second, first, local].map((item) => ({ playedAt: '2026-12-08T10:00:00Z', track: item! })),
        nextToken: null,
      });

      await run(['playlist', 'create', 'Dec', '2026', '--from', 'recent'], deps);

      expect(deps.playlist.addItems).toHaveBeenCalledWith('new', [first!.uri, second!.uri]);
      expect(deps.messages).toContain('✓ Created private playlist Dec 2026 with 2 tracks from your recently played tracks');
    });

    it('stops loading liked tracks once it has enough', async () => {
      const deps = dependencies();
      created(deps);
      vi.mocked(deps.library.getLikedTracksPage).mockResolvedValue({
        items: numbered(50).map((item) => ({ addedAt: '2026-12-01T00:00:00Z', track: item })),
        nextToken: { offset: 50 },
        total: 400,
      });

      await run(['playlist', 'create', 'Liked', '--from', 'liked', '-l', '3'], deps);

      expect(deps.library.getLikedTracksPage).toHaveBeenCalledOnce();
      expect(deps.playlist.addItems).toHaveBeenCalledWith('new', numbered(3).map((item) => item.uri));
    });

    it('does not create a playlist when the source has no tracks', async () => {
      const deps = dependencies();
      vi.mocked(deps.recent.getRecentlyPlayedPage).mockResolvedValue({ items: [], nextToken: null });

      await expect(run(['playlist', 'create', 'Empty', '--from', 'recent'], deps)).rejects.toThrow(
        'You have no recently played tracks to add, so spoti did not create the playlist.',
      );
      expect(deps.playlist.createPlaylist).not.toHaveBeenCalled();
    });

    it('names the created playlist when adding its tracks fails', async () => {
      const deps = dependencies();
      created(deps);
      vi.mocked(deps.library.getTopTracksPage).mockResolvedValue({ items: numbered(2), nextToken: null, total: 2 });
      vi.mocked(deps.playlist.addItems).mockRejectedValue(new Error('Spotify is down'));

      await expect(run(['playlist', 'create', 'Dec', '2026', '--from', 'top'], deps)).rejects.toThrow(
        'Created private playlist Dec 2026, but adding its tracks failed: Spotify is down',
      );
    });

    it.each([
      [['--from', 'saved'], 'Choose what to fill the playlist with: --from top, recent, or liked.'],
      [['--limit', '10'], '--limit and --range need --from top, recent, or liked.'],
      [['--from', 'liked', '--range', 'long'], '--range works only with --from top.'],
      [['--from', 'top', '--range', 'forever'], 'Choose a top-items range: short, medium, or long.'],
      [['--from', 'top', '--limit', '101'], 'Limit must be an integer between 1 and 100.'],
    ])('rejects %j before creating anything', async (options, message) => {
      const deps = dependencies();

      await expect(run(['playlist', 'create', 'Mix', ...options], deps)).rejects.toThrow(message);
      expect(deps.playlist.createPlaylist).not.toHaveBeenCalled();
    });
  });

  it.each([
    ['short', 'Top tracks · short term (~4 weeks)'],
    ['long', 'Top tracks · long term (~1 year)'],
  ])('titles top tracks for the %s range', async (range, title) => {
    const deps = dependencies();
    vi.mocked(deps.library.getTopTracksPage).mockResolvedValue({ items: [track], nextToken: null, total: 1 });
    deps.choosePageAction.mockResolvedValue({ type: 'empty' });

    await run(['top', 'tracks', '--range', range], deps);

    expect(deps.messages.join('\n')).toContain(title);
  });

  it('edits an owned playlist selected by its numeric position', async () => {
    const deps = dependencies();
    vi.mocked(deps.playlist.getPlaylistByNumber).mockResolvedValue(playlist);
    vi.mocked(deps.auth.getCurrentUser).mockResolvedValue({
      id: 'user-1',
      displayName: 'Bruno',
    });

    await run([
      'playlist', 'edit',
      '1',
      '--name',
      'Running mix',
      '--description',
      'Fast songs',
      '--public',
    ], deps);

    expect(deps.playlist.getPlaylistByNumber).toHaveBeenCalledWith(1);
    expect(deps.auth.getCurrentUser).toHaveBeenCalledOnce();
    expect(deps.playlist.updatePlaylistDetails).toHaveBeenCalledWith(playlist.id, {
      name: 'Running mix',
      description: 'Fast songs',
      isPublic: true,
    });
    expect(deps.messages).toContain('✓ Updated playlist Running mix');
  });

  it('edits an owned playlist selected by a matching name', async () => {
    const deps = dependencies();
    vi.mocked(deps.playlist.listPlaylists).mockResolvedValue([playlist]);
    deps.choosePlaylist.mockResolvedValue(playlist);
    vi.mocked(deps.auth.getCurrentUser).mockResolvedValue({
      id: 'user-1',
      displayName: 'Bruno',
    });

    await run(['playlist', 'edit', 'work', '--private'], deps);

    expect(deps.playlist.listPlaylists).toHaveBeenCalledWith(50);
    expect(deps.playlist.updatePlaylistDetails).toHaveBeenCalledWith(playlist.id, {
      isPublic: false,
    });
  });

  it('moves a track within an owned playlist selected by number', async () => {
    const deps = dependencies();
    vi.mocked(deps.playlist.getPlaylistByNumber).mockResolvedValue(playlist);
    vi.mocked(deps.auth.getCurrentUser).mockResolvedValue({
      id: 'user-1',
      displayName: 'Bruno',
    });

    await run(['playlist', 'move', '1', '12', '3'], deps);

    expect(deps.playlist.moveItem).toHaveBeenCalledWith(playlist.id, 12, 3);
    expect(deps.messages).toContain('✓ Moved item 12 to 3 in Workout');
  });

  it('rejects playlist moves for playlists the current user does not own', async () => {
    const deps = dependencies();
    vi.mocked(deps.playlist.getPlaylistByNumber).mockResolvedValue({
      ...playlist,
      ownerId: 'another-user',
    });
    vi.mocked(deps.auth.getCurrentUser).mockResolvedValue({
      id: 'user-1',
      displayName: 'Bruno',
    });

    await expect(run(['playlist', 'move', '1', '2', '1'], deps)).rejects.toThrow(
      'You can only edit playlists you own: Workout.',
    );
    expect(deps.playlist.moveItem).not.toHaveBeenCalled();
  });

  describe('undo', () => {
    const removal = {
      version: 1 as const,
      playlistId: playlist.id,
      playlistName: 'Road trip',
      position: 12,
      track: { uri: 'spotify:track:numb', name: 'Numb', artists: ['Linkin Park'] },
      removedAt: 1_000,
    };

    it('says there is nothing to undo without a record', async () => {
      const deps = dependencies();
      Object.assign(deps, { lastRemoval: fakeLastRemoval() });

      await run(['playlist', 'undo'], deps);

      expect(deps.messages).toContain('Nothing to undo.');
      expect(deps.playlist.restoreItem).not.toHaveBeenCalled();
    });

    it('puts the track back once, then has nothing left to undo', async () => {
      const deps = dependencies();
      Object.assign(deps, { lastRemoval: fakeLastRemoval(removal) });
      vi.mocked(deps.playlist.restoreItem).mockResolvedValue(12);

      await run(['playlist', 'undo'], deps);

      expect(deps.playlist.restoreItem).toHaveBeenCalledWith(removal);
      expect(deps.messages).toContain('✓ Put back Numb — Linkin Park at position 12 in Road trip');

      await run(['playlist', 'undo'], deps);

      expect(deps.playlist.restoreItem).toHaveBeenCalledTimes(1);
      expect(deps.messages.at(-1)).toBe('Nothing to undo.');
    });

    it('reports the position the track landed at when the playlist shrank', async () => {
      const deps = dependencies();
      Object.assign(deps, { lastRemoval: fakeLastRemoval(removal) });
      vi.mocked(deps.playlist.restoreItem).mockResolvedValue(3);

      await run(['playlist', 'undo'], deps);

      expect(deps.messages).toContain('✓ Put back Numb — Linkin Park at position 3 in Road trip');
    });

    it('keeps the record when restoring fails, so undo can be retried', async () => {
      const deps = dependencies();
      const lastRemoval = fakeLastRemoval(removal);
      Object.assign(deps, { lastRemoval });
      vi.mocked(deps.playlist.restoreItem).mockRejectedValue(new Error('Spotify is down'));

      await expect(run(['playlist', 'undo'], deps)).rejects.toThrow('Spotify is down');

      expect(lastRemoval.stored).toEqual(removal);
    });
  });

  describe('playlist-remove', () => {
    const target = {
      playlistId: playlist.id,
      position: 4,
      track: { uri: 'spotify:track:numb', name: 'Numb', artists: ['Linkin Park'] },
    };

    function ownedPlaylistDeps() {
      const deps = dependencies();
      vi.mocked(deps.playlist.getPlaylistByNumber).mockResolvedValue(playlist);
      vi.mocked(deps.auth.getCurrentUser).mockResolvedValue({ id: 'user-1', displayName: 'Bruno' });
      vi.mocked(deps.playlist.getItemAt).mockResolvedValue(target as never);
      return deps;
    }

    it('removes a track after interactive confirmation', async () => {
      const deps = ownedPlaylistDeps();
      deps.isInteractive = true;
      deps.confirmPlaylistRemoval.mockResolvedValue(true);

      await run(['playlist', 'remove', '1', '4'], deps);

      expect(deps.playlist.getItemAt).toHaveBeenCalledWith(playlist.id, 4);
      expect(deps.confirmPlaylistRemoval).toHaveBeenCalledWith('Numb — Linkin Park', 'Workout');
      expect(deps.playlist.removeItem).toHaveBeenCalledWith(target);
      expect(deps.messages).toContain(
        '✓ Removed Numb — Linkin Park from Workout. Run spoti playlist undo to put it back.',
      );
    });

    it('records the removal so undo can reverse it, and still succeeds if recording fails', async () => {
      const deps = ownedPlaylistDeps();
      const lastRemoval = fakeLastRemoval();
      Object.assign(deps, { lastRemoval });
      vi.spyOn(Date, 'now').mockReturnValue(5_000);

      await run(['playlist', 'remove', '1', '4', '--yes'], deps);

      expect(lastRemoval.stored).toEqual({
        version: 1,
        playlistId: playlist.id,
        playlistName: 'Workout',
        position: 4,
        track: { uri: 'spotify:track:numb', name: 'Numb', artists: ['Linkin Park'] },
        removedAt: 5_000,
      });

      lastRemoval.write.mockRejectedValueOnce(new Error('disk full'));
      await run(['playlist', 'remove', '1', '4', '--yes'], deps);
      expect(deps.messages.at(-1)).toContain('✓ Removed Numb');
      vi.restoreAllMocks();
    });

    it('skips the confirmation with --yes, even without a TTY', async () => {
      const deps = ownedPlaylistDeps();

      await run(['playlist', 'remove', '1', '4', '--yes'], deps);

      expect(deps.confirmPlaylistRemoval).not.toHaveBeenCalled();
      expect(deps.playlist.removeItem).toHaveBeenCalledWith(target);
    });

    it('changes nothing when the confirmation is cancelled', async () => {
      const deps = ownedPlaylistDeps();
      deps.isInteractive = true;
      deps.confirmPlaylistRemoval.mockResolvedValue(false);

      await run(['playlist', 'remove', '1', '4'], deps);

      expect(deps.playlist.removeItem).not.toHaveBeenCalled();
      expect(deps.messages).toContain('Removal cancelled.');
    });

    it('requires --yes without a TTY', async () => {
      const deps = ownedPlaylistDeps();

      await expect(run(['playlist', 'remove', '1', '4'], deps)).rejects.toThrow('--yes');
      expect(deps.playlist.removeItem).not.toHaveBeenCalled();
    });

    it('rejects playlists the current user does not own', async () => {
      const deps = ownedPlaylistDeps();
      vi.mocked(deps.playlist.getPlaylistByNumber).mockResolvedValue({
        ...playlist,
        ownerId: 'another-user',
      });

      await expect(run(['playlist', 'remove', '1', '4', '--yes'], deps)).rejects.toThrow(
        'You can only edit playlists you own: Workout.',
      );
      expect(deps.playlist.removeItem).not.toHaveBeenCalled();
    });
  });

  it('rejects playlist edits for playlists the current user does not own', async () => {
    const deps = dependencies();
    vi.mocked(deps.playlist.getPlaylistByNumber).mockResolvedValue({
      ...playlist,
      ownerId: 'another-user',
    });
    vi.mocked(deps.auth.getCurrentUser).mockResolvedValue({
      id: 'user-1',
      displayName: 'Bruno',
    });

    await expect(run(['playlist', 'edit', '1', '--name', 'New name'], deps)).rejects.toThrow(
      'You can only edit playlists you own: Workout.',
    );
    expect(deps.playlist.updatePlaylistDetails).not.toHaveBeenCalled();
  });

  it('requires playlist edit options and rejects conflicting visibility options', async () => {
    const deps = dependencies();

    await expect(run(['playlist', 'edit', '1'], deps)).rejects.toThrow(
      'Provide at least one update option',
    );
    await expect(run(['playlist', 'edit', '1', '--public', '--private'], deps)).rejects.toThrow(
      '--public and --private cannot be used together.',
    );
    expect(deps.playlist.getPlaylistByNumber).not.toHaveBeenCalled();
  });

  it('adds a selected searched track to an existing playlist', async () => {
    const deps = dependencies();
    vi.mocked(deps.search.searchTracks).mockResolvedValue([track]);
    vi.mocked(deps.playlist.getPlaylistByNumber).mockResolvedValue(playlist);

    await run(['playlist', 'add', '1', '--search', 'Numb', '--first'], deps);

    expect(deps.search.searchTracks).toHaveBeenCalledWith('Numb');
    expect(deps.playlist.addItems).toHaveBeenCalledWith(playlist.id, [track.uri]);
    expect(deps.messages).toContain('✓ Added Numb — Linkin Park to Workout');
  });

  it('restarts the current track from the beginning through its command and alias', async () => {
    const deps = dependencies();
    vi.mocked(deps.player.seek).mockResolvedValue(0);

    await run(['restart'], deps);
    await run(['rst'], deps);

    expect(deps.player.seek).toHaveBeenCalledTimes(2);
    expect(deps.player.seek).toHaveBeenLastCalledWith(0);
    expect(deps.messages).toEqual(['↺ Restarted current track', '↺ Restarted current track']);
  });

  it('shows the queue and adds a searched track', async () => {
    const deps = dependencies();
    vi.mocked(deps.queue.getQueue).mockResolvedValue({
      currentlyPlaying: {
        name: 'Numb',
        subtitle: 'Linkin Park',
        type: 'track',
        uri: 'spotify:track:1',
        durationMs: 185_000,
      },
      queue: [],
    });

    await run(['queue'], deps);
    expect(deps.messages[0]).toContain('Now: Numb — Linkin Park · 3:05');

    vi.mocked(deps.search.searchTracks).mockResolvedValue([track]);
    await run(['queue', 'Numb', '--first'], deps);
    expect(deps.queue.addItem).toHaveBeenCalledWith(track.uri);
  });

  it('sanitizes Spotify metadata in action confirmations', async () => {
    const deps = dependencies();
    const unsafeTrack = {
      ...track,
      name: 'Numb\u001B[2J\nRemix',
      artists: ['Linkin\u0007 Park'],
    };
    vi.mocked(deps.search.searchTracks).mockResolvedValue([unsafeTrack]);

    await run(['queue', 'Numb', '--first'], deps);

    expect(deps.messages).toContain('✓ Queued Numb Remix — Linkin Park');
    expect(deps.messages.join('')).not.toContain('\u001B');
    expect(deps.messages.join('')).not.toContain('\u0007');
  });

  it('shows, sets, and adjusts playback volume', async () => {
    const deps = dependencies();
    vi.mocked(deps.player.getVolume).mockResolvedValue(65);
    vi.mocked(deps.player.setVolume).mockResolvedValue(50);
    vi.mocked(deps.player.changeVolume).mockResolvedValue(40);

    await run(['volume'], deps);
    expect(deps.player.getVolume).toHaveBeenCalledOnce();
    expect(deps.messages).toContain('🔊 Volume: 65%');

    await run(['volume', '50'], deps);
    expect(deps.player.setVolume).toHaveBeenCalledWith(50);
    expect(deps.messages).toContain('🔊 Volume: 50%');

    await run(['volume', '-10'], deps);
    expect(deps.player.changeVolume).toHaveBeenCalledWith(-10);
    expect(deps.messages).toContain('🔊 Volume: 40%');
  });

  it('shows progress while searching and plays the interactively selected result', async () => {
    const deps = dependencies();
    vi.mocked(deps.search.searchTracks).mockResolvedValue([track]);
    deps.chooseTrack.mockResolvedValue(track);

    await run(['play', 'Numb'], deps);

    expect(deps.progress).toHaveBeenCalledWith('Searching tracks…', expect.any(Function));
    expect(deps.player.playTrack).toHaveBeenCalledWith(track.uri);
    expect(deps.messages).toContain('▶ Playing Numb — Linkin Park');
  });

  it('leaves playback untouched when the play picker is cancelled', async () => {
    const deps = dependencies();
    vi.mocked(deps.search.searchTracks).mockResolvedValue([track]);
    deps.chooseTrack.mockResolvedValue(null);

    await run(['p', 'numb'], deps);

    expect(deps.player.playTrack).not.toHaveBeenCalled();
    expect(deps.player.playContext).not.toHaveBeenCalled();
    expect(deps.player.resume).not.toHaveBeenCalled();
    expect(deps.watchPlayback).not.toHaveBeenCalled();
    expect(deps.messages).toEqual(['Selection cancelled.']);
  });

  it('passes the selected track album context to Spotify playback', async () => {
    const deps = dependencies();
    const contextualTrack = { ...track, albumUri: 'spotify:album:album-1' };
    vi.mocked(deps.search.searchTracks).mockResolvedValue([contextualTrack]);

    await run(['p', 'Numb', '--first'], deps);

    expect(deps.player.playTrack).toHaveBeenCalledWith(
      contextualTrack.uri,
      undefined,
      contextualTrack.albumUri,
    );
  });

  it('resumes playback when play has no query', async () => {
    const deps = dependencies();
    await run(['play'], deps);
    expect(deps.player.resume).toHaveBeenCalledOnce();
  });

  it('does not send a redundant resume request when playback is already active', async () => {
    const deps = dependencies();
    vi.mocked(deps.player.getCurrentPlayback).mockResolvedValue({
      kind: 'track',
      isPlaying: true,
      progressMs: 10_000,
      track,
    });

    await run(['p'], deps);

    expect(deps.player.resume).not.toHaveBeenCalled();
    expect(deps.messages).toContain('▶ Already playing Numb — Linkin Park');
  });

  it('supports command aliases', async () => {
    const deps = dependencies();
    vi.mocked(deps.player.getCurrentPlayback).mockResolvedValue(null);

    await run(['np'], deps);
    await run(['pa'], deps);
    await run(['r'], deps);

    expect(deps.player.getCurrentPlayback).toHaveBeenCalledOnce();
    expect(deps.player.pause).toHaveBeenCalledOnce();
    expect(deps.player.resume).toHaveBeenCalledOnce();
  });

  it('supports seek, album, and artist aliases', async () => {
    const deps = dependencies();
    vi.mocked(deps.player.seek).mockResolvedValue(90_000);
    vi.mocked(deps.search.searchAlbums).mockResolvedValue([album]);
    vi.mocked(deps.search.searchArtists).mockResolvedValue([artist]);
    vi.mocked(deps.catalog.getAlbum).mockResolvedValue({ ...album, tracks: [track] });
    vi.mocked(deps.catalog.getArtist).mockResolvedValue(artist);

    await run(['sk', '1:30'], deps);
    await run(['alb', 'Meteora', '--first'], deps);
    await run(['art', 'Linkin Park', '--first'], deps);

    expect(deps.player.seek).toHaveBeenCalledWith(90_000);
    expect(deps.search.searchAlbums).toHaveBeenCalledWith('Meteora');
    expect(deps.search.searchArtists).toHaveBeenCalledWith('Linkin Park');
  });


  it('generates shell completions', async () => {
    const deps = dependencies();

    await run(['completion', 'bash'], deps);

    expect(deps.messages[0]).toContain('complete -F _spoti_completion spoti');
  });

  it('rejects malformed search limits', async () => {
    const deps = dependencies();
    await expect(run(['search', 'Numb', '--limit', '5junk'], deps)).rejects.toThrow(
      'Search limit must be an integer between 1 and 10.',
    );
    expect(deps.search.searchTracks).not.toHaveBeenCalled();
  });

  it('reports an empty search without attempting playback', async () => {
    const deps = dependencies();
    vi.mocked(deps.search.searchTracks).mockResolvedValue([]);
    await run(['play', 'missing'], deps);
    expect(deps.progress).toHaveBeenCalledWith('Searching tracks…', expect.any(Function));
    expect(deps.player.playTrack).not.toHaveBeenCalled();
    expect(deps.messages).toEqual(['No tracks found for "missing".']);
  });

  it('plays explicit album, artist, and playlist contexts', async () => {
    const deps = dependencies();
    vi.mocked(deps.search.searchAlbums).mockResolvedValue([album]);
    vi.mocked(deps.search.searchArtists).mockResolvedValue([artist]);
    vi.mocked(deps.search.searchPlaylists).mockResolvedValue([playlist]);

    await run(['play', 'album', 'Meteora', '--first'], deps);
    await run(['play', 'artist', 'Linkin Park', '--first'], deps);
    await run(['play', 'playlist', 'Workout', '--first'], deps);

    expect(deps.player.playContext).toHaveBeenNthCalledWith(1, album.uri);
    expect(deps.player.playContext).toHaveBeenNthCalledWith(2, artist.uri);
    expect(deps.player.playContext).toHaveBeenNthCalledWith(3, playlist.uri);
  });

  it('starts an album or playlist at the track given with --track', async () => {
    const deps = dependencies();
    vi.mocked(deps.search.searchAlbums).mockResolvedValue([album]);

    await run(['play', 'album', 'Meteora', '--first', '--track', '5'], deps);

    expect(deps.player.playContext).toHaveBeenCalledWith(album.uri, undefined, 4);
    expect(deps.messages).toContain('▶ Playing Meteora, from track 5');
  });

  it('rejects --track beyond the end of the album before playing', async () => {
    const deps = dependencies();
    vi.mocked(deps.search.searchAlbums).mockResolvedValue([album]);

    await expect(run(['play', 'album', 'Meteora', '--first', '--track', '14'], deps)).rejects.toThrow(
      '"Meteora" has 13 tracks. Choose a track from 1 to 13.',
    );
    expect(deps.player.playContext).not.toHaveBeenCalled();
  });

  it('says an empty playlist has no tracks when --track is given', async () => {
    const deps = dependencies();
    vi.mocked(deps.search.searchPlaylists).mockResolvedValue([{ ...playlist, totalTracks: 0 }]);

    await expect(run(['play', 'playlist', 'Workout', '--first', '--track', '1'], deps)).rejects.toThrow(
      '"Workout" has no tracks to play.',
    );
    expect(deps.player.playContext).not.toHaveBeenCalled();
  });

  it('rejects --track for tracks and artists without searching', async () => {
    const deps = dependencies();

    await expect(run(['play', 'Numb', '--track', '2'], deps)).rejects.toThrow(
      '--track works only with an album, playlist, podcast, or audiobook',
    );
    await expect(run(['play', 'artist', 'Linkin Park', '--track', '2'], deps)).rejects.toThrow(
      '--track works only with an album, playlist, podcast, or audiobook',
    );
    expect(deps.search.searchTracks).not.toHaveBeenCalled();
    expect(deps.search.searchArtists).not.toHaveBeenCalled();
  });

  it('rejects a --track value that is not a positive whole number', async () => {
    const deps = dependencies();

    for (const value of ['0', '-1', '2.5', 'five']) {
      await expect(run(['play', 'album', 'Meteora', '--track', value], deps)).rejects.toThrow(
        'Track number must be a whole number from 1.',
      );
    }
    expect(deps.search.searchAlbums).not.toHaveBeenCalled();
  });

  it('supports explicit track playback and preserves quoted context-prefixed queries', async () => {
    const deps = dependencies();
    vi.mocked(deps.search.searchTracks).mockResolvedValue([track]);

    await run(['play', 'track', 'Numb', '--first'], deps);
    await run(['play', 'album version', '--first'], deps);

    expect(deps.search.searchTracks).toHaveBeenNthCalledWith(1, 'Numb');
    expect(deps.search.searchTracks).toHaveBeenNthCalledWith(2, 'album version');
    expect(deps.player.playTrack).toHaveBeenCalledTimes(2);
  });

  it('shows album and artist details', async () => {
    const deps = dependencies();
    vi.mocked(deps.search.searchAlbums).mockResolvedValue([album]);
    vi.mocked(deps.catalog.getAlbum).mockResolvedValue({ ...album, tracks: [track] });
    vi.mocked(deps.search.searchArtists).mockResolvedValue([artist]);
    vi.mocked(deps.catalog.getArtist).mockResolvedValue(artist);

    await run(['album', 'Meteora', '--first'], deps);
    await run(['artist', 'Linkin Park', '--first'], deps);

    expect(deps.catalog.getAlbum).toHaveBeenCalledWith(album.id);
    expect(deps.catalog.getArtist).toHaveBeenCalledWith(artist.id);
    expect(deps.messages.join('\n')).toContain('Meteora — Linkin Park');
    expect(deps.messages.join('\n')).toContain('Linkin Park');
  });

  it('offers album playback or individual track playback after inspection', async () => {
    const deps = dependencies();
    vi.mocked(deps.search.searchAlbums).mockResolvedValue([album]);
    vi.mocked(deps.catalog.getAlbum).mockResolvedValue({ ...album, tracks: [track] });
    deps.chooseAlbumAction.mockResolvedValueOnce('play-album').mockResolvedValueOnce('play-track');
    deps.chooseTrack.mockResolvedValue(track);

    await run(['album', 'Meteora', '--first'], deps);
    await run(['album', 'Meteora', '--first'], deps);

    expect(deps.player.playContext).toHaveBeenCalledWith(album.uri);
    expect(deps.player.playTrack).toHaveBeenCalledWith(track.uri);
  });

  it('allows selecting an album after inspecting an artist', async () => {
    const deps = dependencies();
    vi.mocked(deps.search.searchArtists).mockResolvedValue([artist]);
    vi.mocked(deps.catalog.getArtist).mockResolvedValue(artist);
    vi.mocked(deps.catalog.getArtistAlbumsPage).mockResolvedValue({
      items: [album],
      nextToken: { offset: 10 },
      total: 20,
    });
    vi.mocked(deps.catalog.getAlbum).mockResolvedValue({ ...album, tracks: [track] });
    deps.chooseArtistAction.mockResolvedValue('select-album');
    deps.choosePageAction.mockResolvedValue({ type: 'select', index: 0 });
    deps.chooseAlbumAction.mockResolvedValue('play-album');

    await run(['artist', 'Linkin Park', '--first'], deps);

    expect(deps.catalog.getArtistAlbumsPage).toHaveBeenCalledWith(artist.id, undefined, 10);
    expect(deps.catalog.getArtistAlbumsPage).toHaveBeenCalledOnce();
    expect(deps.player.playContext).toHaveBeenCalledWith(album.uri);
  });

  it('returns to the cached artist album list after choosing Back to albums', async () => {
    const deps = dependencies();
    const secondAlbum = {
      ...album,
      id: 'album-2',
      uri: 'spotify:album:album-2',
      name: 'Minutes to Midnight',
    };
    const albums = [album, secondAlbum];
    vi.mocked(deps.search.searchArtists).mockResolvedValue([artist]);
    vi.mocked(deps.catalog.getArtist).mockResolvedValue(artist);
    vi.mocked(deps.catalog.getArtistAlbumsPage).mockResolvedValue({
      items: albums,
      nextToken: null,
      total: albums.length,
    });
    vi.mocked(deps.catalog.getAlbum)
      .mockResolvedValueOnce({ ...album, tracks: [track] })
      .mockResolvedValueOnce({ ...secondAlbum, tracks: [track] });
    deps.chooseArtistAction.mockResolvedValue('select-album');
    deps.choosePageAction
      .mockResolvedValueOnce({ type: 'select', index: 0 })
      .mockResolvedValueOnce({ type: 'select', index: 1 });
    deps.chooseAlbumAction.mockResolvedValueOnce('back').mockResolvedValueOnce('play-album');

    await run(['artist', 'Linkin Park', '--first'], deps);

    expect(deps.catalog.getArtistAlbumsPage).toHaveBeenCalledOnce();
    expect(deps.choosePageAction).toHaveBeenCalledTimes(2);
    expect(deps.chooseAlbumAction).toHaveBeenNthCalledWith(1, { allowBack: true });
    expect(deps.player.playContext).toHaveBeenCalledWith(secondAlbum.uri);
  });

  it('lists and displays the user playlists', async () => {
    const deps = dependencies();
    vi.mocked(deps.playlist.listPlaylists).mockResolvedValue([playlist]);
    vi.mocked(deps.playlist.getPlaylistByNumber).mockResolvedValue(playlist);
    vi.mocked(deps.playlist.listPlaylistsPage).mockResolvedValue({
      items: [playlist],
      nextToken: null,
      total: 1,
    });
    deps.choosePlaylistAction.mockResolvedValue('play-playlist');
    await run(['playlist', 'list'], deps);
    await run(['playlist', 'work', '--first'], deps);
    await run(['playlist', '1'], deps);
    await run(['play', 'playlist', '1'], deps);

    expect(deps.playlist.getPlaylist).not.toHaveBeenCalled();
    expect(deps.playlist.listPlaylists).toHaveBeenCalledWith(50);
    expect(deps.player.playContext).toHaveBeenCalledWith(playlist.uri);
    expect(deps.messages.join('\n')).toContain('Workout — Bruno · 1 item');
  });

  it('adds the current track to a selected playlist', async () => {
    const deps = dependencies();
    vi.mocked(deps.player.getCurrentPlayback).mockResolvedValue({
      kind: 'track',
      isPlaying: true,
      progressMs: 1_000,
      track,
    });
    vi.mocked(deps.playlist.getPlaylistByNumber).mockResolvedValue(playlist);

    await run(['playlist', 'add', '1'], deps);

    expect(deps.playlist.addItems).toHaveBeenCalledWith(playlist.id, [track.uri]);
    expect(deps.messages).toContain('✓ Added Numb — Linkin Park to Workout');
  });

  it('continues paginated name lookup beyond the first 50 playlists', async () => {
    const deps = dependencies();
    vi.mocked(deps.player.getCurrentPlayback).mockResolvedValue({
      kind: 'track',
      isPlaying: true,
      progressMs: 1_000,
      track,
    });
    vi.mocked(deps.playlist.listPlaylistsPage)
      .mockResolvedValueOnce({ items: [], nextToken: { offset: 50 }, total: 51 })
      .mockResolvedValueOnce({ items: [playlist], nextToken: null, total: 51 });

    await run(['playlist', 'add', 'Workout', '--first'], deps);

    expect(deps.playlist.listPlaylistsPage).toHaveBeenNthCalledWith(1, undefined, 50);
    expect(deps.playlist.listPlaylistsPage).toHaveBeenNthCalledWith(2, { offset: 50 }, 50);
    expect(deps.playlist.addItems).toHaveBeenCalledWith(playlist.id, [track.uri]);
  });

  it('requires a playlist outside a TTY and supports interactive paginated selection', async () => {
    const deps = dependencies();
    vi.mocked(deps.player.getCurrentPlayback).mockResolvedValue({
      kind: 'track',
      isPlaying: true,
      progressMs: 1_000,
      track,
    });

    await expect(run(['playlist', 'add'], deps)).rejects.toThrow(
      'A playlist number or name is required outside an interactive terminal.',
    );

    deps.isInteractive = true;
    vi.mocked(deps.playlist.listPlaylistsPage).mockResolvedValue({
      items: [playlist],
      nextToken: null,
      total: 1,
    });
    deps.choosePageAction.mockResolvedValue({ type: 'select', index: 0 });
    await run(['playlist', 'add'], deps);

    expect(deps.playlist.addItems).toHaveBeenCalledWith(playlist.id, [track.uri]);
  });

  it('plays a playlist selected from the paginated playlist list', async () => {
    const deps = dependencies();
    vi.mocked(deps.playlist.listPlaylistsPage).mockResolvedValue({
      items: [playlist],
      nextToken: null,
      total: 1,
    });
    deps.choosePageAction.mockResolvedValue({ type: 'select', index: 0 });

    await run(['playlist', 'list'], deps);

    expect(deps.playlist.listPlaylistsPage).toHaveBeenCalledWith(undefined, 20);
    expect(deps.player.playContext).toHaveBeenCalledWith(playlist.uri);
    expect(deps.messages).toContain('▶ Playing playlist Workout');
  });

  it('browses playlist tracks and plays a selection from a later page', async () => {
    const deps = dependencies();
    const secondTrack = {
      ...track,
      id: '2',
      uri: 'spotify:track:2',
      name: 'Faint',
    };
    vi.mocked(deps.playlist.listPlaylists).mockResolvedValue([playlist]);
    vi.mocked(deps.playlist.getPlaylistItemsPage)
      .mockResolvedValueOnce({
        items: [track],
        nextToken: { offset: 50 },
        total: 51,
      })
      .mockResolvedValueOnce({
        items: [secondTrack],
        nextToken: null,
        total: 51,
      });
    deps.choosePlaylistAction.mockResolvedValue('select-track');
    deps.choosePageAction
      .mockResolvedValueOnce({ type: 'next' })
      .mockResolvedValueOnce({ type: 'select', index: 0 });

    await run(['playlist', 'work', '--first'], deps);

    expect(deps.playlist.getPlaylistItemsPage).toHaveBeenNthCalledWith(
      1,
      playlist.id,
      undefined,
      50,
    );
    expect(deps.playlist.getPlaylistItemsPage).toHaveBeenNthCalledWith(
      2,
      playlist.id,
      { offset: 50 },
      50,
    );
    expect(deps.player.playTrack).toHaveBeenCalledWith(secondTrack.uri);
  });

  it('rejects an out-of-range playlist number', async () => {
    const deps = dependencies();
    vi.mocked(deps.playlist.getPlaylistByNumber).mockResolvedValue(null);

    await expect(run(['playlist', '2'], deps)).rejects.toThrow(
      'Playlist number 2 is out of range',
    );
  });

  it('shows and controls shuffle and repeat modes', async () => {
    const deps = dependencies();
    vi.mocked(deps.player.getShuffleState).mockResolvedValue(true);
    vi.mocked(deps.player.getRepeatState).mockResolvedValue('track');

    await run(['shuffle'], deps);
    await run(['shuffle', 'on'], deps);
    await run(['repeat'], deps);
    await run(['repeat', 'context'], deps);

    expect(deps.player.getShuffleState).toHaveBeenCalledOnce();
    expect(deps.player.getRepeatState).toHaveBeenCalledOnce();
    expect(deps.messages).toContain('🔀 Shuffle: on');
    expect(deps.messages).toContain('🔁 Repeat: track');
    expect(deps.player.setShuffle).toHaveBeenCalledWith(true);
    expect(deps.player.setRepeat).toHaveBeenCalledWith('context');
  });

  it('lists, likes, and unlikes library tracks', async () => {
    const deps = dependencies();
    vi.mocked(deps.library.getLikedTracksPage).mockResolvedValue({
      items: [{ addedAt: '2026-09-05T00:00:00Z', track }],
      nextToken: null,
      total: 1,
    });
    vi.mocked(deps.library.saveCurrentItem).mockResolvedValue({ kind: 'track', track });
    vi.mocked(deps.library.removeCurrentItem).mockResolvedValue({ kind: 'track', track });

    await run(['library', 'tracks'], deps);
    await run(['like'], deps);
    await run(['unlike'], deps);

    expect(deps.messages.join('\n')).toContain('♥ Liked Numb — Linkin Park');
    expect(deps.messages.join('\n')).toContain('♡ Unliked Numb — Linkin Park');
  });

  it('plays a selected liked track', async () => {
    const deps = dependencies();
    const likedTracks = [{ addedAt: '2026-09-05T00:00:00Z', track }];
    vi.mocked(deps.library.getLikedTracksPage).mockResolvedValue({
      items: likedTracks,
      nextToken: null,
      total: 1,
    });
    deps.choosePageAction.mockResolvedValue({ type: 'select', index: 0 });

    await run(['library', 'tracks'], deps);

    expect(deps.library.getLikedTracksPage).toHaveBeenCalledWith(undefined, 20);
    expect(deps.player.playTrack).toHaveBeenCalledWith(track.uri);
    expect(deps.messages).toContain('▶ Playing Numb — Linkin Park');
  });

  describe('commands from before 1.20.0', () => {
    it('runs an old name as its new command and names the new one only the first time', async () => {
      const deps = dependencies();
      const shown = new Set<string>();
      const withHints = {
        ...deps,
        shownHints: {
          read: async () => new Set(shown),
          add: async (hint: string) => { shown.add(hint); },
        },
      };
      vi.mocked(deps.library.getLikedTracksPage).mockResolvedValue({
        items: [{ addedAt: '2026-09-05T00:00:00Z', track }],
        nextToken: null,
        total: 1,
      });
      deps.choosePageAction.mockResolvedValue({ type: 'select', index: 0 });

      await runCli(['node', 'spoti', 'liked', '--limit', '5'], withHints);
      await runCli(['node', 'spoti', 'liked', '--limit', '5'], withHints);

      expect(deps.library.getLikedTracksPage).toHaveBeenCalledTimes(2);
      expect(deps.library.getLikedTracksPage).toHaveBeenCalledWith(undefined, 5);
      expect(deps.output.error).toHaveBeenCalledExactlyOnceWith(
        'spoti liked is now spoti library tracks. The old name keeps working.',
      );
    });

    it('keeps an old name working when the hint cannot be remembered', async () => {
      const deps = dependencies();
      const failing = {
        ...deps,
        shownHints: {
          read: () => Promise.reject(new Error('unreadable')),
          add: () => Promise.reject(new Error('read-only')),
        },
      };

      vi.mocked(deps.playlist.createPlaylist).mockResolvedValue({ ...playlist, name: 'Road trip' });

      await runCli(['node', 'spoti', 'playlist-create', 'Road', 'trip'], failing);

      expect(deps.playlist.createPlaylist).toHaveBeenCalledWith('Road trip', undefined);
    });

    it.each(Object.entries(LEGACY_COMMANDS))('maps %s to an existing command', (_legacy, [group, name]) => {
      const program = createProgram(dependencies());
      const groupCommand = program.commands.find((command) => command.name() === group);

      expect(groupCommand?.commands.map((command) => command.name())).toContain(name);
      expect(program.commands.map((command) => command.name())).not.toContain(_legacy);
    });
  });

  it('prints the playlist commands for a bare spoti playlist', async () => {
    const deps = dependencies();
    const written: string[] = [];
    const program = createProgram(deps).exitOverride();
    for (const command of program.commands) {
      command.configureOutput({ writeOut: (text) => written.push(text) });
    }

    await program.parseAsync(['node', 'spoti', 'playlist']);

    expect(written.join('')).toContain('Usage: spoti playlist|pl [options] [command]');
    expect(written.join('')).toMatch(/create \[options\] <name\.\.\.>/);
    expect(deps.playlist.listPlaylists).not.toHaveBeenCalled();
  });

  it('loads and selects a later liked-tracks page', async () => {
    const deps = dependencies();
    const secondTrack = {
      ...track,
      id: '2',
      uri: 'spotify:track:2',
      name: 'Faint',
    };
    vi.mocked(deps.library.getLikedTracksPage)
      .mockResolvedValueOnce({
        items: [{ addedAt: '2026-09-05T00:00:00Z', track }],
        nextToken: { offset: 1 },
        total: 2,
      })
      .mockResolvedValueOnce({
        items: [{ addedAt: '2026-09-04T00:00:00Z', track: secondTrack }],
        nextToken: null,
        total: 2,
      });
    deps.choosePageAction
      .mockResolvedValueOnce({ type: 'next' })
      .mockResolvedValueOnce({ type: 'select', index: 0 });

    await run(['library', 'tracks', '--limit', '1'], deps);

    expect(deps.library.getLikedTracksPage).toHaveBeenNthCalledWith(1, undefined, 1);
    expect(deps.library.getLikedTracksPage).toHaveBeenNthCalledWith(2, { offset: 1 }, 1);
    expect(deps.player.playTrack).toHaveBeenCalledWith(secondTrack.uri);
    expect(deps.messages.join('\n')).toContain('Liked tracks — page 2 · 2-2 of 2');
  });

  describe('podcasts', () => {
    const show: Show = { id: 'show-1', uri: 'spotify:show:show-1', name: 'The Rest Is History', totalEpisodes: 746, hasVideo: false };
    const latest: Episode = {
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

    it('plays the latest episode of a searched podcast, or the --track numbered one', async () => {
      const deps = dependencies();
      vi.mocked(deps.search.searchShows).mockResolvedValue([show]);
      vi.mocked(deps.catalog.getShowEpisode).mockResolvedValue(latest);

      await run(['play', 'show', 'rest', 'is', 'history', '--first', '--no-watch'], deps);
      await run(['play', 'podcast', 'rest', '--first', '--track', '3', '--no-watch'], deps);

      expect(deps.search.searchShows).toHaveBeenCalledWith('rest is history');
      expect(deps.catalog.getShowEpisode).toHaveBeenNthCalledWith(1, show, 1);
      expect(deps.catalog.getShowEpisode).toHaveBeenNthCalledWith(2, show, 3);
      expect(deps.player.playEpisode).toHaveBeenCalledWith(latest);
      expect(deps.messages).toEqual([
        '▶ Playing 727. Age of Extinction — The Rest Is History',
        '▶ Playing 727. Age of Extinction — The Rest Is History, episode 3',
      ]);
    });

    it('fails with an explanation when Spotify does not start a video podcast episode', async () => {
      const deps = dependencies();
      vi.mocked(deps.search.searchShows).mockResolvedValue([{ ...show, hasVideo: true }]);
      vi.mocked(deps.catalog.getShowEpisode).mockResolvedValue({ ...latest, hasVideo: true });
      vi.mocked(deps.player.confirmEpisodeStarted).mockRejectedValue(new EpisodeNotStartedError('DESKTOP-8A1U47A'));

      await expect(run(['play', 'show', 'flow', '--first', '--no-watch'], deps)).rejects.toThrow(
        'Spotify on DESKTOP-8A1U47A did not start this video podcast. It starts video podcasts for other apps only after you have played something in the Spotify app yourself since opening it.',
      );
      expect(deps.player.playEpisode).toHaveBeenCalledOnce();
      expect(deps.messages).toEqual([]);
    });

    it('explains a missing episode number without starting playback', async () => {
      const deps = dependencies();
      vi.mocked(deps.search.searchShows).mockResolvedValue([show]);
      vi.mocked(deps.catalog.getShowEpisode).mockResolvedValue(null);

      await expect(run(['play', 'show', 'rest', '--first', '--track', '900'], deps)).rejects.toThrow(
        '"The Rest Is History" has no episode 900. To list its episodes, run: spoti podcast The Rest Is History',
      );
      expect(deps.player.playEpisode).not.toHaveBeenCalled();
    });

    it('plays a searched episode', async () => {
      const deps = dependencies();
      const found: Episode = { ...latest, show: '' };
      delete found.showUri;
      vi.mocked(deps.search.searchEpisodes).mockResolvedValue([found]);
      vi.mocked(deps.chooseEpisode).mockResolvedValue(found);

      await run(['play', 'episode', 'age', 'of', 'extinction', '--no-watch'], deps);

      expect(deps.chooseEpisode).toHaveBeenCalledWith([found]);
      expect(deps.player.playEpisode).toHaveBeenCalledWith(found);
      expect(deps.messages).toEqual(['▶ Playing 727. Age of Extinction']);
    });

    it('lists the episodes of a searched podcast and plays the selected one', async () => {
      const deps = dependencies();
      vi.mocked(deps.search.searchShows).mockResolvedValue([show]);
      vi.mocked(deps.chooseShow).mockResolvedValue(show);
      vi.mocked(deps.catalog.getShowEpisodesPage).mockResolvedValue({ items: [latest], nextToken: null, total: 746 });
      deps.choosePageAction.mockResolvedValue({ type: 'select', index: 0 });

      await run(['podcast', 'rest'], deps);

      expect(deps.catalog.getShowEpisodesPage).toHaveBeenCalledWith(show, undefined, 10);
      expect(deps.messages[0]).toContain('The Rest Is History episodes — page 1 · 1-1 of 746');
      expect(deps.messages[0]).toContain('1. 727. Age of Extinction · 2026-11-30 · 1:16:20 · stopped at 10:00');
      expect(deps.player.playEpisode).toHaveBeenCalledWith(latest);
    });

    it('browses saved podcasts into their episodes, and saved episodes', async () => {
      const deps = dependencies();
      vi.mocked(deps.library.getSavedShowsPage).mockResolvedValue({ items: [show], nextToken: null, total: 1 });
      vi.mocked(deps.catalog.getShowEpisodesPage).mockResolvedValue({ items: [latest], nextToken: null });
      vi.mocked(deps.library.getSavedEpisodesPage).mockResolvedValue({
        items: [{ ...latest, resumePoint: { positionMs: 0, fullyPlayed: true } }],
        nextToken: null,
        total: 1,
      });
      deps.choosePageAction.mockResolvedValue({ type: 'select', index: 0 });

      await run(['library', 'podcasts', '--limit', '5'], deps);
      await run(['library', 'episodes'], deps);

      expect(deps.library.getSavedShowsPage).toHaveBeenCalledWith(undefined, 5);
      expect(deps.messages[0]).toContain('1. The Rest Is History · 746 episodes');
      expect(deps.library.getSavedEpisodesPage).toHaveBeenCalledWith(undefined, 20);
      expect(deps.messages.join('\n')).toContain(
        '1. 727. Age of Extinction — The Rest Is History · 2026-11-30 · 1:16:20 · played',
      );
      expect(deps.player.playEpisode).toHaveBeenCalledTimes(2);
    });

    it('saves and removes a searched podcast', async () => {
      const deps = dependencies();
      vi.mocked(deps.search.searchShows).mockResolvedValue([show]);

      await run(['save', 'podcast', 'rest', '--first'], deps);
      await run(['unsave', 'podcast', 'rest', '--first'], deps);

      expect(deps.library.saveItem).toHaveBeenCalledWith(show.uri);
      expect(deps.library.removeItem).toHaveBeenCalledWith(show.uri);
      expect(deps.messages).toEqual([
        '✓ Saved podcast The Rest Is History',
        '✓ Removed podcast The Rest Is History',
      ]);
    });
  });

  describe('audiobooks', () => {
    const book: Audiobook = {
      id: 'book-1',
      uri: 'spotify:show:book-1',
      name: 'The Alaskans',
      authors: ['Steven Rinella'],
      totalChapters: 14,
    };
    const chapter: Episode = {
      id: 'ch-2',
      uri: 'spotify:episode:ch-2',
      name: 'Chapter 1: Sourdoughs',
      show: book.name,
      showUri: book.uri,
      isAudiobookChapter: true,
      durationMs: 1_800_000,
      resumePoint: { positionMs: 63_868, fullyPlayed: false },
    };

    it('continues a searched audiobook where the listener stopped, or at the --track numbered chapter', async () => {
      const deps = dependencies();
      vi.mocked(deps.search.searchAudiobooks).mockResolvedValue([book]);
      vi.mocked(deps.catalog.getAudiobookChapterToResume).mockResolvedValue({ chapter, number: 3 });
      vi.mocked(deps.catalog.getAudiobookChapter).mockResolvedValue(chapter);

      await run(['play', 'audiobook', 'alaskans', '--first', '--no-watch'], deps);
      await run(['play', 'audiobook', 'alaskans', '--first', '--track', '3', '--no-watch'], deps);

      expect(deps.catalog.getAudiobookChapterToResume).toHaveBeenCalledWith(book);
      expect(deps.catalog.getAudiobookChapter).toHaveBeenCalledWith(book, 3);
      expect(deps.player.playEpisode).toHaveBeenCalledTimes(2);
      expect(deps.player.playEpisode).toHaveBeenCalledWith(chapter);
      expect(deps.messages).toEqual([
        '▶ Playing Chapter 1: Sourdoughs — The Alaskans, chapter 3',
        '▶ Playing Chapter 1: Sourdoughs — The Alaskans, chapter 3',
      ]);
    });

    it('explains a missing chapter number without starting playback', async () => {
      const deps = dependencies();
      vi.mocked(deps.search.searchAudiobooks).mockResolvedValue([book]);
      vi.mocked(deps.catalog.getAudiobookChapter).mockResolvedValue(null);

      await expect(run(['play', 'audiobook', 'alaskans', '--first', '--track', '99'], deps)).rejects.toThrow(
        '"The Alaskans" has no chapter 99. To list its chapters, run: spoti audiobook The Alaskans',
      );
      expect(deps.player.playEpisode).not.toHaveBeenCalled();
    });

    it('reports when no audiobook matches, as in markets without audiobooks', async () => {
      const deps = dependencies();
      vi.mocked(deps.search.searchAudiobooks).mockResolvedValue([]);

      await run(['audiobook', 'alaskans'], deps);

      expect(deps.messages).toEqual(['No audiobooks found for "alaskans".']);
    });

    it('lists the chapters of a searched audiobook and plays the selected one', async () => {
      const deps = dependencies();
      vi.mocked(deps.search.searchAudiobooks).mockResolvedValue([book]);
      vi.mocked(deps.chooseAudiobook).mockResolvedValue(book);
      vi.mocked(deps.catalog.getAudiobookChaptersPage).mockResolvedValue({ items: [chapter], nextToken: null, total: 14 });
      deps.choosePageAction.mockResolvedValue({ type: 'select', index: 0 });

      await run(['audiobook', 'alaskans'], deps);

      expect(deps.catalog.getAudiobookChaptersPage).toHaveBeenCalledWith(book, undefined, 10);
      expect(deps.messages[0]).toContain('The Alaskans chapters — page 1 · 1-1 of 14');
      expect(deps.messages[0]).toContain('1. Chapter 1: Sourdoughs · 30:00 · stopped at 1:03');
      expect(deps.player.playEpisode).toHaveBeenCalledWith(chapter);
    });

    it('browses saved audiobooks into their chapters', async () => {
      const deps = dependencies();
      vi.mocked(deps.library.getSavedAudiobooksPage).mockResolvedValue({ items: [book], nextToken: null, total: 1 });
      vi.mocked(deps.catalog.getAudiobookChaptersPage).mockResolvedValue({ items: [chapter], nextToken: null });
      deps.choosePageAction.mockResolvedValue({ type: 'select', index: 0 });

      await run(['library', 'audiobooks', '-l', '5'], deps);

      expect(deps.library.getSavedAudiobooksPage).toHaveBeenCalledWith(undefined, 5);
      expect(deps.messages[0]).toContain('1. The Alaskans — Steven Rinella · 14 chapters');
      expect(deps.player.playEpisode).toHaveBeenCalledWith(chapter);
    });

    it('saves and removes a searched audiobook', async () => {
      const deps = dependencies();
      vi.mocked(deps.search.searchAudiobooks).mockResolvedValue([book]);

      await run(['save', 'audiobook', 'alaskans', '--first'], deps);
      await run(['unsave', 'audiobook', 'alaskans', '--first'], deps);

      expect(deps.library.saveItem).toHaveBeenCalledWith(book.uri);
      expect(deps.library.removeItem).toHaveBeenCalledWith(book.uri);
      expect(deps.messages).toEqual(['✓ Saved audiobook The Alaskans', '✓ Removed audiobook The Alaskans']);
    });
  });

  it('lists saved albums and plays the selected one', async () => {
    const deps = dependencies();
    vi.mocked(deps.library.getSavedAlbumsPage).mockResolvedValue({
      items: [{ addedAt: '2026-09-05T00:00:00Z', album }],
      nextToken: null,
      total: 1,
    });
    deps.choosePageAction.mockResolvedValue({ type: 'select', index: 0 });

    await run(['library', 'albums', '--limit', '5'], deps);

    expect(deps.library.getSavedAlbumsPage).toHaveBeenCalledWith(undefined, 5);
    expect(deps.messages[0]).toContain('Saved albums — page 1 · 1-1 of 1');
    expect(deps.messages[0]).toContain('1. Meteora — Linkin Park · 13 tracks');
    expect(deps.player.playContext).toHaveBeenCalledWith(album.uri);
    expect(deps.messages).toContain('▶ Playing album Meteora');
  });

  it('follows the cursor to a later followed-artists page and plays the selection', async () => {
    const deps = dependencies();
    const second: Artist = { id: 'artist-2', uri: 'spotify:artist:artist-2', name: 'Deftones' };
    vi.mocked(deps.library.getFollowedArtistsPage)
      .mockResolvedValueOnce({ items: [artist], nextToken: { after: 'artist-1' }, total: 2 })
      .mockResolvedValueOnce({ items: [second], nextToken: null, total: 2 });
    deps.choosePageAction
      .mockResolvedValueOnce({ type: 'next' })
      .mockResolvedValueOnce({ type: 'select', index: 0 });

    await run(['library', 'artists', '-l', '1'], deps);

    expect(deps.library.getFollowedArtistsPage).toHaveBeenNthCalledWith(1, undefined, 1);
    expect(deps.library.getFollowedArtistsPage).toHaveBeenNthCalledWith(2, { after: 'artist-1' }, 1);
    expect(deps.messages.join('\n')).toContain('Followed artists — page 2 · 2-2 of 2');
    expect(deps.player.playContext).toHaveBeenCalledWith(second.uri);
    expect(deps.messages).toContain('▶ Playing artist Deftones');
  });

  it('saves and removes a searched album', async () => {
    const deps = dependencies();
    vi.mocked(deps.search.searchAlbums).mockResolvedValue([album]);

    await run(['save', 'album', 'meteora', '--first'], deps);
    await run(['unsave', 'album', 'meteora', '--first'], deps);

    expect(deps.search.searchAlbums).toHaveBeenCalledWith('meteora');
    expect(deps.library.saveItem).toHaveBeenCalledExactlyOnceWith(album.uri);
    expect(deps.library.removeItem).toHaveBeenCalledExactlyOnceWith(album.uri);
    expect(deps.messages).toEqual(['✓ Saved album Meteora', '✓ Removed album Meteora']);
  });

  it('lets the user pick which searched album to save', async () => {
    const deps = dependencies();
    const other = { ...album, id: 'album-2', uri: 'spotify:album:album-2', name: 'Hybrid Theory' };
    vi.mocked(deps.search.searchAlbums).mockResolvedValue([album, other]);
    deps.chooseAlbum.mockResolvedValue(other);

    await run(['save', 'album', 'linkin', 'park'], deps);

    expect(deps.search.searchAlbums).toHaveBeenCalledWith('linkin park');
    expect(deps.library.saveItem).toHaveBeenCalledWith(other.uri);
    expect(deps.messages).toEqual(['✓ Saved album Hybrid Theory']);
  });

  it('follows and unfollows a searched artist', async () => {
    const deps = dependencies();
    vi.mocked(deps.search.searchArtists).mockResolvedValue([artist]);

    await run(['follow', 'artist', 'linkin', 'park', '--first'], deps);
    await run(['unfollow', 'artist', 'linkin', 'park', '--first'], deps);

    expect(deps.library.saveItem).toHaveBeenCalledExactlyOnceWith(artist.uri);
    expect(deps.library.removeItem).toHaveBeenCalledExactlyOnceWith(artist.uri);
    expect(deps.messages).toEqual([
      '✓ Followed artist Linkin Park',
      '✓ Unfollowed artist Linkin Park',
    ]);
  });

  it('follows a searched playlist', async () => {
    const deps = dependencies();
    vi.mocked(deps.search.searchPlaylists).mockResolvedValue([{ ...playlist, ownerId: 'someone-else' }]);

    await run(['follow', 'playlist', 'workout', '--first'], deps);

    expect(deps.library.saveItem).toHaveBeenCalledExactlyOnceWith(playlist.uri);
    expect(deps.messages).toEqual(['✓ Followed playlist Workout']);
  });

  it('unfollows a followed playlist chosen by name or number', async () => {
    const deps = dependencies();
    const followed = { ...playlist, ownerId: 'someone-else', name: 'Focus' };
    vi.mocked(deps.auth.getCurrentUser).mockResolvedValue({ id: 'user-1', displayName: 'Bruno' });
    vi.mocked(deps.playlist.listPlaylists).mockResolvedValue([playlist, followed]);
    vi.mocked(deps.playlist.getPlaylistByNumber).mockResolvedValue(followed);

    await run(['unfollow', 'playlist', 'focus', '--first'], deps);
    await run(['unfollow', 'playlist', '2'], deps);

    expect(deps.library.removeItem).toHaveBeenCalledTimes(2);
    expect(deps.library.removeItem).toHaveBeenCalledWith(followed.uri);
    expect(deps.messages).toEqual(['✓ Unfollowed playlist Focus', '✓ Unfollowed playlist Focus']);
  });

  it('refuses to unfollow a playlist the user owns', async () => {
    const deps = dependencies();
    vi.mocked(deps.auth.getCurrentUser).mockResolvedValue({ id: 'user-1', displayName: 'Bruno' });
    vi.mocked(deps.playlist.listPlaylists).mockResolvedValue([playlist]);

    await expect(run(['unfollow', 'playlist', 'workout', '--first'], deps)).rejects.toThrow(
      'You own Workout. spoti does not unfollow playlists you own, because Spotify treats that as deleting the playlist.',
    );
    expect(deps.library.removeItem).not.toHaveBeenCalled();
  });

  it.each([
    [['save', 'artist', 'x'], 'Choose what to save: album, podcast, or audiobook.'],
    [['unsave', 'playlist', 'x'], 'Choose what to unsave: album, podcast, or audiobook.'],
    [['follow', 'album', 'x'], 'Choose what to follow: artist or playlist.'],
    [['unfollow', 'track', 'x'], 'Choose what to unfollow: artist or playlist.'],
  ])('rejects the unsupported library target in %j before searching', async (args, message) => {
    const deps = dependencies();

    await expect(run(args, deps)).rejects.toThrow(message);
    expect(deps.search.searchAlbums).not.toHaveBeenCalled();
    expect(deps.library.saveItem).not.toHaveBeenCalled();
    expect(deps.library.removeItem).not.toHaveBeenCalled();
  });

  it('reports a library search with no results without writing', async () => {
    const deps = dependencies();
    vi.mocked(deps.search.searchArtists).mockResolvedValue([]);

    await run(['follow', 'artist', 'nobody'], deps);

    expect(deps.messages).toEqual(['No artists found for "nobody".']);
    expect(deps.library.saveItem).not.toHaveBeenCalled();
  });

  it('does not write when the album selection is cancelled', async () => {
    const deps = dependencies();
    vi.mocked(deps.search.searchAlbums).mockResolvedValue([album]);
    deps.chooseAlbum.mockResolvedValue(null);

    await run(['save', 'album', 'meteora'], deps);

    expect(deps.messages).toEqual(['Selection cancelled.']);
    expect(deps.library.saveItem).not.toHaveBeenCalled();
  });

  it('shows Spotify-provided names on one sanitized line', async () => {
    const deps = dependencies();
    vi.mocked(deps.search.searchAlbums).mockResolvedValue([
      { ...album, name: 'Meteora\u001b[31m\nforged' },
    ]);

    await run(['save', 'album', 'meteora', '--first'], deps);

    expect(deps.messages).toEqual(['✓ Saved album Meteora forged']);
  });

  it('lists recently played tracks', async () => {
    const deps = dependencies();
    vi.mocked(deps.recent.getRecentlyPlayedPage).mockResolvedValue({
      items: [{ playedAt: '2026-09-05T00:00:00Z', track }],
      nextToken: null,
    });

    await run(['library', 'recent', '--limit', '5'], deps);

    expect(deps.recent.getRecentlyPlayedPage).toHaveBeenCalledWith(undefined, 5);
    expect(deps.messages[0]).toContain('played 2026-09-05T00:00:00Z');
  });

  it('plays a selected recently played track', async () => {
    const deps = dependencies();
    const recentTracks = [{ playedAt: '2026-09-05T00:00:00Z', track }];
    vi.mocked(deps.recent.getRecentlyPlayedPage).mockResolvedValue({
      items: recentTracks,
      nextToken: null,
    });
    deps.choosePageAction.mockResolvedValue({ type: 'select', index: 0 });

    await run(['library', 'recent'], deps);

    expect(deps.recent.getRecentlyPlayedPage).toHaveBeenCalledWith(undefined, 20);
    expect(deps.player.playTrack).toHaveBeenCalledWith(track.uri);
    expect(deps.messages).toContain('▶ Playing Numb — Linkin Park');
  });

  it('checks for updates without installing', async () => {
    const deps = dependencies();
    vi.mocked(deps.update.checkForeground).mockResolvedValue({
      status: 'update-available',
      currentVersion: '0.2.0',
      latestVersion: '0.3.0',
      checkedAt: 1,
      source: 'registry',
    });

    await run(['update', '--check'], deps);

    expect(deps.update.installLatest).not.toHaveBeenCalled();
    expect(deps.messages).toContain('Update available: 0.2.0 → 0.3.0');
  });

  it('installs an update only after confirmation', async () => {
    const deps = dependencies();
    vi.mocked(deps.update.checkForeground).mockResolvedValue({
      status: 'update-available',
      currentVersion: '0.2.0',
      latestVersion: '0.3.0',
      checkedAt: 1,
      source: 'registry',
    });
    deps.confirmUpdate.mockResolvedValue(true);

    await run(['update'], deps);

    expect(deps.update.installLatest).toHaveBeenCalledWith(true, '0.3.0');
    expect(deps.messages).toContain("✓ Updated spoti to 0.3.0.\n\nSee what's new: spoti changelog");
  });

  it('records the update so the next run does not repeat the hint', async () => {
    const deps = dependencies();
    const versionHistory = {
      read: vi.fn().mockResolvedValue({ lastRunVersion: '0.2.0' }),
      write: vi.fn().mockResolvedValue(undefined),
    };
    Object.assign(deps, { versionHistory });
    vi.mocked(deps.update.checkForeground).mockResolvedValue({
      status: 'update-available',
      currentVersion: '0.2.0',
      latestVersion: '0.3.0',
      checkedAt: 1,
      source: 'registry',
    });
    deps.confirmUpdate.mockResolvedValue(true);

    await run(['update'], deps);

    expect(versionHistory.write).toHaveBeenCalledWith({
      lastRunVersion: '0.3.0',
      previousVersion: '0.2.0',
    });
  });
});
