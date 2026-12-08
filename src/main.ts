
import { runCli, type AppDependencies } from './app.js';
import { AuthService } from './services/auth.service.js';
import { CatalogService } from './services/catalog.service.js';
import { DeviceService } from './services/device.service.js';
import { LibraryService } from './services/library.service.js';
import { LyricsService } from './services/lyrics.service.js';
import { PlayerService } from './services/player.service.js';
import { PlaylistService } from './services/playlist.service.js';
import { QueueService } from './services/queue.service.js';
import { RecentService } from './services/recent.service.js';
import { SearchService } from './services/search.service.js';
import {
  compareSemanticVersions,
  UPDATE_CHECK_INTERVAL_MS,
  UpdateService,
} from './services/update.service.js';
import { savableItem } from './services/models.js';
import { FileConfigStore } from './storage/config.js';
import { FileLastRemovalStore } from './storage/last-removal.js';
import { FileShownHintsStore } from './storage/shown-hints.js';
import { FileUpdateCacheStore, type UpdateCache } from './storage/update-cache.js';
import {
  FileVersionHistoryStore,
  getUpgradeHint,
  recordVersion,
} from './storage/version-history.js';
import { SpotifyClient } from './spotify/client.js';
import { consoleOutput, createOutputStyles } from './ui/output.js';
import { startUpdateWorker } from './update-worker.js';
import { AppError, toError } from './utils/errors.js';
import { openExternal } from './utils/open-external.js';
import { VERSION } from './version.js';

const auth = new AuthService();
const spotify = new SpotifyClient(auth);
const config = new FileConfigStore();
const device = new DeviceService(spotify);
const player = new PlayerService(spotify, device, config);
const search = new SearchService(spotify);
const catalog = new CatalogService(spotify);
const playlist = new PlaylistService(spotify);
const library = new LibraryService(spotify);
const queue = new QueueService(spotify);
const recent = new RecentService(spotify);
const lyrics = new LyricsService();
const updateCache = new FileUpdateCacheStore();
const versionHistory = new FileVersionHistoryStore();
const lastRemoval = new FileLastRemovalStore();
const update = new UpdateService(VERSION, { cache: updateCache });
const dependencies: AppDependencies = {
  auth,
  catalog,
  device,
  library,
  lyrics,
  player,
  playlist,
  queue,
  recent,
  search,
  update,
  config,
  versionHistory,
  lastRemoval,
  shownHints: new FileShownHintsStore(),
  countSuccessfulSpotifyRequests: () => spotify.successfulRequests,
  output: consoleOutput,
  openExternal,
  styles: createOutputStyles(Boolean(process.stdout.isTTY), process.env),
  startTui: async () => {
    if ('NO_COLOR' in process.env) process.env.FORCE_COLOR = '0';
    // Loading the TUI takes ~400 ms, so ask Spotify for playback and its liked status meanwhile.
    const firstPlayback = player.getCurrentPlayback();
    const firstSaved = firstPlayback.then((playback) => {
      const uri = playback ? savableItem(playback)?.uri : undefined;
      return uri ? { uri, saved: library.isSaved(uri) } : null;
    });
    firstSaved.then((first) => first?.saved).catch(() => undefined);
    // Loading the TUI blocks the event loop, so let the playback request go out first.
    await new Promise((resolve) => setImmediate(resolve));
    const { startTui } = await import('./tui/index.js');
    await startTui({
      player: reuseFirstPlayback(player, firstPlayback),
      library: reuseFirstSavedStatus(library, firstSaved),
      search, queue, device, config, playlists: playlist, lastRemoval, auth, recent, catalog, lyrics, openExternal,
    });
  },
};

const firstArgument = process.argv[2] ?? '';
const tracksVersion =
  process.stderr.isTTY && !['completion', 'help', '--help', '-h', '--version', '-V'].includes(firstArgument);
const history = tracksVersion ? await versionHistory.read() : null;
const upgradeHint =
  tracksVersion && !['changelog', 'whats-new'].includes(firstArgument)
    ? getUpgradeHint(history, VERSION)
    : null;

const isUpdateCommand = process.argv[2] === 'update';
const cachedUpdate = isUpdateCommand ? null : await updateCache.read().catch(() => null);
const updateMessage = getCachedUpdateMessage(cachedUpdate, VERSION);
if (!isUpdateCommand && shouldRefreshUpdateCache(cachedUpdate, VERSION)) {
  await startUpdateWorker(VERSION, updateCache.path);
}

try {
  await runCli(process.argv, dependencies);
  if (updateMessage && process.stderr.isTTY) {
    consoleOutput.error(updateMessage);
  }
} catch (error) {
  const normalizedError = toError(error);
  consoleOutput.error(normalizedError.message);
  process.exitCode = error instanceof AppError ? error.exitCode : 1;
}

if (tracksVersion) {
  if (upgradeHint) consoleOutput.error(upgradeHint);
  const recordedHistory = recordVersion(history, VERSION);
  if (recordedHistory !== history) await versionHistory.write(recordedHistory).catch(() => undefined);
}

/** Answers the TUI's first playback request with one already in flight, then defers to `player`. */
function reuseFirstPlayback(
  player: PlayerService,
  firstPlayback: ReturnType<PlayerService['getCurrentPlayback']>,
): PlayerService {
  let pending: typeof firstPlayback | undefined = firstPlayback;
  const reusing = Object.create(player) as PlayerService;
  reusing.getCurrentPlayback = (signal?: AbortSignal) => {
    const result = pending ?? player.getCurrentPlayback(signal);
    pending = undefined;
    return result;
  };
  return reusing;
}

/** Answers the TUI's first liked-status request with one already in flight when the track matches. */
function reuseFirstSavedStatus(
  library: LibraryService,
  firstSaved: Promise<{ uri: string; saved: Promise<boolean> } | null>,
): LibraryService {
  let pending: typeof firstSaved | undefined = firstSaved;
  const reusing = Object.create(library) as LibraryService;
  reusing.isSaved = async (uri: string, signal?: AbortSignal) => {
    const first = await pending?.catch(() => null);
    pending = undefined;
    return first?.uri === uri ? first.saved : library.isSaved(uri, signal);
  };
  return reusing;
}

function shouldRefreshUpdateCache(cache: UpdateCache | null, currentVersion: string): boolean {
  if (!cache) return true;
  const age = Date.now() - cache.lastCheckedAt;
  if (age < 0 || age >= UPDATE_CHECK_INTERVAL_MS) return true;
  return (
    cache.lastSuccessfulCheck !== undefined &&
    cache.lastSuccessfulCheck.currentVersion !== currentVersion
  );
}

function getCachedUpdateMessage(
  cache: UpdateCache | null,
  currentVersion: string,
): string | null {
  const successful = cache?.lastSuccessfulCheck;
  if (!successful || successful.currentVersion !== currentVersion) return null;
  if (cache?.lastFailedCheckAt === cache?.lastCheckedAt) return null;
  const age = Date.now() - successful.checkedAt;
  if (age < 0 || age >= UPDATE_CHECK_INTERVAL_MS) return null;
  try {
    if (compareSemanticVersions(successful.latestVersion, currentVersion) <= 0) return null;
  } catch {
    return null;
  }
  return [
    `Update available: ${currentVersion} → ${successful.latestVersion}`,
    'Run: spoti update',
  ].join('\n');
}
