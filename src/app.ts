import { Command } from 'commander';

import {
  formatChangelogSections,
  parseChangelog,
  readBundledChangelog,
  selectChangelogSections,
} from './changelog.js';
import type { AuthService } from './services/auth.service.js';
import type { CatalogService } from './services/catalog.service.js';
import type { DeviceService } from './services/device.service.js';
import {
  describeLibraryChange,
  LIBRARY_ITEM_WORDS,
  ownPlaylistUnfollowRefusal,
  type LibraryItemKind,
  type LibraryService,
} from './services/library.service.js';
import { EPISODE_LYRICS_MESSAGE, type LyricsService } from './services/lyrics.service.js';
import {
  nowPlayingItem,
  savableItem,
  type Album,
  type Artist,
  type Audiobook,
  type Episode,
  type NowPlaying,
  type Playlist,
  type RecentlyPlayedTrack,
  type SavedAlbum,
  type SavedTrack,
  type Show,
  type SpotifyContextType,
  type TopItemsRange,
  type Track,
} from './services/models.js';
import type { PlayerService } from './services/player.service.js';
import type { PlaylistService } from './services/playlist.service.js';
import type {
  ArtistCursorToken,
  OffsetToken,
  Page,
  RecentCursorToken,
} from './services/pagination.js';
import type { QueueService } from './services/queue.service.js';
import type { RecentService } from './services/recent.service.js';
import type { SearchService } from './services/search.service.js';
import {
  UPDATE_COMMAND,
  type UpdateService,
} from './services/update.service.js';
import {
  CONFIG_KEYS,
  parseConfigValue,
  type ConfigKey,
  type ConfigStore,
} from './storage/config.js';
import type { LastRemovalStore } from './storage/last-removal.js';
import type { ShownHintsStore } from './storage/shown-hints.js';
import { recordVersion, type VersionHistoryStore } from './storage/version-history.js';
import {
  describeNowPlaying,
  formatAlbum,
  formatAlbumDetail,
  formatArtistDetail,
  formatArtist,
  formatAudiobook,
  formatEpisode,
  formatLyrics,
  formatPlayback,
  formatPlaybackShort,
  formatPlaylist,
  formatPlaylistOverview,
  formatRecentlyPlayed,
  formatSavedTrack,
  formatShow,
  formatTrack,
  plainOutputStyles,
  sanitizeOneLineText,
  type Output,
  type OutputStyles,
} from './ui/output.js';
import {
  confirmPlaylistRemoval,
  confirmUpdate,
  confirmLogin,
  type promptSpotifyClientId,
  selectAlbum,
  selectAlbumAction,
  selectArtist,
  selectArtistAction,
  selectPageAction,
  selectPlaylist,
  selectPlaylistAction,
  selectTrack,
  selectShow,
  selectAudiobook,
  selectEpisode,
} from './ui/prompts.js';
import { generateCompletionScript, type CompletionShell } from './ui/completions.js';
import { withProgress, type ProgressRunner } from './ui/progress.js';
import {
  createPageBrowser,
  type PageActionPrompt,
  type PageView,
} from './ui/pagination.js';
import { watchPlayback, type PlaybackWatcher } from './ui/watch.js';
import { isCallbackPortFree } from './auth/callback.js';
import { formatDoctorChecks, runDoctorChecks } from './doctor.js';
import { createLoginFlow } from './login-flow.js';
import { AppError, AuthenticationRequiredError, ConfigurationError } from './utils/errors.js';
import { formatDuration } from './utils/time.js';
import { VERSION } from './version.js';

export interface AppDependencies {
  auth: AuthService;
  catalog: CatalogService;
  player: PlayerService;
  search: SearchService;
  playlist: PlaylistService;
  library: LibraryService;
  lyrics: LyricsService;
  recent: RecentService;
  device: DeviceService;
  queue: QueueService;
  update: UpdateService;
  config: ConfigStore;
  output: Output;
  chooseTrack?: typeof selectTrack;
  chooseAlbum?: typeof selectAlbum;
  chooseArtist?: typeof selectArtist;
  choosePlaylist?: typeof selectPlaylist;
  chooseShow?: typeof selectShow;
  chooseAudiobook?: typeof selectAudiobook;
  chooseEpisode?: typeof selectEpisode;
  choosePageAction?: typeof selectPageAction;
  chooseAlbumAction?: typeof selectAlbumAction;
  chooseArtistAction?: typeof selectArtistAction;
  choosePlaylistAction?: typeof selectPlaylistAction;
  requestSpotifyClientId?: typeof promptSpotifyClientId;
  environment?: NodeJS.ProcessEnv;
  versionHistory?: VersionHistoryStore;
  lastRemoval?: LastRemovalStore;
  shownHints?: ShownHintsStore;
  readChangelog?: () => Promise<string>;
  confirmLogin?: typeof confirmLogin;
  isCallbackPortFree?: typeof isCallbackPortFree;
  countSuccessfulSpotifyRequests?: () => number;
  confirmUpdate?: typeof confirmUpdate;
  confirmPlaylistRemoval?: typeof confirmPlaylistRemoval;
  progress?: ProgressRunner;
  styles?: OutputStyles;
  watchPlayback?: PlaybackWatcher;
  startTui?: () => Promise<void>;
  openExternal?: (url: string) => Promise<unknown>;
  isInteractive?: boolean;
}

const COMMANDS_WITHOUT_LOGIN_RETRY = new Set(['login', 'logout', 'setup', 'status', 'interactive', 'i']);

/** Commands from before 1.20.0, and the words that replace them. They keep working, hidden from help. */
export const LEGACY_COMMANDS: Readonly<Record<string, readonly [string, string]>> = {
  playlists: ['playlist', 'list'],
  pls: ['playlist', 'list'],
  'playlist-create': ['playlist', 'create'],
  'playlist-edit': ['playlist', 'edit'],
  'playlist-move': ['playlist', 'move'],
  'playlist-remove': ['playlist', 'remove'],
  undo: ['playlist', 'undo'],
  add: ['playlist', 'add'],
  liked: ['library', 'tracks'],
  albums: ['library', 'albums'],
  following: ['library', 'artists'],
  podcasts: ['library', 'podcasts'],
  episodes: ['library', 'episodes'],
  audiobooks: ['library', 'audiobooks'],
  recent: ['library', 'recent'],
  rec: ['library', 'recent'],
};

/** Runs an old command as its new one, and names the new one the first time each old name is used. */
async function translateLegacyCommand(
  argv: readonly string[],
  dependencies: AppDependencies,
): Promise<readonly string[]> {
  const name = argv[2] ?? '';
  const replacement = Object.hasOwn(LEGACY_COMMANDS, name) ? LEGACY_COMMANDS[name] : undefined;
  if (!replacement) return argv;

  const hints = dependencies.shownHints;
  const shown = (await hints?.read().catch(() => undefined)) ?? new Set<string>();
  if (!shown.has(name)) {
    dependencies.output.error(
      `spoti ${name} is now spoti ${replacement.join(' ')}. The old name keeps working.`,
    );
    await hints?.add(name).catch(() => undefined);
  }
  return [...argv.slice(0, 2), ...replacement, ...argv.slice(3)];
}

export async function runCli(originalArgv: readonly string[], dependencies: AppDependencies): Promise<void> {
  const argv = await translateLegacyCommand(originalArgv, dependencies);
  try {
    await createProgram(dependencies).parseAsync([...argv]);
  } catch (error) {
    const command = argv[2];
    const flow = createLoginFlow(dependencies);
    if (
      !(error instanceof AuthenticationRequiredError) ||
      !flow.isInteractive ||
      command === undefined ||
      COMMANDS_WITHOUT_LOGIN_RETRY.has(command) ||
      (dependencies.countSuccessfulSpotifyRequests?.() ?? 0) > 0
    ) {
      throw error;
    }
    const reason = error.message.split('\n\n')[0] ?? error.message;
    if (!(await (dependencies.confirmLogin ?? confirmLogin)(reason))) throw error;
    await flow.loginOrSetup({ showNextSteps: false });
    dependencies.output.log('');
    await createProgram(dependencies).parseAsync([...argv]);
  }
}

