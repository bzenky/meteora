import { Box, Text, useApp, useBoxMetrics, useInput, useWindowSize, type DOMElement } from 'ink';
import Image, { useTerminalInfo, type ImageProtocolName } from 'ink-picture';
import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { EPISODE_LYRICS_MESSAGE } from '../services/lyrics.service.js';
import {
  nowPlayingItem,
  savableItem,
  type CurrentPlayback,
  type SavableKind,
  type Track,
} from '../services/models.js';
import { describeNowPlaying } from '../ui/output.js';
import type { LibraryItemKind, LibraryService } from '../services/library.service.js';
import type { PlayerService } from '../services/player.service.js';
import type { ConfigStore } from '../storage/config.js';
import type { LastRemovalStore } from '../storage/last-removal.js';
import { DevelopmentQuotaExceededError, needsActiveDevice } from '../utils/errors.js';
import { sanitizeOneLineText } from '../utils/text.js';
import { formatDuration } from '../utils/time.js';
import type { DeviceRequest } from './device-request.js';
import { DevicesScreen, type TuiDevice } from './devices-screen.js';
import {
  LibraryScreen,
  type LibraryPlayer,
  type LibrarySessionCache,
  type TuiLibraryAuth,
  type TuiLikedLibrary,
  type TuiPlaylistLibrary,
  type TuiRecentLibrary,
  type TuiSpokenCatalog,
} from './library-screen.js';
import { LyricsScreen, type TuiLyrics } from './lyrics-screen.js';
import { LIBRARY_CACHE_KEYS } from './library-toggle.js';
import { getNavigationScreen, type TuiScreen } from './navigation.js';
import {
  PlaylistPickerScreen,
  type PlaylistPickerSessionCache,
  type TuiPlaylistPicker,
} from './playlist-picker-screen.js';
import { QueueScreen, type TuiQueue } from './queue-screen.js';
import { HelpScreen, NavigationBar } from './screens.js';
import { ACCENT } from './theme.js';
import {
  SearchScreen,
  type OpenedSearchItem,
  type SearchSessionCache,
  type SearchSessionState,
  type TuiSearch,
} from './search-screen.js';

export const TUI_PLAYBACK_REFRESH_MS = 10_000;
/** How often to ask Spotify for the next song while a skip or a song end is settling. */
const TRACK_CHANGE_REFRESH_MS = 2_000;
/** Stop waiting for a new song after this long, so Lyrics never stays on its loading state. */
const TRACK_CHANGE_TIMEOUT_MS = 10_000;
/** A reported position below this means the same song restarted (p, or repeat one). */
const TRACK_RESTART_MS = 3_000;

/** The song being left by a skip or a song end. Spotify can keep reporting it for a moment. */
interface TrackChange {
  fromUri: string;
  startedAt: number;
}

export type TuiPlayer = Pick<
  PlayerService,
  | 'getCurrentPlayback'
  | 'seek'
  | 'setVolume'
  | 'next'
  | 'pause'
  | 'playContext'
  | 'playTrack'
  | 'playEpisode'
  | 'confirmEpisodeStarted'
  | 'previous'
  | 'resume'
  | 'setRepeat'
  | 'setShuffle'
>;

export interface TuiAppProps {
  player: TuiPlayer;
  search: TuiSearch;
  queue: TuiQueue;
  device: TuiDevice;
  openExternal?: (url: string) => Promise<unknown>;
  config: Pick<ConfigStore, 'read' | 'set' | 'resetKey'>;
  playlists: TuiPlaylistLibrary & TuiPlaylistPicker;
  lastRemoval?: LastRemovalStore;
  auth: TuiLibraryAuth;
  library: TuiLikedLibrary & Pick<LibraryService, 'isSaved' | 'saveItem' | 'removeItem'>;
  recent: TuiRecentLibrary;
  catalog: TuiSpokenCatalog;
  lyrics: TuiLyrics;
  refreshIntervalMs?: number;
  terminalSize?: { columns: number; rows: number };
}

export type TuiServices = Omit<TuiAppProps, 'refreshIntervalMs' | 'terminalSize'>;