export function createProgram(dependencies: AppDependencies): Command {
  const program = new Command();
  const chooseTrack = dependencies.chooseTrack ?? selectTrack;
  const chooseAlbum = dependencies.chooseAlbum ?? selectAlbum;
  const chooseArtist = dependencies.chooseArtist ?? selectArtist;
  const choosePlaylist = dependencies.choosePlaylist ?? selectPlaylist;
  const choosePageAction = dependencies.choosePageAction ?? selectPageAction;
  const chooseAlbumAction = dependencies.chooseAlbumAction ?? selectAlbumAction;
  const chooseArtistAction = dependencies.chooseArtistAction ?? selectArtistAction;
  const choosePlaylistAction = dependencies.choosePlaylistAction ?? selectPlaylistAction;
  const requestUpdateConfirmation = dependencies.confirmUpdate ?? confirmUpdate;
  const requestRemovalConfirmation = dependencies.confirmPlaylistRemoval ?? confirmPlaylistRemoval;
  const styles = dependencies.styles ?? plainOutputStyles;
  const safe = sanitizeOneLineText;
  const safeArtists = (artists: string[]): string => artists.map(safe).join(', ');
  const playTrack = (track: Pick<Track, 'uri' | 'albumUri'>): Promise<void> =>
    track.albumUri
      ? dependencies.player.playTrack(track.uri, undefined, track.albumUri)
      : dependencies.player.playTrack(track.uri);
  const showProgress = dependencies.progress ?? withProgress;
  const runTask = <Result>(label: string, task: () => Promise<Result>): Promise<Result> =>
    showProgress(label, task);
  const startWatching = dependencies.watchPlayback ?? watchPlayback;
  const isInteractive =
    dependencies.isInteractive ?? Boolean(process.stdin.isTTY && process.stdout.isTTY);
  const createCollectionBrowser = <Item, Token>(options: {
    title: string;
    loadPage(token?: Token): Promise<Page<Item, Token>>;
    formatItem(item: Item, index: number): string;
    emptyAction?: string;
  }) =>
    createPageBrowser({
      loadPage: options.loadPage,
      renderPage: (view) => {
        dependencies.output.log(formatCollectionPage(options.title, view, options.formatItem, styles));
      },
      chooseAction: ((view) =>
        choosePageAction(view, {
          emptyAction: options.emptyAction ?? 'keep current playback',
        })) as PageActionPrompt<Item>,
    });

  const choosers: Choosers = {
    track: chooseTrack,
    album: chooseAlbum,
    artist: chooseArtist,
    playlist: choosePlaylist,
    show: dependencies.chooseShow ?? selectShow,
    audiobook: dependencies.chooseAudiobook ?? selectAudiobook,
    episode: dependencies.chooseEpisode ?? selectEpisode,
  };

  const playEpisode = async (episode: Episode): Promise<string> => {
    await dependencies.player.playEpisode(episode);
    await runTask('Checking that Spotify started it…', () =>
      dependencies.player.confirmEpisodeStarted(episode),
    );
    return `▶ Playing ${episodeLabel(episode)}`;
  };

  /** Starts the selection and returns the line that says what plays. */
  const startPlayback = async (selection: PlaybackSelection, startNumber?: number): Promise<string> => {
    switch (selection.type) {
      case 'track':
        await playTrack(selection);
        return `▶ Playing ${selection.label}`;
      case 'episode':
        return playEpisode(selection.episode);
      case 'show': {
        const number = startNumber ?? 1;
        const episode = await runTask('Loading episodes…', () =>
          dependencies.catalog.getShowEpisode(selection.show, number),
        );
        if (!episode) {
          throw new ConfigurationError(
            number === 1
              ? `"${selection.label}" has no episodes to play.`
              : `"${selection.label}" has no episode ${number}. To list its episodes, run: spoti podcast ${selection.label}`,
          );
        }
        return `${await playEpisode(episode)}${startNumber === undefined ? '' : `, episode ${number}`}`;
      }
      case 'audiobook': {
        const found = startNumber === undefined
          ? await runTask('Loading chapters…', () =>
            dependencies.catalog.getAudiobookChapterToResume(selection.audiobook),
          )
          : await runTask('Loading chapters…', async () => {
            const chapter = await dependencies.catalog.getAudiobookChapter(selection.audiobook, startNumber);
            return chapter && { chapter, number: startNumber };
          });
        if (!found) {
          throw new ConfigurationError(
            startNumber === undefined
              ? `"${selection.label}" has no chapters to play.`
              : `"${selection.label}" has no chapter ${startNumber}. To list its chapters, run: spoti audiobook ${selection.label}`,
          );
        }
        return `${await playEpisode(found.chapter)}, chapter ${found.number}`;
      }
      default: {
        const { totalTracks } = selection;
        if (startNumber !== undefined && totalTracks !== undefined && startNumber > totalTracks) {
          throw new ConfigurationError(
            totalTracks === 0
              ? `"${selection.label}" has no tracks to play.`
              : `"${selection.label}" has ${totalTracks} tracks. Choose a track from 1 to ${totalTracks}.`,
          );
        }
        await (startNumber === undefined
          ? dependencies.player.playContext(selection.uri)
          : dependencies.player.playContext(selection.uri, undefined, startNumber - 1));
        return `▶ Playing ${selection.label}${startNumber === undefined ? '' : `, from track ${startNumber}`}`;
      }
    }
  };

  const runAlbumAction = async (
    album: Album,
    options: { allowBack?: boolean } = {},
  ): Promise<'back' | 'finished'> => {
    const detail = await runTask('Loading album…', () =>
      dependencies.catalog.getAlbum(album.id),
    );
    dependencies.output.log(formatAlbumDetail(detail, styles));
    const action = await chooseAlbumAction(options);
    if (action === 'back') return 'back';
    if (action === 'play-album') {
      await dependencies.player.playContext(detail.uri);
      dependencies.output.log(`▶ Playing album ${safe(detail.name)}`);
      return 'finished';
    }
    if (action === 'play-track') {
      const track = await chooseTrack(detail.tracks);
      if (!track) return 'finished';
      await playTrack(track);
      dependencies.output.log(`▶ Playing ${safe(track.name)} — ${safeArtists(track.artists)}`);
    }
    return 'finished';
  };

  program
    .name('spoti')
    .description('Control Spotify from your terminal')
    .version(VERSION)
    .allowExcessArguments()
    .action(() => {
      const unknownCommand = program.args[0];
      if (unknownCommand) {
        throw new ConfigurationError(
          `Unknown command "${sanitizeOneLineText(unknownCommand)}".\n\nRun: spoti --help`,
        );
      }
      program.outputHelp();
    });

  const { saveClientId, login, loginOrSetup } = createLoginFlow(dependencies);

  const interactiveCommand = program
    .command('interactive')
    .alias('i')
    .description('Open the interactive spoti TUI')
    .action(async () => {
      if (!isInteractive || !dependencies.startTui) {
        interactiveCommand.outputHelp();
        return;
      }
      if (!(await dependencies.auth.isAuthenticated())) {
        dependencies.output.log('You are not logged in to Spotify yet.\n');
        await loginOrSetup({ showNextSteps: false });
      }
      await dependencies.startTui();
    });

  program
    .command('setup')
    .description('Connect spoti to your Spotify developer app and log in')
    .argument('[client-id]', 'Spotify application client ID')
    .action(async (providedClientId?: string) => {
      await saveClientId(providedClientId);
      if (providedClientId !== undefined || !isInteractive) {
        dependencies.output.log('\nNext: spoti login');
        return;
      }
      dependencies.output.log('');
      await login();
    });

  program
    .command('login')
    .description('Log in to Spotify')
    .action(() => loginOrSetup());

  program
    .command('logout')
    .description('Remove locally stored Spotify credentials')
    .action(async () => {
      await dependencies.auth.logout();
      dependencies.output.log('✓ Logged out');
    });

  program
    .command('status')
    .description('Show authentication status')
    .action(async () => {
      if (!(await dependencies.auth.isAuthenticated())) {
        dependencies.output.log('Not logged in.\n\nRun: spoti login');
        return;
      }
      const user = await dependencies.auth.getCurrentUser();
      dependencies.output.log(`✓ Logged in as ${safe(user.displayName)}`);
    });

  const configCommand = program
    .command('config')
    .description('View and update spoti configuration')
    .action(async () => {
      const config = await dependencies.config.read();
      dependencies.output.log(formatConfig(config));
    });

  configCommand
    .command('get')
    .description('Read a configuration value')
    .argument('<key>', 'configuration key')
    .action(async (keyName: string) => {
      const key = parseConfigKey(keyName);
      const config = await dependencies.config.read();
      dependencies.output.log(String(config[key]));
    });

  configCommand
    .command('set')
    .description('Set a configuration value')
    .argument('<key>', 'configuration key')
    .argument('<value>', 'new value')
    .action(async (keyName: string, rawValue: string) => {
      const key = parseConfigKey(keyName);
      const value = parseConfigValue(key, rawValue);
      await dependencies.config.set(key, value);
      dependencies.output.log(`✓ ${key} = ${String(value)}`);
    });

  configCommand
    .command('unset')
    .description('Reset one configuration value to its default')
    .argument('<key>', 'configuration key')
    .action(async (keyName: string) => {
      const key = parseConfigKey(keyName);
      await dependencies.config.resetKey(key);
      dependencies.output.log(`✓ ${key} reset`);
    });

  configCommand
    .command('path')
    .description('Print the configuration file path')
    .action(() => {
      if (!dependencies.config.path) {
        throw new ConfigurationError('The active configuration store has no file path.');
      }
      dependencies.output.log(dependencies.config.path);
    });

  configCommand
    .command('reset')
    .description('Reset configuration to defaults')
    .action(async () => {
      await dependencies.config.reset();
      dependencies.output.log('✓ Configuration reset');
    });

  program
    .command('now')
    .alias('np')
    .description('Show the current Spotify playback')
    .option('-w, --watch', 'continuously refresh playback information')
    .option('--short', 'print one compact line for status bars and scripts')
    .action(async (options: { watch?: boolean; short?: boolean }) => {
      if (options.watch && options.short) {
        throw new ConfigurationError('--watch and --short cannot be used together.');
      }
      if (options.watch) {
        const config = await dependencies.config.read();
        await startWatching({
          player: dependencies.player,
          refreshIntervalMs: config.refreshIntervalMs,
        });
        return;
      }
      const playback = await dependencies.player.getCurrentPlayback();
      dependencies.output.log(
        playback
          ? options.short
            ? formatPlaybackShort(playback)
            : formatPlayback(playback, styles)
          : 'Nothing is currently playing.',
      );
    });

  program
    .command('open')
    .description('Open the current track in Spotify')
    .action(async () => {
      const playback = await dependencies.player.getCurrentPlayback();
      if (!playback) {
        throw new AppError('Nothing is currently playing, so there is no Spotify link to open.');
      }
      if (!dependencies.openExternal) {
        throw new AppError('Opening Spotify links is unavailable in this environment.');
      }
      const item = nowPlayingItem(playback);
      const url = item.externalUrl ??
        `https://open.spotify.com/${playback.kind}/${encodeURIComponent(item.id)}`;
      await dependencies.openExternal(url);
      dependencies.output.log(`✓ Opened ${safe(item.name)} in Spotify`);
    });

  program
    .command('launch')
    .alias('app')
    .description('Open the local Spotify app')
    .action(async () => {
      if (!dependencies.openExternal) {
        throw new AppError('Opening the local Spotify app is unavailable in this environment.');
      }
      try {
        await dependencies.openExternal('spotify:');
      } catch {
        throw new AppError(
          'Unable to open the local Spotify app. Install Spotify and ensure spotify: links are associated with it.',
        );
      }
      dependencies.output.log('✓ Requested local Spotify app launch');
    });

  program
    .command('lyrics')
    .alias('ly')
    .description('Show lyrics for the current track or a searched track')
    .argument('[query...]', 'optional track query')
    .option('--first', 'use the first search result without prompting')
    .action(async (queryParts: string[], options: { first?: boolean }) => {
      const query = queryParts.join(' ').trim();
      let track: Track | undefined;
      if (query) {
        const tracks = await runTask('Searching tracks…', () =>
          dependencies.search.searchTracks(query, 10),
        );
        if (tracks.length === 0) {
          dependencies.output.log(`No tracks found for "${safe(query)}".`);
          return;
        }
        track = options.first || !isInteractive ? tracks[0] : (await chooseTrack(tracks)) ?? undefined;
      } else {
        const playback = await dependencies.player.getCurrentPlayback();
        if (!playback) throw new AppError('Nothing is currently playing, so there are no lyrics to show.');
        if (playback.kind === 'episode') throw new AppError(EPISODE_LYRICS_MESSAGE);
        track = playback.track;
      }
      if (!track) return;

      const lyrics = await runTask('Loading lyrics…', () => dependencies.lyrics.getLyrics(track));
      if (!lyrics) {
        dependencies.output.log(`Lyrics not found for ${safe(track.name)} — ${safeArtists(track.artists)}.`);
        return;
      }
      dependencies.output.log(formatLyrics(lyrics, styles));
    });

  program
    .command('pause')
    .alias('pa')
    .description('Pause playback')
    .action(async () => {
      await dependencies.player.pause();
      dependencies.output.log('⏸ Paused');
    });

  program
    .command('resume')
    .alias('r')
    .description('Resume playback')
    .action(async () => {
      await dependencies.player.resume();
      dependencies.output.log('▶ Resumed');
    });

  program
    .command('next')
    .alias('n')
    .description('Skip to the next track')
    .action(async () => {
      await dependencies.player.next();
      dependencies.output.log('⏭ Skipped to next track');
    });

  program
    .command('previous')
    .alias('prev')
    .description('Return to the previous track')
    .action(async () => {
      await dependencies.player.previous();
      dependencies.output.log('⏮ Returned to previous track');
    });

  program
    .command('device')
    .alias('devices')
    .alias('dev')
    .alias('devs')
    .description('List Spotify Connect devices or transfer playback to one')
    .argument('[number-name-or-id...]', 'displayed number, exact device name, or ID')
    .option('--default', 'also save this device as the playback fallback')
    .action(async (nameOrIdParts: string[], options: { default?: boolean }) => {
      const selection = nameOrIdParts.join(' ').trim();
      if (!selection) {
        if (options.default) {
          throw new AppError(
            'A device selection is required with --default. Run: spoti device <number-name-or-id> --default',
          );
        }

        const [devices, config] = await Promise.all([
          runTask('Loading devices…', () => dependencies.device.getDevices()),
          dependencies.config.read(),
        ]);
        const defaultDevice = config.defaultDevice?.toLocaleLowerCase();
        const formatted =
          devices.length === 0
            ? 'No Spotify Connect devices are available.\n\nOpen Spotify on a device, or run spoti launch on this computer. Then run spoti device again.'
            : devices
                .map((device, index) => {
                  const states = [
                    device.isActive ? 'active' : device.isRestricted ? 'restricted' : 'available',
                  ];
                  if (
                    defaultDevice &&
                    (device.name.toLocaleLowerCase() === defaultDevice ||
                      device.id?.toLocaleLowerCase() === defaultDevice)
                  ) {
                    states.push('default');
                  }
                  const state = states.join(' · ');
                  const volume =
                    device.volumePercent === null ? '' : ` · ${device.volumePercent}%`;
                  const name = styles.name(sanitizeOneLineText(device.name));
                  const metadata = styles.metadata(
                    `${sanitizeOneLineText(device.type)} · ${state}${volume}`,
                  );
                  return `${index + 1}. ${name} · ${metadata}`;
                })
                .join('\n') +
              '\n\nTo switch playback, run: spoti device 1 (replace 1 with a listed number, name, or ID).';
        dependencies.output.log(formatted);
        return;
      }

      const device = await dependencies.device.findDevice(selection);
      if (!device.id) throw new ConfigurationError('The selected device has no usable ID.');
      await dependencies.device.transferPlayback(device.id);
      if (options.default) {
        const selectedByIdOrNumber =
          /^\d+$/.test(selection) || device.id.toLocaleLowerCase() === selection.toLocaleLowerCase();
        await dependencies.config.set(
          'defaultDevice',
          selectedByIdOrNumber ? device.id : device.name,
        );
      }
      dependencies.output.log(
        `✓ Active device: ${safe(device.name)}${options.default ? ' · saved as default' : ''}`,
      );
    });

  program
    .command('seek')
    .alias('sk')
    .description('Seek within the current track')
    .argument('<position>', 'absolute time such as 1:30, or a change such as +30 or -10')
    .allowUnknownOption()
    .action(async (rawPosition: string) => {
      const input = parseSeekInput(rawPosition);
      const position = input.relative
        ? await dependencies.player.changePosition(input.milliseconds)
        : await dependencies.player.seek(input.milliseconds);
      dependencies.output.log(`⏩ Position: ${formatDuration(position)}`);
    });

  program
    .command('restart')
    .alias('rst')
    .description('Restart the current track from the beginning')
    .action(async () => {
      await dependencies.player.seek(0);
      dependencies.output.log('↺ Restarted current track');
    });

  program
    .command('volume')
    .alias('vol')
    .description('Show, set, or adjust the active device volume')
    .argument('[value]', 'volume from 0-100, or a relative change such as +10 or -10')
    .allowUnknownOption()
    .action(async (rawValue?: string) => {
      const volume =
        rawValue === undefined
          ? await dependencies.player.getVolume()
          : await applyVolumeInput(dependencies.player, parseVolumeInput(rawValue));
      dependencies.output.log(`${volume === 0 ? '🔇' : '🔊'} Volume: ${volume}%`);
    });

  program
    .command('queue')
    .alias('q')
    .description('Show the playback queue or add a searched track')
    .argument('[query...]', 'track name to add')
    .option('--first', 'queue the first search result without prompting')
    .action(async (queryParts: string[], options: { first?: boolean }) => {
      const query = queryParts.join(' ').trim();
      if (!query) {
        const playbackQueue = await runTask('Loading queue…', () =>
          dependencies.queue.getQueue(),
        );
        const lines = playbackQueue.currentlyPlaying
          ? [
              `${styles.heading('Now:')} ${formatQueueItem(playbackQueue.currentlyPlaying, styles)}`,
              '',
              styles.heading('Up next:'),
            ]
          : [styles.heading('Up next:')];
        if (playbackQueue.queue.length === 0) lines.push('Queue is empty.');
        else {
          lines.push(
            ...playbackQueue.queue.map(
              (item, index) => `${index + 1}. ${formatQueueItem(item, styles)}`,
            ),
          );
        }
        dependencies.output.log(lines.join('\n'));
        return;
      }

      const tracks = await dependencies.search.searchTracks(query);
      if (tracks.length === 0) {
        dependencies.output.log(`No tracks found for "${safe(query)}".`);
        return;
      }
      const track = options.first ? tracks[0] : await chooseTrack(tracks);
      if (!track) {
        dependencies.output.log('Selection cancelled.');
        return;
      }
      await dependencies.queue.addItem(track.uri);
      dependencies.output.log(`✓ Queued ${safe(track.name)} — ${safeArtists(track.artists)}`);
    });

  program
    .command('shuffle')
    .description('Show or change the playback shuffle state')
    .argument('[state]', 'on or off')
    .action(async (state?: string) => {
      if (state === undefined) {
        const enabled = await dependencies.player.getShuffleState();
        dependencies.output.log(`🔀 Shuffle: ${enabled ? 'on' : 'off'}`);
        return;
      }
      if (state !== 'on' && state !== 'off') {
        throw new ConfigurationError('Shuffle state must be either "on" or "off".');
      }
      await dependencies.player.setShuffle(state === 'on');
      dependencies.output.log(`✓ Shuffle ${state}`);
    });

  program
    .command('repeat')
    .alias('rep')
    .description('Show or change the playback repeat mode')
    .argument('[mode]', 'off, track, or context')
    .action(async (mode?: string) => {
      if (mode === undefined) {
        const currentMode = await dependencies.player.getRepeatState();
        dependencies.output.log(`🔁 Repeat: ${currentMode}`);
        return;
      }
      if (mode !== 'off' && mode !== 'track' && mode !== 'context') {
        throw new ConfigurationError('Repeat mode must be "off", "track", or "context".');
      }
      await dependencies.player.setRepeat(mode);
      dependencies.output.log(`✓ Repeat: ${mode}`);
    });

  program
    .command('album')
    .alias('alb')
    .description('Search for and show an album')
    .argument('<query...>', 'album name')
    .option('--first', 'select the first result without prompting')
    .action(async (queryParts: string[], options: { first?: boolean }) => {
      const query = queryParts.join(' ').trim();
      const albums = await runTask('Searching albums…', () =>
        dependencies.search.searchAlbums(query),
      );
      if (albums.length === 0) {
        dependencies.output.log(`No albums found for "${safe(query)}".`);
        return;
      }
      const album = options.first ? albums[0] : await chooseAlbum(albums);
      if (!album) {
        dependencies.output.log('Selection cancelled.');
        return;
      }
      await runAlbumAction(album);
    });

  program
    .command('artist')
    .alias('art')
    .description('Search for and show an artist')
    .argument('<query...>', 'artist name')
    .option('--first', 'select the first result without prompting')
    .action(async (queryParts: string[], options: { first?: boolean }) => {
      const query = queryParts.join(' ').trim();
      const artists = await runTask('Searching artists…', () =>
        dependencies.search.searchArtists(query),
      );
      if (artists.length === 0) {
        dependencies.output.log(`No artists found for "${safe(query)}".`);
        return;
      }
      const artist = options.first ? artists[0] : await chooseArtist(artists);
      if (!artist) {
        dependencies.output.log('Selection cancelled.');
        return;
      }
      const detail = await runTask('Loading artist…', () =>
        dependencies.catalog.getArtist(artist.id),
      );
      dependencies.output.log(formatArtistDetail(detail, styles));
      let albumBrowser: { select(): Promise<Album | null> } | undefined;
      while (true) {
        const action = await chooseArtistAction();
        if (!action) return;
        if (action === 'play-artist') {
          await dependencies.player.playContext(detail.uri);
          dependencies.output.log(`▶ Playing artist ${safe(detail.name)}`);
          return;
        }

        albumBrowser ??= createCollectionBrowser<Album, OffsetToken>({
          title: `${safe(detail.name)} albums`,
          loadPage: (token) =>
            runTask('Loading artist albums…', () =>
              dependencies.catalog.getArtistAlbumsPage(detail.id, token, 10),
            ),
          formatItem: (album, index) => formatAlbum(album, index, styles),
          emptyAction: 'go back',
        });

        while (true) {
          const album = await albumBrowser.select();
          if (!album) break;
          const result = await runAlbumAction(album, { allowBack: true });
          if (result === 'finished') return;
        }
      }
    });

  const playlistGroup = program
    .command('playlist')
    .alias('pl')
    .description('Show, browse, create, edit, and add to your Spotify playlists');

  playlistGroup
    .command('list')
    .description('Browse and optionally play your Spotify playlists')
    .option('-l, --limit <number>', 'number of playlists per page', parseCollectionLimit, 20)
    .action(async (options: { limit: number }) => {
      const browser = createCollectionBrowser<Playlist, OffsetToken>({
        title: 'Playlists',
        loadPage: (token) =>
          runTask('Loading playlists…', () =>
            dependencies.playlist.listPlaylistsPage(token, options.limit),
          ),
        formatItem: (playlist, index) => formatPlaylist(playlist, index, styles),
      });
      const selected = await browser.select();
      if (!selected) return;
      await dependencies.player.playContext(selected.uri);
      dependencies.output.log(`▶ Playing playlist ${safe(selected.name)}`);
    });

  /** Pages through a source until `limit` distinct Spotify tracks are found or the source ends. */
  const collectTracks = async <Token>(
    loadPage: (token?: Token) => Promise<Page<Track, Token>>,
    limit: number,
  ): Promise<Track[]> => {
    const tracks = new Map<string, Track>();
    let token: Token | undefined;
    do {
      const page = await loadPage(token);
      for (const track of page.items) {
        if (tracks.size < limit && track.uri.startsWith('spotify:track:')) tracks.set(track.uri, track);
      }
      token = page.nextToken ?? undefined;
    } while (tracks.size < limit && token !== undefined);
    return [...tracks.values()];
  };

  const loadSourceTracks = (source: PlaylistSource, limit: number, range: TopRange): Promise<Track[]> => {
    const pageSize = 50;
    switch (source) {
      case 'top':
        return collectTracks(
          (token?: OffsetToken) => dependencies.library.getTopTracksPage(token, TOP_RANGES[range].value, pageSize),
          limit,
        );
      case 'recent':
        return collectTracks(async (token?: RecentCursorToken) => {
          const page = await dependencies.recent.getRecentlyPlayedPage(token, pageSize);
          return { ...page, items: page.items.map((item) => item.track) };
        }, limit);
      case 'liked':
        return collectTracks(async (token?: OffsetToken) => {
          const page = await dependencies.library.getLikedTracksPage(token, pageSize);
          return { ...page, items: page.items.map((item) => item.track) };
        }, limit);
    }
  };

  playlistGroup
    .command('create')
    .description('Create a Spotify playlist, empty or from your top, recent, or liked tracks')
    .argument('<name...>', 'playlist name')
    .option('--public', 'make the playlist public')
    .option('--from <source>', 'add your top, recent, or liked tracks')
    .option('-l, --limit <number>', `with --from, how many tracks to add, up to 100 (default ${PLAYLIST_FILL_DEFAULT})`, parsePlaylistFillLimit)
    .option('-r, --range <range>', 'with --from top: short (~4 weeks, the default), medium (~6 months), or long (~1 year)')
    .action(
      async (
        nameParts: string[],
        options: { public?: boolean; from?: string; limit?: number; range?: string },
      ) => {
        const source = options.from === undefined ? undefined : parsePlaylistSource(options.from);
        if (!source && (options.limit !== undefined || options.range !== undefined)) {
          throw new ConfigurationError('--limit and --range need --from top, recent, or liked.');
        }
        if (options.range !== undefined && source !== 'top') {
          throw new ConfigurationError('--range works only with --from top.');
        }
        const range = options.range === undefined ? 'short' : parseTopRange(options.range);
        const sourceLabel = source === 'top' ? `top tracks of the last ${TOP_RANGES[range].since}`
          : source === 'recent' ? 'recently played tracks' : 'liked tracks';

        const tracks = source
          ? await runTask(`Loading your ${sourceLabel}…`, () =>
            loadSourceTracks(source, options.limit ?? PLAYLIST_FILL_DEFAULT, range))
          : [];
        if (source && tracks.length === 0) {
          throw new AppError(`You have no ${sourceLabel} to add, so spoti did not create the playlist.`);
        }

        const visibility = options.public ? 'public' : 'private';
        const playlist = await dependencies.playlist.createPlaylist(nameParts.join(' '), options.public);
        if (tracks.length === 0) {
          dependencies.output.log(`✓ Created ${visibility} playlist ${safe(playlist.name)}`);
          return;
        }
        try {
          await runTask('Adding tracks…', () =>
            dependencies.playlist.addItems(playlist.id, tracks.map((track) => track.uri)));
        } catch (error) {
          throw new AppError(
            `Created ${visibility} playlist ${safe(playlist.name)}, but adding its tracks failed: ${error instanceof Error ? error.message : String(error)}`,
          );
        }
        dependencies.output.log(
          `✓ Created ${visibility} playlist ${safe(playlist.name)} with ${tracks.length} ${tracks.length === 1 ? 'track' : 'tracks'} from your ${sourceLabel}`,
        );
      },
    );

  const resolveOwnedPlaylist = async (query: string): Promise<Playlist | null> => {
    let playlist: Playlist | null | undefined;
    if (/^\d+$/.test(query)) {
      playlist = await runTask('Loading playlist…', () =>
        dependencies.playlist.getPlaylistByNumber(Number(query)),
      );
      if (!playlist) throw playlistNumberOutOfRange(query);
    } else {
      const matches = (
        await runTask('Loading playlists…', () => dependencies.playlist.listPlaylists(50))
      ).filter((item) => item.name.toLocaleLowerCase().includes(query.toLocaleLowerCase()));
      if (matches.length === 0) {
        dependencies.output.log(`No playlists found for "${safe(query)}".`);
        return null;
      }
      playlist = matches.length === 1 ? matches[0] : await choosePlaylist(matches);
    }
    if (!playlist) {
      dependencies.output.log('Selection cancelled.');
      return null;
    }
    const user = await dependencies.auth.getCurrentUser();
    if (playlist.ownerId !== user.id) {
      throw new AppError(`You can only edit playlists you own: ${safe(playlist.name)}.`);
    }
    return playlist;
  };

  playlistGroup
    .command('edit')
    .description('Edit the details of a playlist you own')
    .argument('<query...>', 'playlist number or name')
    .option('--name <name>', 'set the playlist name')
    .option('--description <description>', 'set the playlist description')
    .option('--public', 'make the playlist public')
    .option('--private', 'make the playlist private')
    .action(
      async (
        queryParts: string[],
        options: { name?: string; description?: string; public?: boolean; private?: boolean },
      ) => {
        if (options.public && options.private) {
          throw new ConfigurationError('--public and --private cannot be used together.');
        }
        if (
          options.name === undefined &&
          options.description === undefined &&
          !options.public &&
          !options.private
        ) {
          throw new ConfigurationError(
            'Provide at least one update option: --name, --description, --public, or --private.',
          );
        }

        const query = queryParts.join(' ').trim();
        let playlist: Playlist | null | undefined;
        if (/^\d+$/.test(query)) {
          playlist = await runTask('Loading playlist…', () =>
            dependencies.playlist.getPlaylistByNumber(Number(query)),
          );
          if (!playlist) throw playlistNumberOutOfRange(query);
        } else {
          const allPlaylists = await runTask('Loading playlists…', () =>
            dependencies.playlist.listPlaylists(50),
          );
          const matches = allPlaylists.filter((playlist) =>
            playlist.name.toLocaleLowerCase().includes(query.toLocaleLowerCase()),
          );
          if (matches.length === 0) {
            dependencies.output.log(`No playlists found for "${safe(query)}".`);
            return;
          }
          playlist = await choosePlaylist(matches);
        }
        if (!playlist) {
          dependencies.output.log('Selection cancelled.');
          return;
        }

        const user = await dependencies.auth.getCurrentUser();
        if (playlist.ownerId !== user.id) {
          throw new AppError(`You can only edit playlists you own: ${safe(playlist.name)}.`);
        }

        const changes = {
          ...(options.name === undefined ? {} : { name: options.name }),
          ...(options.description === undefined ? {} : { description: options.description }),
          ...(options.public || options.private ? { isPublic: options.public ? true : false } : {}),
        };
        await dependencies.playlist.updatePlaylistDetails(playlist.id, changes);
        dependencies.output.log(`✓ Updated playlist ${safe(changes.name ?? playlist.name)}`);
      },
    );

  playlistGroup
    .command('move')
    .description('Move a track within a playlist you own')
    .argument('<playlist>', 'playlist number or quoted name')
    .argument('<from>', 'current one-based track position')
    .argument('<to>', 'new one-based track position')
    .action(async (query: string, fromValue: string, toValue: string) => {
      const from = Number(fromValue);
      const to = Number(toValue);
      if (!/^\d+$/.test(fromValue) || !/^\d+$/.test(toValue) || !Number.isSafeInteger(from) || !Number.isSafeInteger(to)) {
        throw new ConfigurationError('Playlist positions must be positive whole numbers.');
      }

      const playlist = await resolveOwnedPlaylist(query);
      if (!playlist) return;
      await runTask('Moving playlist item…', () =>
        dependencies.playlist.moveItem(playlist.id, from, to),
      );
      dependencies.output.log(`✓ Moved item ${from} to ${to} in ${safe(playlist.name)}`);
    });

  playlistGroup
    .command('remove')
    .description('Remove a track from a playlist you own')
    .argument('<playlist>', 'playlist number or quoted name')
    .argument('<position>', 'one-based track position')
    .option('--yes', 'skip the confirmation prompt')
    .action(async (query: string, positionValue: string, options: { yes?: boolean }) => {
      const position = Number(positionValue);
      if (!/^\d+$/.test(positionValue) || !Number.isSafeInteger(position) || position < 1) {
        throw new ConfigurationError('Playlist position must be a positive whole number.');
      }
      if (!options.yes && !isInteractive) {
        throw new ConfigurationError(
          'Removing a playlist item needs confirmation. Pass --yes to confirm in a non-interactive shell.',
        );
      }

      const playlist = await resolveOwnedPlaylist(query);
      if (!playlist) return;
      const target = await runTask('Loading playlist item…', () =>
        dependencies.playlist.getItemAt(playlist.id, position),
      );
      const trackLabel = `${safe(target.track.name)} — ${safeArtists(target.track.artists)}`;
      if (!options.yes && !(await requestRemovalConfirmation(trackLabel, safe(playlist.name)))) {
        dependencies.output.log('Removal cancelled.');
        return;
      }
      await runTask('Removing playlist item…', () => dependencies.playlist.removeItem(target));
      // The removal already happened, so a record that cannot be saved only costs the undo.
      await dependencies.lastRemoval
        ?.write({
          version: 1,
          playlistId: playlist.id,
          playlistName: playlist.name,
          position,
          track: {
            uri: target.track.uri,
            name: target.track.name,
            artists: target.track.artists,
          },
          removedAt: Date.now(),
        })
        .catch(() => undefined);
      dependencies.output.log(
        `✓ Removed ${trackLabel} from ${safe(playlist.name)}. Run spoti playlist undo to put it back.`,
      );
    });

  playlistGroup
    .command('undo')
    .description('Put back the last track you removed from a playlist')
    .action(async () => {
      const removal = (await dependencies.lastRemoval?.read()) ?? null;
      if (!removal) {
        dependencies.output.log('Nothing to undo.');
        return;
      }
      const position = await runTask('Putting the track back…', () =>
        dependencies.playlist.restoreItem(removal),
      );
      await dependencies.lastRemoval?.clear().catch(() => undefined);
      dependencies.output.log(
        `✓ Put back ${safe(removal.track.name)} — ${safeArtists(removal.track.artists)} at position ${position} in ${safe(removal.playlistName)}`,
      );
    });

  playlistGroup
    .command('add')
    .description('Add the current or a searched track to one of your playlists')
    .argument('[playlist...]', 'playlist number or name')
    .option('--search <query>', 'search for a track to add')
    .option('--first', 'use the first matching track and playlist without prompting')
    .action(async (playlistParts: string[], options: { first?: boolean; search?: string }) => {
      const searchQuery = options.search?.trim();
      let track: Track | null;
      if (searchQuery) {
        const matches = await runTask('Searching tracks…', () =>
          dependencies.search.searchTracks(searchQuery),
        );
        if (matches.length === 0) {
          reportNoResults(dependencies.output, 'tracks', searchQuery);
          return;
        }
        track = options.first || !isInteractive ? matches[0] ?? null : await chooseTrack(matches);
      } else {
        const playback = await dependencies.player.getCurrentPlayback();
        if (playback?.kind === 'episode') {
          throw new AppError(
            'A podcast or audiobook is playing. spoti adds only songs to playlists.',
          );
        }
        track = playback?.track ?? null;
      }
      if (!track) {
        throw new AppError(
          searchQuery
            ? 'Track selection cancelled.'
            : 'Nothing is currently playing, so there is no track to add.',
        );
      }

      const query = playlistParts.join(' ').trim();
      let selected: Playlist | null | undefined;
      if (!query) {
        if (!isInteractive) {
          throw new ConfigurationError(
            'A playlist number or name is required outside an interactive terminal.\n\nRun: spoti playlist list',
          );
        }
        selected = await createCollectionBrowser<Playlist, OffsetToken>({
          title: 'Playlists',
          loadPage: (token) =>
            runTask('Loading playlists…', () =>
              dependencies.playlist.listPlaylistsPage(token, 20),
            ),
          formatItem: (playlist, index) => formatPlaylist(playlist, index, styles),
        }).select();
      } else if (/^\d+$/.test(query)) {
        selected = await runTask('Loading playlist…', () =>
          dependencies.playlist.getPlaylistByNumber(Number(query)),
        );
        if (!selected) throw playlistNumberOutOfRange(query);
      } else {
        let token: OffsetToken | undefined;
        let matches: Playlist[];
        do {
          const page = await runTask('Loading playlists…', () =>
            dependencies.playlist.listPlaylistsPage(token, 50),
          );
          matches = page.items.filter((playlist) =>
            playlist.name.toLocaleLowerCase().includes(query.toLocaleLowerCase()),
          );
          token = page.nextToken ?? undefined;
        } while (matches.length === 0 && token);
        if (matches.length === 0) {
          dependencies.output.log(`No playlists found for "${safe(query)}".`);
          return;
        }
        selected = options.first || !isInteractive ? matches[0] : await choosePlaylist(matches);
      }

      if (!selected) {
        dependencies.output.log('Selection cancelled.');
        return;
      }
      await dependencies.playlist.addItems(selected.id, [track.uri]);
      dependencies.output.log(
        `✓ Added ${safe(track.name)} — ${safeArtists(track.artists)} to ${safe(selected.name)}`,
      );
    });

  playlistGroup
    .command('show', { isDefault: true })
    .description('Show one of your Spotify playlists, also run as spoti playlist <query>')
    .argument('[query...]', 'playlist number or name')
    .option('--first', 'select the first match without prompting')
    .action(async (queryParts: string[], options: { first?: boolean }) => {
      const query = queryParts.join(' ').trim();
      if (!query) {
        playlistGroup.outputHelp();
        return;
      }
      let playlist: Playlist | null | undefined;
      if (/^\d+$/.test(query)) {
        playlist = await runTask('Loading playlist…', () =>
          dependencies.playlist.getPlaylistByNumber(Number(query)),
        );
        if (!playlist) throw playlistNumberOutOfRange(query);
      } else {
        const allPlaylists = await runTask('Loading playlists…', () =>
          dependencies.playlist.listPlaylists(50),
        );
        const matches = allPlaylists.filter((playlist) =>
          playlist.name.toLocaleLowerCase().includes(query.toLocaleLowerCase()),
        );
        if (matches.length === 0) {
          dependencies.output.log(`No playlists found for "${safe(query)}".`);
          return;
        }
        playlist = options.first ? matches[0] : await choosePlaylist(matches);
      }
      if (!playlist) {
        dependencies.output.log('Selection cancelled.');
        return;
      }
      dependencies.output.log(formatPlaylistOverview(playlist, styles));
      const action = await choosePlaylistAction();
      if (action === 'play-playlist') {
        await dependencies.player.playContext(playlist.uri);
        dependencies.output.log(`▶ Playing playlist ${safe(playlist.name)}`);
        return;
      }
      if (action === 'select-track') {
        const browser = createCollectionBrowser<Track, OffsetToken>({
          title: `${safe(playlist.name)} tracks`,
          loadPage: (token) =>
            runTask('Loading playlist tracks…', () =>
              dependencies.playlist.getPlaylistItemsPage(playlist.id, token, 50),
            ),
          formatItem: (track, index) => formatTrack(track, index, styles),
        });
        const track = await browser.select();
        if (!track) return;
        await playTrack(track);
        dependencies.output.log(
          `▶ Playing ${safe(track.name)} — ${safeArtists(track.artists)}`,
        );
      }
    });

  const libraryGroup = program
    .command('library')
    .description('Browse and play your liked tracks, saved items, followed artists, and recent tracks')
    .action(() => libraryGroup.outputHelp());

  libraryGroup
    .command('tracks')
    .description('Browse and optionally play your liked tracks')
    .option('-l, --limit <number>', 'number of tracks per page', parseCollectionLimit, 20)
    .action(async (options: { limit: number }) => {
      const browser = createCollectionBrowser<SavedTrack, OffsetToken>({
        title: 'Liked tracks',
        loadPage: (token) =>
          runTask('Loading liked tracks…', () =>
            dependencies.library.getLikedTracksPage(token, options.limit),
          ),
        formatItem: (item, index) => formatSavedTrack(item, index, styles),
      });
      const selected = await browser.select();
      if (!selected) return;
      await playTrack(selected.track);
      dependencies.output.log(
        `▶ Playing ${safe(selected.track.name)} — ${safeArtists(selected.track.artists)}`,
      );
    });

  program
    .command('like')
    .description('Like the current track, or save the current episode, in your Spotify library')
    .action(async () => {
      const nowPlaying = await dependencies.library.saveCurrentItem();
      dependencies.output.log(
        nowPlaying
          ? `♥ ${describeCurrentItemChange(nowPlaying, true)}`
          : 'Nothing is currently playing.',
      );
    });

  program
    .command('unlike')
    .description('Unlike the current track, or remove the current episode, from your Spotify library')
    .action(async () => {
      const nowPlaying = await dependencies.library.removeCurrentItem();
      dependencies.output.log(
        nowPlaying
          ? `♡ ${describeCurrentItemChange(nowPlaying, false)}`
          : 'Nothing is currently playing.',
      );
    });

  libraryGroup
    .command('albums')
    .description('Browse and optionally play your saved albums')
    .option('-l, --limit <number>', 'number of albums per page', parseCollectionLimit, 20)
    .action(async (options: { limit: number }) => {
      const browser = createCollectionBrowser<SavedAlbum, OffsetToken>({
        title: 'Saved albums',
        loadPage: (token) =>
          runTask('Loading saved albums…', () =>
            dependencies.library.getSavedAlbumsPage(token, options.limit),
          ),
        formatItem: (item, index) => formatAlbum(item.album, index, styles),
      });
      const selected = await browser.select();
      if (!selected) return;
      await dependencies.player.playContext(selected.album.uri);
      dependencies.output.log(`▶ Playing album ${safe(selected.album.name)}`);
    });

  const browseShowEpisodes = async (show: Show): Promise<void> => {
    const browser = createCollectionBrowser<Episode, OffsetToken>({
      title: `${safe(show.name)} episodes`,
      loadPage: (token) =>
        runTask('Loading episodes…', () => dependencies.catalog.getShowEpisodesPage(show, token, 10)),
      formatItem: (episode, index) => formatEpisode(episode, index, styles, { withShow: false }),
    });
    const episode = await browser.select();
    if (episode) dependencies.output.log(await playEpisode(episode));
  };

  program
    .command('podcast')
    .addHelpText('after', helpNotes(RESUME_NOTE, VIDEO_PODCAST_NOTE, DOCS_NOTE))
    .alias('pod')
    .description('Search for a podcast and play one of its episodes')
    .argument('<query...>', 'podcast name')
    .option('--first', 'select the first result without prompting')
    .action(async (queryParts: string[], options: { first?: boolean }) => {
      const selection = await selectPlaybackItem({
        type: 'show',
        query: queryParts.join(' ').trim(),
        first: options.first ?? false,
        dependencies,
        choosers,
        runTask,
      });
      if (selection?.type === 'show') await browseShowEpisodes(selection.show);
    });

  libraryGroup
    .command('podcasts')
    .addHelpText('after', helpNotes(RESUME_NOTE, VIDEO_PODCAST_NOTE, DOCS_NOTE))
    .description('Browse your saved podcasts and play one of their episodes')
    .option('-l, --limit <number>', 'number of podcasts per page', parseCollectionLimit, 20)
    .action(async (options: { limit: number }) => {
      const browser = createCollectionBrowser<Show, OffsetToken>({
        title: 'Saved podcasts',
        loadPage: (token) =>
          runTask('Loading saved podcasts…', () =>
            dependencies.library.getSavedShowsPage(token, options.limit),
          ),
        formatItem: (show, index) => formatShow(show, index, styles),
      });
      const show = await browser.select();
      if (show) await browseShowEpisodes(show);
    });

  libraryGroup
    .command('episodes')
    .addHelpText('after', helpNotes(RESUME_NOTE, VIDEO_PODCAST_NOTE, DOCS_NOTE))
    .description('Browse and optionally play the episodes saved to Your Episodes')
    .option('-l, --limit <number>', 'number of episodes per page', parseCollectionLimit, 20)
    .action(async (options: { limit: number }) => {
      const browser = createCollectionBrowser<Episode, OffsetToken>({
        title: 'Saved episodes',
        loadPage: (token) =>
          runTask('Loading saved episodes…', () =>
            dependencies.library.getSavedEpisodesPage(token, options.limit),
          ),
        formatItem: (episode, index) => formatEpisode(episode, index, styles),
      });
      const episode = await browser.select();
      if (episode) dependencies.output.log(await playEpisode(episode));
    });

  const browseAudiobookChapters = async (audiobook: Audiobook): Promise<void> => {
    const browser = createCollectionBrowser<Episode, OffsetToken>({
      title: `${safe(audiobook.name)} chapters`,
      loadPage: (token) =>
        runTask('Loading chapters…', () =>
          dependencies.catalog.getAudiobookChaptersPage(audiobook, token, 10),
        ),
      formatItem: (chapter, index) => formatEpisode(chapter, index, styles, { withShow: false }),
    });
    const chapter = await browser.select();
    if (chapter) dependencies.output.log(await playEpisode(chapter));
  };

  program
    .command('audiobook')
    .addHelpText('after', helpNotes(CHAPTER_NOTE, DOCS_NOTE))
    .description('Search for an audiobook and play one of its chapters')
    .argument('<query...>', 'audiobook title or author')
    .option('--first', 'select the first result without prompting')
    .action(async (queryParts: string[], options: { first?: boolean }) => {
      const selection = await selectPlaybackItem({
        type: 'audiobook',
        query: queryParts.join(' ').trim(),
        first: options.first ?? false,
        dependencies,
        choosers,
        runTask,
      });
      if (selection?.type === 'audiobook') await browseAudiobookChapters(selection.audiobook);
    });

  libraryGroup
    .command('audiobooks')
    .addHelpText('after', helpNotes(CHAPTER_NOTE, DOCS_NOTE))
    .description('Browse your saved audiobooks and play one of their chapters')
    .option('-l, --limit <number>', 'number of audiobooks per page', parseCollectionLimit, 20)
    .action(async (options: { limit: number }) => {
      const browser = createCollectionBrowser<Audiobook, OffsetToken>({
        title: 'Saved audiobooks',
        loadPage: (token) =>
          runTask('Loading saved audiobooks…', () =>
            dependencies.library.getSavedAudiobooksPage(token, options.limit),
          ),
        formatItem: (audiobook, index) => formatAudiobook(audiobook, index, styles),
      });
      const audiobook = await browser.select();
      if (audiobook) await browseAudiobookChapters(audiobook);
    });

  libraryGroup
    .command('artists')
    .description('Browse and optionally play the artists you follow')
    .option('-l, --limit <number>', 'number of artists per page', parseCollectionLimit, 20)
    .action(async (options: { limit: number }) => {
      const browser = createCollectionBrowser<Artist, ArtistCursorToken>({
        title: 'Followed artists',
        loadPage: (token) =>
          runTask('Loading followed artists…', () =>
            dependencies.library.getFollowedArtistsPage(token, options.limit),
          ),
        formatItem: (artist, index) => formatArtist(artist, index, styles),
      });
      const selected = await browser.select();
      if (!selected) return;
      await dependencies.player.playContext(selected.uri);
      dependencies.output.log(`▶ Playing artist ${safe(selected.name)}`);
    });

  interface LibraryTarget {
    uri: string;
    label: string;
    ownerId?: string;
  }

  const findLibraryTarget = async (
    kind: SearchableLibraryKind,
    query: string,
    first: boolean,
    saved: boolean,
  ): Promise<LibraryTarget | null> => {
    if (kind !== 'playlist') {
      const selection = await selectPlaybackItem({
        type: kind === 'podcast' ? 'show' : kind,
        query,
        first,
        dependencies,
        choosers,
        runTask,
      });
      return selection && { uri: selection.uri, label: selection.label };
    }

    let playlist: Playlist | null | undefined;
    if (saved) {
      const found = await runTask('Searching playlists…', () =>
        dependencies.search.searchPlaylists(query),
      );
      if (found.length === 0) return reportNoResults(dependencies.output, 'playlists', query);
      playlist = first ? found[0] : await choosePlaylist(found);
    } else if (/^\d+$/.test(query)) {
      playlist = await runTask('Loading playlist…', () =>
        dependencies.playlist.getPlaylistByNumber(Number(query)),
      );
      if (!playlist) throw playlistNumberOutOfRange(query);
    } else {
      const matches = (
        await runTask('Loading playlists…', () => dependencies.playlist.listPlaylists(50))
      ).filter((item) => item.name.toLocaleLowerCase().includes(query.toLocaleLowerCase()));
      if (matches.length === 0) return reportNoResults(dependencies.output, 'playlists', query);
      playlist = first ? matches[0] : await choosePlaylist(matches);
    }
    if (!playlist) {
      dependencies.output.log('Selection cancelled.');
      return null;
    }
    return { uri: playlist.uri, label: safe(playlist.name), ownerId: playlist.ownerId };
  };

  const libraryCommands: ReadonlyArray<{
    name: string;
    saved: boolean;
    kinds: ReadonlyArray<SearchableLibraryKind>;
    description: string;
  }> = [
    { name: 'save', saved: true, kinds: ['album', 'podcast', 'audiobook'], description: 'Save a searched album, podcast, or audiobook to your library' },
    { name: 'unsave', saved: false, kinds: ['album', 'podcast', 'audiobook'], description: 'Remove a searched album, podcast, or audiobook from your library' },
    { name: 'follow', saved: true, kinds: ['artist', 'playlist'], description: 'Follow a searched artist or playlist' },
    { name: 'unfollow', saved: false, kinds: ['artist', 'playlist'], description: 'Unfollow an artist or a playlist you follow' },
  ];

  for (const libraryCommand of libraryCommands) {
    const kinds = libraryCommand.kinds;
    const choices = kinds.length > 2
      ? `${kinds.slice(0, -1).join(', ')}, or ${kinds.at(-1)}`
      : kinds.join(' or ');
    program
      .command(libraryCommand.name)
      .description(libraryCommand.description)
      .argument('<type>', choices)
      .argument('<query...>', 'name to search for')
      .option('--first', 'select the first result without prompting')
      .action(async (typeValue: string, queryParts: string[], options: { first?: boolean }) => {
        const kind = libraryCommand.kinds.find((candidate) => candidate === typeValue.toLocaleLowerCase());
        if (!kind) {
          throw new ConfigurationError(`Choose what to ${libraryCommand.name}: ${choices}.`);
        }
        const query = queryParts.join(' ').trim();
        const target = await findLibraryTarget(kind, query, options.first ?? false, libraryCommand.saved);
        if (!target) return;

        if (kind === 'playlist' && !libraryCommand.saved) {
          const user = await dependencies.auth.getCurrentUser();
          if (target.ownerId === user.id) throw new AppError(ownPlaylistUnfollowRefusal(target.label));
        }
        await runTask('Updating your library…', () =>
          libraryCommand.saved
            ? dependencies.library.saveItem(target.uri)
            : dependencies.library.removeItem(target.uri),
        );
        dependencies.output.log(`✓ ${describeLibraryChange(kind, libraryCommand.saved, target.label)}`);
      });
  }

  libraryGroup
    .command('recent')
    .description('Browse and optionally play recently played tracks')
    .option('-l, --limit <number>', 'number of tracks per page', parseCollectionLimit, 20)
    .action(async (options: { limit: number }) => {
      const browser = createCollectionBrowser<RecentlyPlayedTrack, RecentCursorToken>({
        title: 'Recently played',
        loadPage: (token) =>
          runTask('Loading recent tracks…', () =>
            dependencies.recent.getRecentlyPlayedPage(token, options.limit),
          ),
        formatItem: (item, index) => formatRecentlyPlayed(item, index, styles),
      });
      const selected = await browser.select();
      if (!selected) return;
      await playTrack(selected.track);
      dependencies.output.log(
        `▶ Playing ${safe(selected.track.name)} — ${safeArtists(selected.track.artists)}`,
      );
    });

  const browseTopItems =
    (type: 'tracks' | 'artists') =>
    async (options: { range: string; limit: number }) => {
      const rangeKey = parseTopRange(options.range);
      const range = TOP_RANGES[rangeKey].value;
      const rangeLabel = TOP_RANGES[rangeKey].title;

      if (type === 'tracks') {
        const browser = createCollectionBrowser<Track, OffsetToken>({
          title: `Top tracks · ${rangeLabel}`,
          loadPage: (token) =>
            runTask('Loading top tracks…', () =>
              dependencies.library.getTopTracksPage(token, range, options.limit),
            ),
          formatItem: (track, index) => formatTrack(track, index, styles),
        });
        const selected = await browser.select();
        if (!selected) return;
        await playTrack(selected);
        dependencies.output.log(`▶ Playing ${safe(selected.name)} — ${safeArtists(selected.artists)}`);
        return;
      }

      const browser = createCollectionBrowser<Artist, OffsetToken>({
        title: `Top artists · ${rangeLabel}`,
        loadPage: (token) =>
          runTask('Loading top artists…', () =>
            dependencies.library.getTopArtistsPage(token, range, options.limit),
          ),
        formatItem: (artist, index) => formatArtist(artist, index, styles),
      });
      const selected = await browser.select();
      if (!selected) return;
      await dependencies.player.playContext(selected.uri);
      dependencies.output.log(`▶ Playing artist ${safe(selected.name)}`);
    };

  const addTopItemOptions = (command: Command) =>
    command
      .option(
        '-r, --range <range>',
        'affinity window: short (~4 weeks), medium (~6 months), or long (~1 year)',
        'medium',
      )
      .option('-l, --limit <number>', 'number of items per page', parseCollectionLimit, 20);

  addTopItemOptions(
    program
      .command('top')
      .description('Browse and optionally play your top Spotify tracks or artists')
      .argument('<type>', 'tracks or artists'),
  ).action(async (typeValue: string, options: { range: string; limit: number }) => {
    const type = typeValue.toLocaleLowerCase();
    if (type !== 'tracks' && type !== 'artists') {
      throw new ConfigurationError('Choose top items by type: tracks or artists.');
    }
    await browseTopItems(type)(options);
  });

  addTopItemOptions(
    program.command('tt').description('Browse and optionally play your top tracks'),
  ).action(browseTopItems('tracks'));

  addTopItemOptions(
    program.command('ta').description('Browse and optionally play your top artists'),
  ).action(browseTopItems('artists'));

  program
    .command('update')
    .description('Check for or install the latest spoti version')
    .option('--check', 'check without installing')
    .action(async (options: { check?: boolean }) => {
      const result = await dependencies.update.checkForeground();
      if (result.status === 'current') {
        dependencies.output.log(`✓ spoti ${result.currentVersion} is up to date.`);
        return;
      }

      dependencies.output.log(
        `Update available: ${result.currentVersion} → ${result.latestVersion}`,
      );
      if (options.check) {
        dependencies.output.log(`Run: ${UPDATE_COMMAND}`);
        return;
      }

      const confirmed = await requestUpdateConfirmation(
        result.currentVersion,
        result.latestVersion,
      );
      if (!confirmed) {
        dependencies.output.log(`Update cancelled.\nRun manually: ${UPDATE_COMMAND}`);
        return;
      }
      await dependencies.update.installLatest(true, result.latestVersion);
      const history = (await dependencies.versionHistory?.read()) ?? null;
      await dependencies.versionHistory
        ?.write(recordVersion(history ?? { lastRunVersion: result.currentVersion }, result.latestVersion))
        .catch(() => undefined);
      dependencies.output.log(
        `✓ Updated spoti to ${result.latestVersion}.\n\nSee what's new: spoti changelog`,
      );
    });

  program
    .command('doctor')
    .description('Check the spoti setup, login, and Spotify connection')
    .action(async () => {
      const checks = await runDoctorChecks({
        auth: dependencies.auth,
        device: dependencies.device,
        config: dependencies.config,
        environment: dependencies.environment ?? process.env,
        version: VERSION,
        nodeVersion: process.versions.node,
        isCallbackPortFree: dependencies.isCallbackPortFree ?? isCallbackPortFree,
      });
      dependencies.output.log(formatDoctorChecks(checks, styles));
      const failed = checks.filter((check) => check.status === 'fail').length;
      if (failed > 0) throw new AppError(`\n${failed} ${failed === 1 ? 'check' : 'checks'} failed.`);
    });

  program
    .command('changelog')
    .alias('whats-new')
    .description("Show what's new in spoti")
    .argument('[version]', 'show the notes for one version')
    .action(async (requestedVersion?: string) => {
      const sections = parseChangelog(await (dependencies.readChangelog ?? readBundledChangelog)());
      const version = requestedVersion?.trim().replace(/^v/, '');
      const history = (await dependencies.versionHistory?.read()) ?? null;
      const selected = version
        ? sections.filter((section) => section.version === version)
        : selectChangelogSections(sections, VERSION, history?.previousVersion ?? null);
      if (selected.length === 0) {
        throw new AppError(
          version
            ? `No changelog entry for spoti ${safe(version)}.`
            : `No changelog entry for spoti ${VERSION}.`,
        );
      }
      dependencies.output.log(formatChangelogSections(selected, styles));
    });

  program
    .command('completion')
    .description('Generate a shell completion script')
    .argument('<shell>', 'bash, zsh, or fish')
    .action((shellName: string) => {
      dependencies.output.log(generateCompletionScript(parseCompletionShell(shellName)));
    });

  program
    .command('search')
    .alias('s')
    .description('Search Spotify tracks')
    .argument('<query...>', 'track name to search for')
    .option('-l, --limit <number>', 'maximum number of results', parseLimit, 10)
    .action(async (queryParts: string[], options: { limit: number }) => {
      const query = queryParts.join(' ');
      const tracks = await runTask('Searching tracks…', () =>
        dependencies.search.searchTracks(query, options.limit),
      );
      if (tracks.length === 0) {
        dependencies.output.log(`No tracks found for "${safe(query)}".`);
        return;
      }
      dependencies.output.log(
        tracks.map((track, index) => formatTrack(track, index, styles)).join('\n'),
      );
    });

  program
    .command('play')
    .addHelpText('after', helpNotes(RESUME_NOTE, VIDEO_PODCAST_NOTE, CHAPTER_NOTE, AUDIOBOOK_CONTINUE_NOTE, DOCS_NOTE))
    .alias('p')
    .description('Play a track, or an album, artist, playlist, podcast, episode, or audiobook')
    .argument('[query...]', 'track query, or: track|album|artist|playlist|show|episode|audiobook <query>')
    .option('--first', 'play the first search result without prompting')
    .option('--watch', 'continuously refresh playback information')
    .option('--no-watch', 'return to the shell after starting playback')
    .option(
      '--track <number>',
      'start an album or playlist at this track number, a podcast at this episode, or an audiobook at this chapter',
      parseTrackNumber,
    )
    .action(async (
      queryParts: string[],
      options: { first?: boolean; watch?: boolean; track?: number },
    ) => {
      const query = queryParts.join(' ').trim();
      const explicitType = queryParts.length > 1 ? parsePlayableType(queryParts[0]) : null;
      const type = explicitType ?? 'track';
      if (options.track !== undefined && !TRACK_NUMBERED_TYPES.has(type)) {
        throw new ConfigurationError(
          '--track works only with an album, playlist, podcast, or audiobook, for example: spoti play album "Meteora" --track 5',
        );
      }
      if (!query) {
        const config = await dependencies.config.read();
        const shouldWatch = options.watch ?? config.watchAfterPlay;
        const playback = await dependencies.player.getCurrentPlayback();
        if (playback?.isPlaying) {
          const { name, byline } = describeNowPlaying(playback);
          dependencies.output.log(`▶ Already playing ${name} — ${byline}`);
        } else {
          await dependencies.player.resume();
          dependencies.output.log('▶ Resumed');
        }
        if (shouldWatch) {
          await startWatching({
            player: dependencies.player,
            refreshIntervalMs: config.refreshIntervalMs,
          });
        }
        return;
      }

      const searchQuery = explicitType ? queryParts.slice(1).join(' ').trim() : query;
      const selection = await selectPlaybackItem({
        type,
        query: searchQuery,
        first: options.first ?? false,
        dependencies,
        choosers,
        runTask,
      });
      if (!selection) return;
      const started = await startPlayback(selection, options.track);

      const config = await dependencies.config.read();
      const shouldWatch = options.watch ?? config.watchAfterPlay;
      dependencies.output.log(started);
      if (shouldWatch) {
        await startWatching({
          player: dependencies.player,
          refreshIntervalMs: config.refreshIntervalMs,
        });
      }
    });

  return program;
}

function describeCurrentItemChange(nowPlaying: NowPlaying, saved: boolean): string {
  const { name, byline } = describeNowPlaying(nowPlaying);
  const kind = savableItem(nowPlaying)?.kind ?? nowPlaying.kind;
  const words = LIBRARY_ITEM_WORDS[kind];
  const verb = saved ? words.saved : words.removed;
  if (kind === 'audiobook') return `${verb} audiobook ${byline}`;
  return `${verb}${kind === 'episode' ? ' episode' : ''} ${name} — ${byline}`;
}

function formatCollectionPage<Item>(
  title: string,
  view: PageView<Item>,
  formatItem: (item: Item, index: number) => string,
  styles: OutputStyles,
): string {
  const range =
    view.items.length === 0
      ? ''
      : ` · ${view.startIndex + 1}-${view.startIndex + view.items.length}${view.total === undefined ? '' : ` of ${view.total}`}`;
  const items =
    view.items.length === 0
      ? ['No playable items on this page.']
      : view.items.map((item, index) => formatItem(item, view.startIndex + index));
  return [styles.heading(`${title} — page ${view.pageNumber}${range}`), '', ...items, ''].join(
    '\n',
  );
}


const RESUME_NOTE = 'Episodes start where you stopped listening, unless you finished them.';
const VIDEO_PODCAST_NOTE = `Video podcasts: after you open the Spotify desktop app, it starts video for
other apps only once you have played something in the app yourself. Until
then, spoti reports that Spotify did not start the episode. Play any song or
podcast in the Spotify app, then try again.`;
const CHAPTER_NOTE = `Chapters start where you stopped listening, unless you finished them.
Audiobooks are available only where Spotify sells them.`;
const AUDIOBOOK_CONTINUE_NOTE = `spoti play audiobook without --track continues the book: from the furthest
chapter you started after the last one you finished, or from the chapter after
the last finished one.`;
const DOCS_NOTE = 'Details: https://github.com/bzenky/spoti#podcasts-and-audiobooks';