export function TuiApp({
  player,
  search,
  queue,
  device,
  openExternal,
  config,
  playlists,
  lastRemoval,
  auth,
  library,
  recent,
  catalog,
  lyrics,
  refreshIntervalMs = TUI_PLAYBACK_REFRESH_MS,
  terminalSize,
}: TuiAppProps) {
  const { exit } = useApp();
  const windowSize = useWindowSize();
  const terminalInfo = useTerminalInfo();
  const { columns, rows } = terminalSize ?? windowSize;
  const terminalTooSmall = columns < 32 || rows < 10;
  const screenRef = useRef<DOMElement>(null);
  const screenArea = useBoxMetrics(screenRef);
  const imageProtocol = getImageProtocol(terminalInfo);
  const [activeScreen, setActiveScreen] = useState<TuiScreen>('player');
  const [playback, setPlayback] = useState<CurrentPlayback | null>(null);
  const [loading, setLoading] = useState(true);
  const [hasLoadedPlayback, setHasLoadedPlayback] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [action, setAction] = useState<string | null>(null);
  const [confirmation, setConfirmation] = useState<string | null>(null);
  const [deviceRequest, setDeviceRequest] = useState<(DeviceRequest & { returnTo: TuiScreen }) | null>(null);
  const [savedTrack, setSavedTrack] = useState<{
    uri: string;
    liked: boolean | null;
    error: string | null;
  } | null>(null);
  const [savedRefreshVersion, setSavedRefreshVersion] = useState(0);
  const savedRequest = useRef<{ uri: string; controller: AbortController } | null>(null);
  const [playlistPickerTrack, setPlaylistPickerTrack] = useState<Track | null>(null);
  const [playlistPickerReturnScreen, setPlaylistPickerReturnScreen] = useState<TuiScreen>('player');
  const [observedAt, setObservedAt] = useState(Date.now());
  const [trackChange, setTrackChange] = useState<TrackChange | null>(null);
  const [clock, setClock] = useState(Date.now());
  const actionInProgress = useRef(false);
  const refreshRequest = useRef<AbortController | null>(null);
  const refreshPromise = useRef<Promise<void> | null>(null);
  const automaticPollingStopped = useRef(false);
  const requestImmediatePlaybackRefresh = useRef<(() => void) | null>(null);
  const previousActiveScreen = useRef<TuiScreen | null>(null);
  const searchCache = useRef<SearchSessionCache>(new Map());
  const searchState = useRef<SearchSessionState>({ query: '', category: 'track', selectedIndex: 0 });
  /** A podcast or audiobook opened from Search, listed in place of the results until Esc. */
  const [searchOpened, setSearchOpened] = useState<OpenedSearchItem | null>(null);

  // Devices and the playlist picker return to Search; anywhere else leaves it.
  useEffect(() => {
    if (activeScreen !== 'search' && activeScreen !== 'devices' && activeScreen !== 'add-to-playlist') {
      setSearchOpened(null);
    }
  }, [activeScreen]);
  const libraryCache = useRef<LibrarySessionCache>(new Map());
  const playlistPickerCache = useRef<PlaylistPickerSessionCache>({ pages: [], index: 0 });

  const cancelRefresh = useCallback(() => {
    const controller = refreshRequest.current;
    refreshRequest.current = null;
    refreshPromise.current = null;
    controller?.abort();
  }, []);

  const refresh = useCallback((manual = false): Promise<void> => {
    if (manual) automaticPollingStopped.current = false;
    if (refreshPromise.current) return refreshPromise.current;

    const controller = new AbortController();
    refreshRequest.current = controller;
    const task = (async () => {
      try {
        const current = await player.getCurrentPlayback(controller.signal);
        if (controller.signal.aborted || refreshRequest.current !== controller) return;
        setPlayback((previous) => preserveTrackReference(previous, current));
        setHasLoadedPlayback(true);
        setObservedAt(Date.now());
        setError(null);
      } catch (caught) {
        if (controller.signal.aborted || refreshRequest.current !== controller) return;
        if (caught instanceof DevelopmentQuotaExceededError) automaticPollingStopped.current = true;
        setError(formatTuiError(caught));
      } finally {
        if (refreshRequest.current === controller) {
          refreshRequest.current = null;
          refreshPromise.current = null;
          setLoading(false);
        }
      }
    })();
    refreshPromise.current = task;
    return task;
  }, [player]);

  const playbackPollingActive = activeScreen === 'player' || activeScreen === 'lyrics';
  const playingItem = playback ? nowPlayingItem(playback) : null;
  const savable = playback ? savableItem(playback) : null;
  const trackUri = savable?.uri;
  const canLikeTrack = Boolean(trackUri);
  const savedWords = SAVED_WORDS[savable?.kind ?? 'track'];
  const currentSavedTrack = savedTrack?.uri === trackUri ? savedTrack : null;
  const likeStatus = !canLikeTrack ? null
    : currentSavedTrack?.liked === true ? `♥ ${savedWords.saved}`
      : currentSavedTrack?.liked === false ? `♡ ${savedWords.notSaved}`
        : currentSavedTrack?.error ? savedWords.unavailable : savedWords.checking;
  const playbackError = error ?? currentSavedTrack?.error ?? null;
  const likeHint = currentSavedTrack?.liked === true ? savedWords.remove
    : currentSavedTrack?.liked === false ? savedWords.save : '♥';

  useEffect(() => {
    if (!playbackPollingActive || !canLikeTrack || !trackUri) return;
    const controller = new AbortController();
    savedRequest.current = { uri: trackUri, controller };
    setSavedTrack({ uri: trackUri, liked: null, error: null });
    void library.isSaved(trackUri, controller.signal).then(
      (liked) => {
        if (!controller.signal.aborted) setSavedTrack({ uri: trackUri, liked, error: null });
      },
      (caught: unknown) => {
        if (!controller.signal.aborted) {
          setSavedTrack({ uri: trackUri, liked: null, error: formatTuiError(caught) });
        }
      },
    );
    return () => {
      controller.abort();
      if (savedRequest.current?.controller === controller) savedRequest.current = null;
    };
  }, [canLikeTrack, library, playbackPollingActive, savedRefreshVersion, trackUri]);

  useEffect(() => {
    if (!playbackPollingActive) return;

    let active = true;
    let polling = false;
    let playbackTimer: NodeJS.Timeout | undefined;
    const poll = async () => {
      if (!active || polling || automaticPollingStopped.current) return;
      if (playbackTimer) clearTimeout(playbackTimer);
      playbackTimer = undefined;
      polling = true;
      try {
        await refresh();
      } finally {
        polling = false;
        if (active && !automaticPollingStopped.current) {
          playbackTimer = setTimeout(() => void poll(), refreshIntervalMs);
        }
      }
    };
    requestImmediatePlaybackRefresh.current = () => {
      if (!active || automaticPollingStopped.current) return;
      if (playbackTimer) clearTimeout(playbackTimer);
      playbackTimer = undefined;
      void poll();
    };
    void poll();
    return () => {
      active = false;
      requestImmediatePlaybackRefresh.current = null;
      if (playbackTimer) clearTimeout(playbackTimer);
      cancelRefresh();
    };
  }, [cancelRefresh, playbackPollingActive, refresh, refreshIntervalMs]);

  useEffect(() => {
    const previous = previousActiveScreen.current;
    previousActiveScreen.current = activeScreen;
    if (activeScreen === 'player' && previous !== null && previous !== 'player') {
      requestImmediatePlaybackRefresh.current?.();
    }
  }, [activeScreen]);

  useEffect(() => {
    if (activeScreen !== 'player' && activeScreen !== 'lyrics') return;
    setClock(Date.now());
    const clockTimer = setInterval(() => setClock(Date.now()), 1_000);
    return () => clearInterval(clockTimer);
  }, [activeScreen]);

  /** Opens Devices so the listener can pick one, then repeats the playback there. */
  const requestDevice = useCallback((request: DeviceRequest) => {
    setDeviceRequest({ ...request, returnTo: activeScreen });
    setActiveScreen('devices');
  }, [activeScreen]);

  const runPlayerAction = useCallback(
    async (
      label: string,
      operation: () => Promise<unknown>,
      updatePlayback?: (current: CurrentPlayback, result: unknown) => CurrentPlayback,
      refreshAfter = false,
    ) => {
      if (actionInProgress.current) return;
      actionInProgress.current = true;
      setAction(label);
      setError(null);
      try {
        cancelRefresh();
        const result = await operation();
        if (updatePlayback) {
          setPlayback((current) => (current ? updatePlayback(current, result) : current));
          setObservedAt(Date.now());
        }
        if (refreshAfter) await refresh();
      } catch (caught) {
        if (needsActiveDevice(caught)) {
          requestDevice({
            purpose: 'continue playback',
            retry: async () => {
              await operation();
              return null;
            },
          });
        } else {
          setError(formatTuiError(caught));
        }
      } finally {
        actionInProgress.current = false;
        setAction(null);
      }
    },
    [cancelRefresh, refresh, requestDevice],
  );

  const playOnReadyDevice = useCallback(() => {
    if (!deviceRequest) return;
    const { retry } = deviceRequest;
    setDeviceRequest(null);
    setActiveScreen('player');
    setConfirmation(null);
    void runPlayerAction('Starting playback…', async () => {
      const started = await retry();
      if (started) setConfirmation(started);
    }, undefined, true);
  }, [deviceRequest, runPlayerAction]);

  useInput((input, key) => {
    if (input === 'x' && (terminalTooSmall || activeScreen !== 'lyrics')) {
      exit();
      return;
    }
    if (key.escape && (terminalTooSmall || activeScreen !== 'lyrics')) {
      if (activeScreen === 'player') exit();
      else setActiveScreen('player');
      return;
    }
    if (key.ctrl && input === 'r' && playbackPollingActive) {
      if (!actionInProgress.current) {
        setSavedRefreshVersion((version) => version + 1);
        void refresh(true);
      }
      return;
    }
    if (key.ctrl || key.meta) return;

    const destination = activeScreen === 'lyrics' ? undefined : getNavigationScreen(input);
    if (destination) {
      setActiveScreen(destination);
      return;
    }
    if (!playbackPollingActive) return;

    if (input === 'h') {
      if (actionInProgress.current) return;
      if (!playback || !savable || !trackUri) {
        setError(playback ? 'Spotify cannot save what is playing.' : 'Nothing is currently playing.');
        return;
      }
      if (currentSavedTrack?.liked === null || !currentSavedTrack) {
        if (currentSavedTrack?.error) setSavedRefreshVersion((version) => version + 1);
        return;
      }
      const liked = !currentSavedTrack.liked;
      const cacheKey = LIBRARY_CACHE_KEYS[SAVED_LIBRARY_KINDS[savable.kind]];
      void runPlayerAction(liked ? savedWords.saving : savedWords.removing, async () => {
        await (liked ? library.saveItem(trackUri) : library.removeItem(trackUri));
        // A status read started while navigating must not overwrite this completed save.
        if (savedRequest.current?.uri === trackUri) savedRequest.current.controller.abort();
        setSavedTrack((current) => current?.uri === trackUri
          ? { uri: trackUri, liked, error: null } : current);
        libraryCache.current.delete(cacheKey);
      });
      return;
    }

    if (input === 'a' && activeScreen === 'player') {
      setError(null);
      setConfirmation(null);
      if (!playback) {
        setError('Nothing is currently playing to add.');
      } else if (playback.kind === 'episode') {
        setError('A podcast or audiobook is playing. spoti adds only songs to playlists.');
      } else {
        setPlaylistPickerTrack(playback.track);
        setPlaylistPickerReturnScreen('player');
        setActiveScreen('add-to-playlist');
      }
      return;
    }
    if (input === ' ') {
      const operation = playback?.isPlaying ? () => player.pause() : () => player.resume();
      void runPlayerAction(
        playback?.isPlaying ? 'Pausing…' : 'Resuming…',
        operation,
        (current) => ({ ...current, isPlaying: !current.isPlaying }),
      );
      return;
    }
    if ((input === 'n' || input === 'p') && !actionInProgress.current) {
      if (trackUri) setTrackChange({ fromUri: trackUri, startedAt: Date.now() });
      void runPlayerAction(input === 'n' ? 'Skipping…' : 'Going back…', async () => {
        try {
          await (input === 'n' ? player.next() : player.previous());
        } catch (caught) {
          setTrackChange(null);
          throw caught;
        }
      }, undefined, true);
    }
    if (key.leftArrow) {
      const target = Math.max(0, progressMs - 10_000);
      void runPlayerAction(
        'Seeking backward…',
        () => player.seek(target),
        (current, result) => ({
          ...current,
          progressMs: typeof result === 'number' ? result : target,
        }),
      );
    }
    if (key.rightArrow) {
      const target = Math.min(playingItem?.durationMs ?? 0, progressMs + 10_000);
      void runPlayerAction(
        'Seeking forward…',
        () => player.seek(target),
        (current, result) => ({
          ...current,
          progressMs: typeof result === 'number' ? result : target,
        }),
      );
    }
    if (input === '0') {
      void runPlayerAction(
        'Restarting…',
        () => player.seek(0),
        (current, result) => ({ ...current, progressMs: typeof result === 'number' ? result : 0 }),
      );
      return;
    }
    if (input === '-') {
      const target = Math.max(0, (playback?.volumePercent ?? 0) - 5);
      void runPlayerAction(
        'Lowering volume…',
        () =>
          playback?.volumePercent === undefined
            ? Promise.reject(new Error('The active Spotify device does not support volume control.'))
            : player.setVolume(target),
        (current, result) => ({
          ...current,
          volumePercent: typeof result === 'number' ? result : target,
        }),
      );
    }
    if (input === '+') {
      const target = Math.min(100, (playback?.volumePercent ?? 0) + 5);
      void runPlayerAction(
        'Raising volume…',
        () =>
          playback?.volumePercent === undefined
            ? Promise.reject(new Error('The active Spotify device does not support volume control.'))
            : player.setVolume(target),
        (current, result) => ({
          ...current,
          volumePercent: typeof result === 'number' ? result : target,
        }),
      );
    }
    if (input === 's') {
      const enabled = !(playback?.shuffleState ?? false);
      void runPlayerAction(`${enabled ? 'Enabling' : 'Disabling'} shuffle…`, () =>
        player.setShuffle(enabled),
        (current) => ({ ...current, shuffleState: enabled }),
      );
    }
    if (input === 'r') {
      const mode = nextRepeatMode(playback?.repeatMode ?? 'off');
      void runPlayerAction(
        `Setting repeat to ${mode}…`,
        () => player.setRepeat(mode),
        (current) => ({ ...current, repeatMode: mode }),
      );
    }
  }, { isActive: terminalTooSmall || playbackPollingActive || activeScreen === 'help' });

  const progressMs = getDisplayedProgress(playback, observedAt, clock);
  const trackEnded = Boolean(
    playback?.isPlaying && playingItem && playingItem.durationMs > 0
      && progressMs >= playingItem.durationMs,
  );
  const trackChanging = trackEnded || trackChange !== null;
  const waitingForTrack = trackChange !== null;

  useEffect(() => {
    if (trackEnded && trackUri) {
      setTrackChange((current) => current ?? { fromUri: trackUri, startedAt: Date.now() });
    }
  }, [trackEnded, trackUri]);

  // The change is over once Spotify reports, after it began, another song, a restart, or no playback.
  useEffect(() => {
    if (!trackChange || observedAt <= trackChange.startedAt) return;
    if (!playback?.isPlaying || nowPlayingItem(playback).uri !== trackChange.fromUri
      || playback.progressMs < TRACK_RESTART_MS) {
      setTrackChange(null);
    }
  }, [observedAt, playback, trackChange]);

  useEffect(() => {
    if (!trackChange) return;
    const timeout = setTimeout(
      () => setTrackChange(null),
      Math.max(0, trackChange.startedAt + TRACK_CHANGE_TIMEOUT_MS - Date.now()),
    );
    return () => clearTimeout(timeout);
  }, [trackChange]);

  const playingUri = playingItem?.uri;
  const playingUriRef = useRef(playingUri);
  useEffect(() => {
    playingUriRef.current = playingUri;
  }, [playingUri]);

  // Search and Library start playback without the player screen seeing it, so Lyrics waits for the new song.
  const startingPlayer = useMemo<LibraryPlayer>(() => {
    const started = <T,>(result: T): T => {
      const fromUri = playingUriRef.current;
      if (fromUri) setTrackChange({ fromUri, startedAt: Date.now() });
      return result;
    };
    return {
      playTrack: async (...args) => started(await player.playTrack(...args)),
      playContext: async (...args) => started(await player.playContext(...args)),
      playEpisode: async (...args) => started(await player.playEpisode(...args)),
      confirmEpisodeStarted: (...args) => player.confirmEpisodeStarted(...args),
    };
  }, [player]);

  // Ask for the new song every few seconds instead of waiting for the regular poll.
  useEffect(() => {
    if (!waitingForTrack || !playbackPollingActive) return;
    // A skip refreshes once it completes; a song end has nothing else asking yet.
    if (!actionInProgress.current) requestImmediatePlaybackRefresh.current?.();
    const retry = setInterval(() => requestImmediatePlaybackRefresh.current?.(), TRACK_CHANGE_REFRESH_MS);
    return () => clearInterval(retry);
  }, [playbackPollingActive, waitingForTrack]);

  if (terminalTooSmall) {
    return (
      <Box width={columns} height={rows} paddingX={1} alignItems="center">
        <Text wrap="truncate-end">Terminal too small — resize to at least 32×10. Press x to exit.</Text>
      </Box>
    );
  }

  return (
    <Box
      borderStyle="round"
      flexDirection="column"
      paddingX={1}
      width={columns}
      height={rows}
      overflow="hidden"
    >
      <Text bold color={ACCENT}>
        spoti
      </Text>
      <Box marginTop={1}>
        <NavigationBar activeScreen={activeScreen} compact={columns < 78} />
      </Box>
      <Box ref={screenRef} marginTop={1} flexDirection="column" flexGrow={1} minHeight={0} overflow="hidden">
        {activeScreen === 'player' ? (
          <>
            {loading ? (
              <Text>Loading current playback…</Text>
            ) : error && !hasLoadedPlayback ? (
              <Text dimColor>Playback state unavailable. Press Ctrl+R to retry.</Text>
            ) : playback ? (
              <PlaybackView
                playback={playback}
                likeStatus={likeStatus}
                progressMs={progressMs}
                contentWidth={columns - 4}
                artworkViewport={`${columns}x${rows}`}
                artworkHeight={getArtworkHeight(terminalInfo)}
                // Measured, because the key hints below wrap to a width-dependent number of lines.
                // Each status message under the Player takes two more lines.
                availableRows={Math.max(1, (screenArea.hasMeasured ? screenArea.height : rows - 10)
                  - 2 * [action, playbackError, confirmation].filter(Boolean).length)}
                compact={rows < 16}
                {...(columns >= 64 && rows >= 18 && imageProtocol ? { imageProtocol } : {})}
              />
            ) : (
              <Text dimColor>Nothing is currently playing.</Text>
            )}
            {action ? (
              <Box marginTop={1}>
                <Text color="yellow">{action}</Text>
              </Box>
            ) : null}
            {playbackError ? (
              <Box marginTop={1}>
                <Text color="red">{playbackError}</Text>
              </Box>
            ) : null}
            {confirmation ? (
              <Box marginTop={1}>
                <Text color="green">{confirmation}</Text>
              </Box>
            ) : null}
          </>
        ) : activeScreen === 'add-to-playlist' && playlistPickerTrack ? (
          <PlaylistPickerScreen
            playlists={playlists}
            track={playlistPickerTrack}
            sessionCache={playlistPickerCache.current}
            availableRows={Math.max(1, rows - 8)}
            onAdded={(playlist) => {
              setConfirmation(
                `Added ${sanitizeOneLineText(playlistPickerTrack.name)} to ${sanitizeOneLineText(playlist.name)}.`,
              );
              setActiveScreen('player');
            }}
            onBack={() => setActiveScreen(playlistPickerReturnScreen)}
            onExit={exit}
          />
        ) : activeScreen === 'lyrics' ? (
          <LyricsScreen
            lyrics={lyrics}
            track={playback?.kind === 'track' ? playback.track : null}
            {...(playback?.kind === 'episode' ? episodeLyricsProps(playback) : {})}
            progressMs={progressMs}
            playbackStatus={playback
              ? `${likeStatus ? `${likeStatus} · ` : ''}${playback.isPlaying ? 'Playing' : 'Paused'} · ${formatDuration(progressMs)} / ${formatDuration(nowPlayingItem(playback).durationMs)} · Volume: ${playback.volumePercent ?? 'Unavailable'}${playback.volumePercent === undefined ? '' : '%'} · Shuffle: ${playback.shuffleState ? 'On' : 'Off'} · Repeat: ${formatRepeatMode(playback.repeatMode)}`
              : 'Playback unavailable. Press Ctrl+R to refresh.'}
            playbackAction={action}
            playbackError={playbackError}
            trackChanging={trackChanging}
            availableRows={Math.max(1, rows - 8)}
            onBack={() => setActiveScreen('player')}
            onExit={exit}
          />
        ) : activeScreen === 'help' ? (
          <HelpScreen availableRows={Math.max(1, rows - 8)} />
        ) : activeScreen === 'search' && searchOpened ? (
          <LibraryScreen
            key={searchOpened.kind === 'show' ? searchOpened.show.id : searchOpened.audiobook.id}
            opened={searchOpened}
            playlists={playlists}
            auth={auth}
            library={library}
            recent={recent}
            catalog={catalog}
            player={startingPlayer}
            onDeviceNeeded={requestDevice}
            sessionCache={libraryCache.current}
            availableRows={Math.max(1, rows - 8)}
            onBack={() => setSearchOpened(null)}
            onExit={exit}
          />
        ) : activeScreen === 'search' ? (
          <SearchScreen
            search={search}
            player={startingPlayer}
            library={library}
            auth={auth}
            onDeviceNeeded={requestDevice}
            onOpen={setSearchOpened}
            sessionCache={searchCache.current}
            sessionState={searchState.current}
            availableRows={Math.max(1, rows - 8)}
            onLibraryChange={(kind) => libraryCache.current.delete(LIBRARY_CACHE_KEYS[kind])}
            onAddToPlaylist={(track) => {
              setPlaylistPickerTrack(track);
              setPlaylistPickerReturnScreen('search');
              setActiveScreen('add-to-playlist');
            }}
            onBack={() => {
              searchState.current = { query: '', category: 'track', selectedIndex: 0 };
              setActiveScreen('player');
            }}
            onExit={exit}
          />
        ) : activeScreen === 'queue' ? (
          <QueueScreen
            queue={queue}
            search={search}
            availableRows={Math.max(1, rows - 8)}
            onBack={() => setActiveScreen('player')}
            onExit={exit}
          />
        ) : activeScreen === 'devices' ? (
          <DevicesScreen
            device={device}
            {...(openExternal ? { openExternal } : {})}
            config={config}
            availableRows={Math.max(1, rows - 8)}
            {...(deviceRequest ? { purpose: deviceRequest.purpose, onDeviceReady: playOnReadyDevice } : {})}
            onBack={() => {
              setDeviceRequest(null);
              setActiveScreen(deviceRequest?.returnTo ?? 'player');
            }}
            onExit={exit}
          />
        ) : (
          <LibraryScreen
            playlists={playlists}
            {...(lastRemoval ? { lastRemoval } : {})}
            auth={auth}
            library={library}
            recent={recent}
            catalog={catalog}
            player={startingPlayer}
            onDeviceNeeded={requestDevice}
            sessionCache={libraryCache.current}
            availableRows={Math.max(1, rows - 8)}
            onBack={() => setActiveScreen('player')}
            onExit={exit}
          />
        )}
      </Box>
      <Box marginTop={1} flexWrap="wrap">
        <Text dimColor>
          {activeScreen === 'player'
            ? rows < 16
              ? `[space] [h] ${likeHint} [a] [y] [?] [x]`
              : `[space] Play/Pause  [n/p] Track  [←/→] Seek  [0] Restart  [-/+] Volume  [s] Shuffle  [r] Repeat  [h] ${likeHint}  [a] Add  [Ctrl+R] Refresh  [y] Lyrics  [?] Help  [x/Esc] Exit`
            : activeScreen === 'help'
              ? '[Esc] Back to Player  [x] Exit'
              : activeScreen === 'lyrics'
                ? rows < 16
                  ? `[space] [n/p] [h] ${likeHint}`
                  : `[space] Play/Pause  [n/p] Track  [←/→] Seek  [0] Restart  [-/+] Volume  [s] Shuffle  [r] Repeat  [h] ${likeHint}  [Ctrl+R] Refresh`
                : activeScreen === 'add-to-playlist'
                  ? '[↑/↓] Select  [Enter] Add  [n/p] Page  [Esc] Cancel  [Ctrl+X] Exit'
                  : '[Esc] Back  [Ctrl+X] Exit'}
        </Text>
      </Box>
    </Box>
  );
}

function getArtworkHeight({ cellWidth, cellHeight }: ReturnType<typeof useTerminalInfo>): number {
  if (!Number.isFinite(cellWidth) || !Number.isFinite(cellHeight) || cellWidth <= 0 || cellHeight <= 0) {
    return 9;
  }
  // Keep a square cover in pixel space, within the existing nine-row layout budget.
  return Math.max(1, Math.min(9, Math.round(18 * cellWidth / cellHeight)));
}

/**
 * Windows Terminal erases graphics under any line Ink rewrites, and ink-picture re-places the image
 * only when it re-renders. So the Player keeps per-second text off the artwork's rows, and the
 * artwork re-renders only when the text beside it changes (redrawKey) or the image itself does.
 */
const Artwork = memo(function Artwork({ src, height, protocol }: {
  src: string;
  height: number;
  protocol: ImageProtocolName;
  redrawKey: string;
}) {
  return (
    <Box flexDirection="column" aria-label="Album artwork">
      <Image
        src={src}
        width={18}
        height={height}
        objectFit="contain"
        protocol={protocol}
        // ink-picture keeps alt text behind graphics-protocol images, even after loading.
        alt=" "
      />
    </Box>
  );
});

function PlaybackView({
  playback,
  likeStatus,
  progressMs,
  contentWidth,
  artworkViewport,
  artworkHeight,
  availableRows,
  compact,
  imageProtocol,
}: {
  playback: CurrentPlayback;
  likeStatus: string | null;
  progressMs: number;
  contentWidth: number;
  artworkViewport: string;
  artworkHeight: number;
  /** Rows the Player content may use; the artwork layout must fit, or Ink draws lines over each other. */
  availableRows: number;
  compact: boolean;
  imageProtocol?: ImageProtocolName;
}) {
  const status = playback.isPlaying ? '▶' : '⏸';
  const { name, byline, details, durationMs } = describeNowPlaying(playback);
  const { imageUrl } = nowPlayingItem(playback);
  const volume = `Volume: ${playback.volumePercent === undefined ? 'Unavailable' : `${playback.volumePercent}%`}`;
  const shuffle = `Shuffle: ${playback.shuffleState === undefined ? 'Unknown' : playback.shuffleState ? 'On' : 'Off'}`;
  const repeat = `Repeat: ${formatRepeatMode(playback.repeatMode)}`;
  const device = playback.deviceName ? sanitizeOneLineText(playback.deviceName) : null;
  const like = likeStatus ? (
    <Text wrap="truncate-end" {...(likeStatus.startsWith('♥') ? { color: ACCENT } : { dimColor: true })}>
      {likeStatus}
    </Text>
  ) : null;

  const album = playback.kind === 'track' ? sanitizeOneLineText(playback.track.album) : null;
  const artworkLayout = imageProtocol && imageUrl && !compact
    ? fitArtworkLayout(artworkHeight, availableRows, 3 + Number(Boolean(album)) + Number(Boolean(device)))
    : null;
  if (imageProtocol && imageUrl && artworkLayout) {
    return (
      <Box flexDirection="column">
        <Box flexDirection="row" columnGap={4}>
          <Artwork
            // Resizing can clear terminal graphics without invalidating the loaded image.
            key={artworkViewport}
            src={imageUrl}
            height={artworkLayout.artworkHeight}
            protocol={imageProtocol}
            redrawKey={[status, name, byline, album, volume, shuffle, repeat, device].join('\u0000')}
          />
          <Box flexDirection="column" flexShrink={1} justifyContent="center">
            <PlaybackTitle status={status} isPlaying={playback.isPlaying} name={name} />
            {artworkLayout.gap ? <Text> </Text> : null}
            <Text wrap="truncate-end">{byline}</Text>
            {album ? <Text dimColor wrap="truncate-end">{album}</Text> : null}
            {artworkLayout.gap ? <Text> </Text> : null}
            <PlaybackSettings playback={playback} />
            {device ? <Text dimColor wrap="truncate-end">{device}</Text> : null}
          </Box>
        </Box>
        {/* Blank lines, not margins: here a Box with marginTop={0} drew its text one row too low. */}
        {Array.from({ length: artworkLayout.gapBelow }, (_, index) => <Text key={index}> </Text>)}
        <PlaybackProgress progressMs={progressMs} durationMs={durationMs} contentWidth={contentWidth} maxBarWidth={52} />
        {like && artworkLayout.gapLike ? <Text> </Text> : null}
        {like}
      </Box>
    );
  }

  return (
    <Box flexDirection="column">
      <PlaybackTitle status={status} isPlaying={playback.isPlaying} name={name} />
      <Text dimColor wrap="truncate-end">{details}</Text>
      <Box flexDirection="column" marginTop={compact ? 0 : 1}>
        <PlaybackProgress progressMs={progressMs} durationMs={durationMs} contentWidth={contentWidth} maxBarWidth={24} />
        {like}
      </Box>
      {!compact ? (
        <Box marginTop={1} flexWrap="wrap" columnGap={2}>
          <Text>{volume}</Text>
          <Text>{shuffle}</Text>
          <Text>{repeat}</Text>
        </Box>
      ) : null}
      {!compact && device ? <Text dimColor wrap="truncate-end">Device: {device}</Text> : null}
    </Box>
  );
}