/** Help text under --help: the given notes as paragraphs. */
const helpNotes = (...notes: string[]): string => `\n${notes.join('\n\n')}`;

/** The library kinds that `save`, `unsave`, `follow`, and `unfollow` search for. */
type SearchableLibraryKind = Extract<LibraryItemKind, 'album' | 'podcast' | 'audiobook' | 'artist' | 'playlist'>;

/** The episode name, with its show when Spotify reported it. */
function episodeLabel(episode: Episode): string {
  const name = sanitizeOneLineText(episode.name);
  return episode.show ? `${name} — ${sanitizeOneLineText(episode.show)}` : name;
}

/** What `play <type> <query>` and the library commands can search for. */
type PlayableType = 'track' | 'episode' | SpotifyContextType | 'show' | 'audiobook';

/** The types whose `--track <number>` picks a track, episode, or chapter to start from. */
const TRACK_NUMBERED_TYPES: ReadonlySet<PlayableType> = new Set(['album', 'playlist', 'show', 'audiobook']);

type PlaybackSelection =
  | { type: 'track'; uri: string; label: string; albumUri?: string }
  | { type: SpotifyContextType; uri: string; label: string; totalTracks?: number }
  | { type: 'show'; uri: string; label: string; show: Show }
  | { type: 'audiobook'; uri: string; label: string; audiobook: Audiobook }
  | { type: 'episode'; uri: string; label: string; episode: Episode };