const MIN_ARTWORK_ROWS = 4;
/**
 * Spacing options from roomiest to tightest: blank lines inside the text block, above the progress
 * bar, and between the progress bar and the liked status.
 */
const ARTWORK_SPACING = [
  { gap: 1, gapBelow: 2, gapLike: 1 },
  { gap: 1, gapBelow: 1, gapLike: 1 },
  { gap: 1, gapBelow: 1, gapLike: 0 },
  { gap: 0, gapBelow: 1, gapLike: 0 },
  { gap: 0, gapBelow: 0, gapLike: 0 },
] as const;

/**
 * Picks the roomiest artwork layout that fits in availableRows, shrinking the artwork if needed.
 * Returns null when even the tightest one does not fit, so the Player falls back to its text layout.
 */
export function fitArtworkLayout(artworkHeight: number, availableRows: number, textLines: number) {
  for (const { gap, gapBelow, gapLike } of ARTWORK_SPACING) {
    const belowRows = 2 + gapLike; // progress bar and liked status
    const height = Math.min(artworkHeight, availableRows - gapBelow - belowRows);
    const besideRows = Math.max(height, textLines + 2 * gap);
    if (height >= MIN_ARTWORK_ROWS && besideRows + gapBelow + belowRows <= availableRows) {
      return { artworkHeight: height, gap, gapBelow, gapLike };
    }
  }
  return null;
}