interface Choosers {
  track: typeof selectTrack;
  album: typeof selectAlbum;
  artist: typeof selectArtist;
  playlist: typeof selectPlaylist;
  show: typeof selectShow;
  audiobook: typeof selectAudiobook;
  episode: typeof selectEpisode;
}

interface SelectPlaybackItemOptions {
  type: PlayableType;
  query: string;
  first: boolean;
  dependencies: AppDependencies;
  choosers: Choosers;
  runTask: <Result>(label: string, task: () => Promise<Result>) => Promise<Result>;
}

async function selectPlaybackItem(
  options: SelectPlaybackItemOptions,
): Promise<PlaybackSelection | null> {
  const { choosers, dependencies, first, query } = options;
  const { search } = dependencies;
  const find = async <Item>(
    noun: SearchNoun,
    searchItems: () => Promise<Item[]>,
    choose: (items: Item[]) => Promise<Item | null>,
  ): Promise<Item | null> => {
    const items = await options.runTask(`Searching ${noun}…`, searchItems);
    if (items.length === 0) return reportNoResults(dependencies.output, noun, query);
    const selected = first ? items[0] ?? null : await choose(items);
    if (!selected) dependencies.output.log('Selection cancelled.');
    return selected;
  };
  const context = (type: SpotifyContextType, item: Album | Artist | Playlist): PlaybackSelection => ({
    type,
    uri: item.uri,
    label: sanitizeOneLineText(item.name),
    ...('totalTracks' in item ? { totalTracks: item.totalTracks } : {}),
  });

  switch (options.type) {
    case 'track': {
      const track = await find('tracks', () => search.searchTracks(query), choosers.track);
      return track && {
        type: 'track',
        uri: track.uri,
        label: `${sanitizeOneLineText(track.name)} — ${track.artists.map(sanitizeOneLineText).join(', ')}`,
        ...(track.albumUri ? { albumUri: track.albumUri } : {}),
      };
    }
    case 'album': {
      const album = await find('albums', () => search.searchAlbums(query), choosers.album);
      return album && context('album', album);
    }
    case 'artist': {
      const artist = await find('artists', () => search.searchArtists(query), choosers.artist);
      return artist && context('artist', artist);
    }
    case 'playlist': {
      if (!/^\d+$/.test(query)) {
        const playlist = await find('playlists', () => search.searchPlaylists(query), choosers.playlist);
        return playlist && context('playlist', playlist);
      }
      const playlist = await options.runTask('Loading playlist…', () =>
        dependencies.playlist.getPlaylistByNumber(Number(query)),
      );
      if (!playlist) throw playlistNumberOutOfRange(query);
      return context('playlist', playlist);
    }
    case 'show': {
      const show = await find('podcasts', () => search.searchShows(query), choosers.show);
      return show && { type: 'show', uri: show.uri, label: sanitizeOneLineText(show.name), show };
    }
    case 'audiobook': {
      const audiobook = await find('audiobooks', () => search.searchAudiobooks(query), choosers.audiobook);
      return audiobook && {
        type: 'audiobook',
        uri: audiobook.uri,
        label: sanitizeOneLineText(audiobook.name),
        audiobook,
      };
    }
    case 'episode': {
      const episode = await find('episodes', () => search.searchEpisodes(query), choosers.episode);
      return episode && { type: 'episode', uri: episode.uri, label: sanitizeOneLineText(episode.name), episode };
    }
  }
}

type SearchNoun = 'tracks' | 'albums' | 'artists' | 'playlists' | 'podcasts' | 'episodes' | 'audiobooks';

function playlistNumberOutOfRange(number: string): ConfigurationError {
  return new ConfigurationError(
    `Playlist number ${number} is out of range. Run: spoti playlist list`,
  );
}

function reportNoResults(
  output: Output,
  type: SearchNoun,
  query: string,
): null {
  output.log(`No ${type} found for "${sanitizeOneLineText(query)}".`);
  return null;
}

/** The type word of `play <type> <query>`. `podcast` is another word for `show`. */
function parsePlayableType(value: string | undefined): PlayableType | null {
  switch (value) {
    case 'track':
    case 'episode':
    case 'album':
    case 'artist':
    case 'playlist':
    case 'show':
    case 'audiobook':
      return value;
    case 'podcast':
      return 'show';
    default:
      return null;
  }
}

async function applyVolumeInput(
  player: Pick<PlayerService, 'changeVolume' | 'setVolume'>,
  input: VolumeInput,
): Promise<number> {
  return input.relative ? player.changeVolume(input.value) : player.setVolume(input.value);
}

interface SeekInput {
  relative: boolean;
  milliseconds: number;
}

function parseSeekInput(value: string): SeekInput {
  const relative = value.startsWith('+') || value.startsWith('-');
  const sign = value.startsWith('-') ? -1 : 1;
  const time = relative ? value.slice(1) : value;
  const parts = time.split(':');
  if (parts.length > 2 || parts.some((part) => !/^\d+$/.test(part))) {
    throw new ConfigurationError(
      'Seek position must be seconds or minutes:seconds, such as 90, 1:30, +30, or -10.',
    );
  }

  const minutes = parts.length === 2 ? Number(parts[0]) : 0;
  const seconds = Number(parts.at(-1));
  if (!Number.isSafeInteger(minutes) || !Number.isSafeInteger(seconds) || seconds >= 60 && parts.length === 2) {
    throw new ConfigurationError(
      'Seek position must be seconds or minutes:seconds, such as 90, 1:30, +30, or -10.',
    );
  }
  return {
    relative,
    milliseconds: sign * (minutes * 60 + seconds) * 1_000,
  };
}