function PlaybackProgress({ progressMs, durationMs, contentWidth, maxBarWidth }: {
  progressMs: number;
  durationMs: number;
  contentWidth: number;
  maxBarWidth: number;
}) {
  const progress = formatDuration(progressMs);
  const duration = formatDuration(durationMs);
  const barWidth = Math.min(maxBarWidth, Math.max(0, contentWidth - progress.length - duration.length - 2));
  if (barWidth < 6) return <Text>{progress} / {duration}</Text>;
  const ratio = durationMs > 0 ? Math.min(1, Math.max(0, progressMs / durationMs)) : 0;
  const completed = Math.round(ratio * barWidth);
  return (
    <Text>
      {progress} <Text color={ACCENT}>{'━'.repeat(completed)}</Text>
      <Text dimColor>{'─'.repeat(barWidth - completed)}</Text> <Text dimColor>{duration}</Text>
    </Text>
  );
}

/** Volume, shuffle, and repeat on one line, with dimmed labels and active modes in the accent color. */
function PlaybackSettings({ playback }: { playback: CurrentPlayback }) {
  const volume = playback.volumePercent === undefined ? 'Unavailable' : `${playback.volumePercent}%`;
  const shuffle = playback.shuffleState === undefined ? 'Unknown' : playback.shuffleState ? 'On' : 'Off';
  const repeat = formatRepeatMode(playback.repeatMode);
  return (
    <Text wrap="truncate-end">
      <Text dimColor>Volume:</Text> {volume}
      <Text dimColor> · Shuffle:</Text> <Text {...(playback.shuffleState ? { color: ACCENT } : {})}>{shuffle}</Text>
      <Text dimColor> · Repeat:</Text>{' '}
      <Text {...(playback.repeatMode && playback.repeatMode !== 'off' ? { color: ACCENT } : {})}>{repeat}</Text>
    </Text>
  );
}