function formatQueueItem(
  item: { name: string; subtitle: string; durationMs: number },
  styles: OutputStyles,
): string {
  const name = styles.name(sanitizeOneLineText(item.name));
  const metadata = styles.metadata(
    `${sanitizeOneLineText(item.subtitle)} · ${formatDuration(item.durationMs)}`,
  );
  return `${name} — ${metadata}`;
}

interface VolumeInput {
  relative: boolean;
  value: number;
}

function parseVolumeInput(value: string): VolumeInput {
  if (/^[+-]\d+$/.test(value)) {
    const delta = Number(value);
    if (Number.isSafeInteger(delta) && Math.abs(delta) <= 100) {
      return { relative: true, value: delta };
    }
    throw new ConfigurationError('Relative volume must be between -100 and +100.');
  }
  if (/^\d+$/.test(value)) {
    const volume = Number(value);
    if (Number.isSafeInteger(volume) && volume <= 100) {
      return { relative: false, value: volume };
    }
  }
  throw new ConfigurationError('Volume must be from 0 to 100, or a change such as +10 or -10.');
}

function parseConfigKey(value: string): ConfigKey {
  if (CONFIG_KEYS.includes(value as ConfigKey)) return value as ConfigKey;
  throw new ConfigurationError(
    `Unknown configuration key "${value}". Valid keys: ${CONFIG_KEYS.join(', ')}.`,
  );
}