function PlaybackTitle({ status, isPlaying, name }: {
  status: string;
  isPlaying: boolean;
  /** Already sanitized. */
  name: string;
}) {
  return (
    <Text wrap="truncate-end">
      <Text color={isPlaying ? ACCENT : 'yellow'}>{status}</Text>{' '}
      <Text bold>{name}</Text>
    </Text>
  );
}

function getImageProtocol(terminalInfo: ReturnType<typeof useTerminalInfo>): ImageProtocolName | undefined {
  if (terminalInfo.supportsKittyGraphics) return 'kitty';
  if (terminalInfo.supportsITerm2Graphics) return 'iterm2';
  if (terminalInfo.supportsSixelGraphics) return 'sixel';
  return undefined;
}

const SAVED_WORDS = {
  track: {
    saved: 'Liked', notSaved: 'Not liked', save: 'Like', remove: 'Unlike',
    saving: 'Liking track…', removing: 'Unliking track…',
    checking: 'Checking liked status…', unavailable: 'Like status unavailable',
  },
  episode: {
    saved: 'Saved', notSaved: 'Not saved', save: 'Save', remove: 'Remove',
    saving: 'Saving episode…', removing: 'Removing episode…',
    checking: 'Checking saved status…', unavailable: 'Saved status unavailable',
  },
  audiobook: {
    saved: 'Audiobook saved', notSaved: 'Audiobook not saved', save: 'Save', remove: 'Remove',
    saving: 'Saving audiobook…', removing: 'Removing audiobook…',
    checking: 'Checking saved status…', unavailable: 'Saved status unavailable',
  },
} as const satisfies Record<SavableKind, Record<string, string>>;