function formatConfig(config: Awaited<ReturnType<ConfigStore['read']>>): string {
  return CONFIG_KEYS.map((key) => `${key}: ${String(config[key])}`).join('\n');
}


function parseCompletionShell(value: string): CompletionShell {
  if (value === 'bash' || value === 'zsh' || value === 'fish') return value;
  throw new ConfigurationError('Completion shell must be "bash", "zsh", or "fish".');
}

function parseLimit(value: string): number {
  const limit = /^\d+$/.test(value) ? Number(value) : Number.NaN;
  if (!Number.isInteger(limit) || limit < 1 || limit > 10) {
    throw new Error('Search limit must be an integer between 1 and 10.');
  }
  return limit;
}

function parseTrackNumber(value: string): number {
  const track = /^\d+$/.test(value) ? Number(value) : Number.NaN;
  if (!Number.isSafeInteger(track) || track < 1) {
    throw new Error('Track number must be a whole number from 1.');
  }
  return track;
}

type PlaylistSource = 'top' | 'recent' | 'liked';
type TopRange = 'short' | 'medium' | 'long';

const PLAYLIST_FILL_DEFAULT = 50;

/** `title` labels `spoti top` pages; `since` ends "your top tracks of the last …". */
const TOP_RANGES: Readonly<Record<TopRange, { value: TopItemsRange; title: string; since: string }>> = {
  short: { value: 'short_term', title: 'short term (~4 weeks)', since: '4 weeks' },
  medium: { value: 'medium_term', title: 'medium term (~6 months)', since: '6 months' },
  long: { value: 'long_term', title: 'long term (~1 year)', since: 'year' },
};

function parseTopRange(value: string): TopRange {
  const range = value.toLocaleLowerCase();
  if (range === 'short' || range === 'medium' || range === 'long') return range;
  throw new ConfigurationError('Choose a top-items range: short, medium, or long.');
}

function parsePlaylistSource(value: string): PlaylistSource {
  const source = value.toLocaleLowerCase();
  if (source === 'top' || source === 'recent' || source === 'liked') return source;
  throw new ConfigurationError('Choose what to fill the playlist with: --from top, recent, or liked.');
}

function parsePlaylistFillLimit(value: string): number {
  const limit = /^\d+$/.test(value) ? Number(value) : Number.NaN;
  if (!Number.isInteger(limit) || limit < 1 || limit > 100) {
    throw new Error('Limit must be an integer between 1 and 100.');
  }
  return limit;
}

function parseCollectionLimit(value: string): number {
  const limit = /^\d+$/.test(value) ? Number(value) : Number.NaN;
  if (!Number.isInteger(limit) || limit < 1 || limit > 50) {
    throw new Error('Limit must be an integer between 1 and 50.');
  }
  return limit;
}