const SAVED_LIBRARY_KINDS = {
  track: 'track',
  episode: 'episode',
  audiobook: 'audiobook',
} as const satisfies Record<SavableKind, LibraryItemKind>;

function episodeLyricsProps(playback: CurrentPlayback): { notice: string; heading: string } {
  const { name, byline } = describeNowPlaying(playback);
  return { notice: EPISODE_LYRICS_MESSAGE, heading: `${name} — ${byline}` };
}

function preserveTrackReference(
  previous: CurrentPlayback | null,
  current: CurrentPlayback | null,
): CurrentPlayback | null {
  if (previous?.kind === 'track' && current?.kind === 'track' && previous.track.uri === current.track.uri) {
    return { ...current, track: previous.track };
  }
  if (previous?.kind === 'episode' && current?.kind === 'episode'
    && previous.episode.uri === current.episode.uri) {
    return { ...current, episode: previous.episode };
  }
  return current;
}

function getDisplayedProgress(
  playback: CurrentPlayback | null,
  observedAt: number,
  clock: number,
): number {
  if (!playback) return 0;
  const elapsed = playback.isPlaying ? Math.max(0, clock - observedAt) : 0;
  return Math.min(nowPlayingItem(playback).durationMs, playback.progressMs + elapsed);
}

function nextRepeatMode(mode: CurrentPlayback['repeatMode']): 'off' | 'track' | 'context' {
  if (mode === 'off' || mode === undefined) return 'track';
  if (mode === 'track') return 'context';
  return 'off';
}

function formatRepeatMode(mode: CurrentPlayback['repeatMode']): string {
  if (mode === 'track') return 'Track';
  if (mode === 'context') return 'Context';
  if (mode === 'off') return 'Off';
  return 'Unknown';
}

function formatTuiError(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error);
  return sanitizeOneLineText(message) || 'Unable to update Spotify playback.';
}
