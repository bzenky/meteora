import { Box, Text, useBoxMetrics, useInput, type DOMElement } from 'ink';
import { useCallback, useEffect, useRef, useState } from 'react';

import type { AuthService } from '../services/auth.service.js';
import type { CatalogService } from '../services/catalog.service.js';
import type { LibraryService } from '../services/library.service.js';
import type {
  Album,
  Artist,
  Audiobook,
  Episode,
  Playlist,
  PlaylistDetailsChanges,
  Show,
  TopItemsRange,
  Track,
} from '../services/models.js';
import type { ArtistCursorToken, OffsetToken, RecentCursorToken } from '../services/pagination.js';
import type { PlayerService } from '../services/player.service.js';
import type { PlaylistService } from '../services/playlist.service.js';
import type { RecentService } from '../services/recent.service.js';
import type { LastRemovalStore } from '../storage/last-removal.js';
import { formatEpisode, plainOutputStyles } from '../ui/output.js';
import { needsActiveDevice } from '../utils/errors.js';
import { blankControlCharacters, sanitizeOneLineText } from '../utils/text.js';
import type { DeviceRequest } from './device-request.js';
import type { OpenedSearchItem } from './search-screen.js';
import { createListWindow } from './viewport.js';
import { removeLastGrapheme } from './input.js';
import {
  LIBRARY_CACHE_KEYS,
  albumTarget,
  artistTarget,
  audiobookTarget,
  episodeTarget,
  playlistTarget,
  podcastTarget,
  toggleLibraryItem,
  trackTarget,
  type LibraryToggleTarget,
} from './library-toggle.js';
import { matchesPlaylistTrack } from './playlist-filter.js';
import { ACCENT } from './theme.js';

export type LibraryCategory =
  | 'playlists'
  | 'albums'
  | 'artists'
  | 'liked'
  | 'podcasts'
  | 'episodes'
  | 'audiobooks'
  | 'recent'
  | 'top-tracks'
  | 'top-artists';

export type TuiPlaylistLibrary = Pick<
  PlaylistService,
  'getPlaylistItemsPage' | 'listPlaylistsPage' | 'updatePlaylistDetails' | 'moveItem' | 'getItemAt' | 'removeItem' | 'restoreItem'
>;
export type TuiLibraryAuth = Pick<AuthService, 'getCurrentUser'>;
export type TuiLikedLibrary = Pick<
  LibraryService,
  | 'getLikedTracksPage'
  | 'getTopTracksPage'
  | 'getTopArtistsPage'
  | 'getSavedAlbumsPage'
  | 'getFollowedArtistsPage'
  | 'getSavedShowsPage'
  | 'getSavedEpisodesPage'
  | 'getSavedAudiobooksPage'
  | 'toggleSaved'
>;
export type TuiSpokenCatalog = Pick<CatalogService, 'getShowEpisodesPage' | 'getAudiobookChaptersPage'>;
export type TuiRecentLibrary = Pick<RecentService, 'getRecentlyPlayedPage'>;
export type LibraryPlayer = Pick<
  PlayerService,
  'playContext' | 'playTrack' | 'playEpisode' | 'confirmEpisodeStarted'
>;

export interface LibraryScreenProps {
  playlists: TuiPlaylistLibrary;
  lastRemoval?: LastRemovalStore;
  auth: TuiLibraryAuth;
  library: TuiLikedLibrary;
  recent: TuiRecentLibrary;
  catalog: TuiSpokenCatalog;
  player: LibraryPlayer;
  sessionCache?: LibrarySessionCache;
  availableRows?: number;
  /** Called instead of showing an error when no device is active, with a way to repeat the playback. */
  onDeviceNeeded?(request: DeviceRequest): void;
  /** Opens straight into a podcast or audiobook, as Search does; Esc there calls onBack. */
  opened?: OpenedSearchItem;
  onBack(): void;
  onExit?(): void;
}

type Location =
  | { kind: 'category'; category: LibraryCategory }
  | { kind: 'playlist'; playlist: Playlist }
  | { kind: 'show'; show: Show }
  | { kind: 'audiobook'; audiobook: Audiobook };

type PageToken = OffsetToken | RecentCursorToken | ArtistCursorToken;
type DisplayRow =
  | { kind: 'playlist'; playlist: Playlist }
  | { kind: 'album'; album: Album; detail?: string }
  | { kind: 'artist'; artist: Artist }
  | { kind: 'track'; track: Track; detail?: string }
  | { kind: 'show'; show: Show }
  | { kind: 'audiobook'; audiobook: Audiobook }
  /** `withShow` is false inside the episode's own podcast or audiobook. */
  | { kind: 'episode'; episode: Episode; withShow: boolean };

interface CachedPage {
  rows: DisplayRow[];
  nextToken: PageToken | null;
}

interface PageSession {
  pages: CachedPage[];
  index: number;
}

export type LibrarySessionCache = Map<string, PageSession>;

const CATEGORIES: readonly LibraryCategory[] = [
  'playlists',
  'albums',
  'artists',
  'liked',
  'recent',
  'top-tracks',
  'top-artists',
  // Last, so every older category keeps its place; ← from Playlists reaches them first.
  'podcasts',
  'episodes',
  'audiobooks',
];
const LABELS: Record<LibraryCategory, string> = {
  playlists: 'Playlists',
  albums: 'Albums',
  artists: 'Artists',
  liked: 'Liked',
  podcasts: 'Podcasts',
  episodes: 'Episodes',
  audiobooks: 'Audiobooks',
  recent: 'Recent',
  'top-tracks': 'Top tracks',
  'top-artists': 'Top artists',
};
const TOP_RANGES: readonly TopItemsRange[] = ['short_term', 'medium_term', 'long_term'];
const LIBRARY_PAGE_SIZE = 20;
/**
 * A category switch that follows another within this long waits this long
 * before loading, so holding Tab sends no request for the categories it passes.
 * A switch after a pause loads at once.
 */
export const CATEGORY_SETTLE_MS = 250;
const PLAYLIST_TRACK_PAGE_SIZE = 50;

export function LibraryScreen({
  playlists,
  lastRemoval,
  auth,
  library,
  recent,
  catalog,
  player,
  sessionCache,
  availableRows = 10,
  onDeviceNeeded,
  opened,
  onBack,
  onExit,
}: LibraryScreenProps) {
  const [location, setLocation] = useState<Location>(
    opened ? (opened.kind === 'show' ? { kind: 'show', show: opened.show } : { kind: 'audiobook', audiobook: opened.audiobook })
      : { kind: 'category', category: 'playlists' },
  );
  // Keys can arrive before React re-renders, so category switches read and move this, not `location`.
  const locationRef = useRef(location);
  locationRef.current = location;
  const regionRef = useRef<DOMElement>(null);
  const footerRef = useRef<DOMElement>(null);
  const [pageIndex, setPageIndex] = useState(0);
  const [topRange, setTopRange] = useState<TopItemsRange>('medium_term');
  const [page, setPage] = useState<CachedPage | null>(null);
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [loading, setLoading] = useState(true);
  const [playing, setPlaying] = useState(false);
  const [saving, setSaving] = useState(false);
  const [togglingSaved, setTogglingSaved] = useState(false);
  const [warning, setWarning] = useState<string | null>(null);
  const [editMode, setEditMode] = useState<'menu' | 'name' | 'description' | 'visibility' | 'move-target' | 'remove-confirm' | null>(null);
  const [draft, setDraft] = useState('');
  const draftRef = useRef('');
  const [error, setError] = useState<string | null>(null);
  const [confirmation, setConfirmation] = useState<string | null>(null);
  const [retryVersion, setRetryVersion] = useState(0);
  const [filterQuery, setFilterQuery] = useState<string | null>(null);
  const filterQueryRef = useRef<string | null>(null);
  const filterSelection = useRef(0);
  const filterRowsRef = useRef<DisplayRow[]>([]);
  const [filterRows, setFilterRows] = useState<DisplayRow[]>([]);
  const [filterLoading, setFilterLoading] = useState(false);
  const [filterError, setFilterError] = useState<string | null>(null);
  const [filterRetryVersion, setFilterRetryVersion] = useState(0);
  const filterRequest = useRef<AbortController | null>(null);
  const filterOrigin = useRef({ pageIndex: 0, selectedIndex: 0 });
  const localSessions = useRef<LibrarySessionCache>(new Map());
  const sessions = sessionCache ?? localSessions.current;
  const request = useRef<AbortController | null>(null);
  const requestVersion = useRef(0);
  const restoreSelection = useRef<number | null>(null);
  /** Set by a category switch in a burst of switches, so the next load waits for the burst to end. */
  const settleNextLoad = useRef(false);
  const lastCategorySwitchAt = useRef(Number.NEGATIVE_INFINITY);

  const locationKey = getLocationKey(location, topRange);

  const cancelRequest = useCallback(() => {
    requestVersion.current += 1;
    request.current?.abort();
    request.current = null;
  }, []);

  useEffect(() => cancelRequest, [cancelRequest]);

  useEffect(() => {
    const version = ++requestVersion.current;
    const settle = settleNextLoad.current;
    settleNextLoad.current = false;
    request.current?.abort();
    request.current = null;
    setSelectedIndex(0);
    setError(null);

    const session = getSession(sessions, locationKey);
    const cached = session.pages[pageIndex];
    if (cached) {
      session.index = pageIndex;
      setPage(cached);
      setLoading(false);
      return;
    }

    const token = pageIndex === 0
      ? undefined
      : session.pages[pageIndex - 1]?.nextToken
        ?? (location.kind === 'playlist' ? { offset: pageIndex * PLAYLIST_TRACK_PAGE_SIZE } : undefined);
    if (pageIndex > 0 && !token) {
      setPage(session.pages[session.index] ?? null);
      setLoading(false);
      return;
    }

    let active = true;
    const controller = new AbortController();
    request.current = controller;
    setPage(null);
    setLoading(true);

    const load = async () => {
      try {
        const loaded = await loadPage(
          location,
          token ?? undefined,
          playlists,
          library,
          recent,
          catalog,
          topRange,
          controller.signal,
        );
        if (controller.signal.aborted || !active || version !== requestVersion.current) return;
        session.pages[pageIndex] = loaded;
        session.index = pageIndex;
        setPage(loaded);
      } catch (caught) {
        if (controller.signal.aborted || !active || version !== requestVersion.current) return;
        setError(`Unable to load ${getLocationLabel(location).toLowerCase()}: ${formatError(caught)}`);
      } finally {
        if (active && version === requestVersion.current) {
          request.current = null;
          setLoading(false);
        }
      }
    };

    const timer = settle ? setTimeout(() => void load(), CATEGORY_SETTLE_MS) : undefined;
    if (!settle) void load();
    return () => {
      clearTimeout(timer);
      active = false;
      requestVersion.current += 1;
      request.current?.abort();
      request.current = null;
    };
  }, [catalog, library, location, locationKey, pageIndex, playlists, recent, retryVersion, sessions, topRange]);

  useEffect(() => {
    if (!page || restoreSelection.current === null) return;
    setSelectedIndex(Math.min(restoreSelection.current, Math.max(0, page.rows.length - 1)));
    restoreSelection.current = null;
  }, [page]);

  const filterActive = filterQuery !== null;
  const playlistId = location.kind === 'playlist' ? location.playlist.id : null;

  useEffect(() => {
    if (!filterActive || !playlistId) return;
    const controller = new AbortController();
    filterRequest.current = controller;
    const session = getSession(sessions, `playlist:${playlistId}`);
    setFilterLoading(true);
    setFilterError(null);
    const scan = async () => {
      const rows: DisplayRow[] = [];
      try {
        let index = 0;
        for (;;) {
          let cached = session.pages[index];
          if (!cached) {
            const token = index === 0 ? undefined : session.pages[index - 1]?.nextToken;
            if (index > 0 && !token) break;
            const loaded = await playlists.getPlaylistItemsPage(
              playlistId, token as OffsetToken | undefined, PLAYLIST_TRACK_PAGE_SIZE, controller.signal,
            );
            if (controller.signal.aborted) return;
            cached = { rows: loaded.items.map((track) => ({ kind: 'track', track })), nextToken: loaded.nextToken };
            session.pages[index] = cached;
          }
          if (controller.signal.aborted) return;
          rows.push(...cached.rows);
          filterRowsRef.current = [...rows];
          setFilterRows(filterRowsRef.current);
          if (!cached.nextToken) break;
          index += 1;
        }
      } catch (caught) {
        if (!controller.signal.aborted) setFilterError(formatError(caught));
      } finally {
        if (!controller.signal.aborted) setFilterLoading(false);
      }
    };
    void scan();
    return () => {
      controller.abort();
      if (filterRequest.current === controller) filterRequest.current = null;
    };
  }, [filterActive, filterRetryVersion, playlistId, playlists, sessions]);

  const displayRows = filterActive
    ? filterRows.filter((row) => row.kind === 'track' && matchesPlaylistTrack(row.track, filterQuery))
    : page?.rows ?? [];

  const changeCategory = useCallback(
    (direction: -1 | 1) => {
      // A category still loading does not hold Tab: leaving it cancels its load before it is sent.
      const from = locationRef.current;
      if (from.kind !== 'category' || playing) return;
      const current = CATEGORIES.indexOf(from.category);
      const category = CATEGORIES[(current + direction + CATEGORIES.length) % CATEGORIES.length];
      if (!category) return;
      const nextLocation: Location = { kind: 'category', category };
      const now = Date.now();
      settleNextLoad.current = now - lastCategorySwitchAt.current < CATEGORY_SETTLE_MS;
      lastCategorySwitchAt.current = now;
      locationRef.current = nextLocation;
      setWarning(null);
      setLocation(nextLocation);
      setPageIndex(getSession(sessions, getLocationKey(nextLocation, topRange)).index);
    },
    [playing, sessions, topRange],
  );

  const goBack = useCallback(() => {
    cancelRequest();
    setPlaying(false);
    setSaving(false);
    setTogglingSaved(false);
    setWarning(null);
    setEditMode(null);
    draftRef.current = '';
    setDraft('');
    if (location.kind !== 'category' && !opened) {
      const nextLocation: Location = { kind: 'category', category: PARENT_CATEGORIES[location.kind] };
      setLocation(nextLocation);
      setPageIndex(getSession(sessions, getLocationKey(nextLocation, topRange)).index);
      return;
    }
    onBack();
  }, [cancelRequest, location.kind, onBack, opened, sessions, topRange]);

  const updateCachedPlaylist = useCallback((updated: Playlist) => {
    for (const session of sessions.values()) {
      for (const cachedPage of session.pages) {
        cachedPage.rows = cachedPage.rows.map((row) =>
          row.kind === 'playlist' && row.playlist.id === updated.id
            ? { kind: 'playlist', playlist: updated }
            : row,
        );
      }
    }
  }, [sessions]);

  const savePlaylistChanges = useCallback(async (changes: PlaylistDetailsChanges) => {
    if (location.kind !== 'playlist' || saving) return;
    const controller = new AbortController();
    request.current = controller;
    setSaving(true);
    setError(null);
    try {
      await playlists.updatePlaylistDetails(location.playlist.id, changes, controller.signal);
      if (controller.signal.aborted) return;
      const updated = { ...location.playlist, ...changes };
      updateCachedPlaylist(updated);
      setLocation({ kind: 'playlist', playlist: updated });
      setEditMode(null);
      draftRef.current = '';
      setDraft('');
      setConfirmation('✓ Playlist updated.');
    } catch (caught) {
      if (controller.signal.aborted) return;
      setError(`Unable to update playlist: ${formatError(caught)}`);
    } finally {
      if (request.current === controller) {
        request.current = null;
        setSaving(false);
      }
    }
  }, [location, playlists, saving, updateCachedPlaylist]);

  const openEditMenu = useCallback(async () => {
    if (location.kind !== 'playlist' || loading || playing || saving) return;
    cancelRequest();
    const controller = new AbortController();
    request.current = controller;
    setError(null);
    try {
      const user = await auth.getCurrentUser();
      if (controller.signal.aborted) return;
      if (location.playlist.ownerId !== user.id) {
        setError('You can edit only playlists you own.');
        return;
      }
      setEditMode('menu');
      setConfirmation(null);
    } catch (caught) {
      if (controller.signal.aborted) return;
      setError(`Unable to verify playlist ownership: ${formatError(caught)}`);
    } finally {
      if (request.current === controller) request.current = null;
    }
  }, [auth, cancelRequest, loading, location, playing, saving]);

  const moveSelectedTrack = useCallback(async (to: number) => {
    if (location.kind !== 'playlist' || saving) return;
    const row = page?.rows[selectedIndex];
    if (!row || row.kind !== 'track') return;
    const from = pageIndex * PLAYLIST_TRACK_PAGE_SIZE + selectedIndex + 1;
    const controller = new AbortController();
    request.current = controller;
    setSaving(true);
    setError(null);
    try {
      const user = await auth.getCurrentUser();
      if (controller.signal.aborted) return;
      if (location.playlist.ownerId !== user.id) {
        setError('You can edit only playlists you own.');
        return;
      }
      await playlists.moveItem(location.playlist.id, from, to, controller.signal);
      if (controller.signal.aborted) return;
      sessions.delete(locationKey);
      setPage(null);
      setPageIndex(0);
      setEditMode(null);
      draftRef.current = '';
      setDraft('');
      setRetryVersion((current) => current + 1);
      setConfirmation(`✓ Moved ${formatTrack(row.track)} to position ${to}.`);
    } catch (caught) {
      if (controller.signal.aborted) return;
      setError(`Unable to move playlist item: ${formatError(caught)}`);
    } finally {
      if (request.current === controller) {
        request.current = null;
        setSaving(false);
      }
    }
  }, [auth, location, locationKey, page, pageIndex, playlists, saving, selectedIndex, sessions]);

  const removeSelectedTrack = useCallback(async () => {
    if (location.kind !== 'playlist' || saving) return;
    const row = page?.rows[selectedIndex];
    if (!row || row.kind !== 'track') return;
    const position = pageIndex * PLAYLIST_TRACK_PAGE_SIZE + selectedIndex + 1;
    const controller = new AbortController();
    request.current = controller;
    setSaving(true);
    setError(null);
    try {
      const user = await auth.getCurrentUser();
      if (controller.signal.aborted) return;
      if (location.playlist.ownerId !== user.id) {
        setError('You can edit only playlists you own.');
        return;
      }
      const target = await playlists.getItemAt(location.playlist.id, position, controller.signal);
      if (controller.signal.aborted) return;
      if (target.track.uri !== row.track.uri) {
        restoreSelection.current = selectedIndex;
        sessions.delete(locationKey);
        setPage(null);
        setEditMode(null);
        setRetryVersion((current) => current + 1);
        setConfirmation('The playlist changed since it was loaded, so nothing was removed. It has been reloaded; check the selection and try again.');
        return;
      }
      await playlists.removeItem(target, controller.signal);
      // The removal already happened, so a record that cannot be saved only costs the undo.
      await lastRemoval
        ?.write({
          version: 1,
          playlistId: location.playlist.id,
          playlistName: location.playlist.name,
          position,
          track: { uri: row.track.uri, name: row.track.name, artists: row.track.artists },
          removedAt: Date.now(),
        })
        .catch(() => undefined);
      if (controller.signal.aborted) return;
      const lastOnPage = page.rows.length === 1 && pageIndex > 0;
      restoreSelection.current = lastOnPage ? Number.MAX_SAFE_INTEGER : selectedIndex;
      sessions.delete(locationKey);
      setPage(null);
      if (lastOnPage) setPageIndex(pageIndex - 1);
      setEditMode(null);
      setRetryVersion((current) => current + 1);
      setConfirmation(`✓ Removed ${formatTrack(row.track)}. Press u to undo.`);
    } catch (caught) {
      if (controller.signal.aborted) return;
      setError(`Unable to remove playlist item: ${formatError(caught)}`);
    } finally {
      if (request.current === controller) {
        request.current = null;
        setSaving(false);
      }
    }
  }, [auth, lastRemoval, location, locationKey, page, pageIndex, playlists, saving, selectedIndex, sessions]);

  const restoreLastRemoval = useCallback(async () => {
    if (location.kind !== 'playlist' || saving) return;
    setWarning(null);
    setConfirmation(null);
    setError(null);
    const controller = new AbortController();
    request.current = controller;
    setSaving(true);
    try {
      const removal = (await lastRemoval?.read().catch(() => null)) ?? null;
      if (controller.signal.aborted) return;
      if (!removal || removal.playlistId !== location.playlist.id) {
        setWarning('Nothing to undo in this playlist.');
        return;
      }
      const position = await playlists.restoreItem(removal, controller.signal);
      await lastRemoval?.clear().catch(() => undefined);
      if (controller.signal.aborted) return;
      sessions.delete(locationKey);
      setPage(null);
      setPageIndex(0);
      setEditMode(null);
      setRetryVersion((current) => current + 1);
      const artists = removal.track.artists.map(sanitizeOneLineText).join(', ');
      setConfirmation(
        `✓ Put back ${sanitizeOneLineText(removal.track.name)} — ${artists} at position ${position}.`,
      );
    } catch (caught) {
      if (controller.signal.aborted) return;
      setError(`Unable to put the track back: ${formatError(caught)}`);
    } finally {
      if (request.current === controller) {
        request.current = null;
        setSaving(false);
      }
    }
  }, [lastRemoval, location, locationKey, playlists, saving, sessions]);

  const toggleSelectedSaved = useCallback(async () => {
    if (togglingSaved) return;
    const row = page?.rows[selectedIndex];
    const target = row ? getToggleTarget(row) : null;
    if (!target) return;

    const controller = new AbortController();
    request.current = controller;
    setTogglingSaved(true);
    setError(null);
    setWarning(null);
    setConfirmation(null);
    try {
      const outcome = await toggleLibraryItem({ library, auth }, target, controller.signal, (kind) => {
        sessions.delete(LIBRARY_CACHE_KEYS[kind]);
      });
      if (controller.signal.aborted) return;
      if (!outcome.changed) {
        setWarning(outcome.message);
        return;
      }
      setConfirmation(outcome.message);
      if (LIBRARY_CACHE_KEYS[target.kind] === locationKey) {
        restoreSelection.current = selectedIndex;
        setPage(null);
        setPageIndex(0);
        setRetryVersion((current) => current + 1);
      }
    } catch (caught) {
      if (controller.signal.aborted) return;
      setError(`Unable to update your library: ${formatError(caught)}`);
    } finally {
      if (request.current === controller) request.current = null;
      setTogglingSaved(false);
    }
  }, [auth, library, locationKey, page, selectedIndex, sessions, togglingSaved]);

  const playSelected = useCallback(async (selection?: DisplayRow) => {
    const selected = selection ?? displayRows[selectedIndex];
    if (!selected || OPENABLE_ROWS.has(selected.kind) || playing) return;

    cancelRequest();
    const controller = new AbortController();
    const version = requestVersion.current;
    request.current = controller;
    setPlaying(true);
    setError(null);
    setConfirmation(null);
    setWarning(null);
    try {
      await playRow(selected, player, controller.signal);
      if (controller.signal.aborted || version !== requestVersion.current) return;
      setConfirmation(`▶ Playing ${formatRowName(selected)}`);
      if (selected.kind === 'episode') {
        // A video podcast may be accepted but never start; say so instead of leaving "Playing" up.
        void player.confirmEpisodeStarted(selected.episode, controller.signal).catch((caught: unknown) => {
          if (controller.signal.aborted || version !== requestVersion.current) return;
          setConfirmation(null);
          setWarning(formatError(caught));
        });
      }
    } catch (caught) {
      if (controller.signal.aborted || version !== requestVersion.current) return;
      if (needsActiveDevice(caught) && onDeviceNeeded) {
        onDeviceNeeded({
          purpose: `play ${formatRowName(selected)}`,
          retry: async () => {
            await playRow(selected, player, new AbortController().signal);
            if (selected.kind === 'episode') await player.confirmEpisodeStarted(selected.episode);
            return `▶ Playing ${formatRowName(selected)}`;
          },
        });
        return;
      }
      setError(`Unable to start playback: ${formatError(caught)}`);
    } finally {
      if (version === requestVersion.current) {
        request.current = null;
        setPlaying(false);
      }
    }
  }, [cancelRequest, displayRows, onDeviceNeeded, player, playing, selectedIndex]);

  useInput((input, key) => {
    if (key.ctrl && input === 'x') {
      filterRequest.current?.abort();
      cancelRequest();
      onExit?.();
      return;
    }
    if (key.escape) {
      if (filterQueryRef.current !== null) {
        filterQueryRef.current = null;
        filterRowsRef.current = [];
        filterRequest.current?.abort();
        cancelRequest();
        setPlaying(false);
        setError(null);
        setConfirmation(null);
        setFilterQuery(null);
        setFilterRows([]);
        setFilterError(null);
        setPageIndex(filterOrigin.current.pageIndex);
        setSelectedIndex(filterOrigin.current.selectedIndex);
        return;
      }
      if (editMode) {
        cancelRequest();
        setSaving(false);
        setEditMode(null);
        draftRef.current = '';
        setDraft('');
      } else {
        goBack();
      }
      return;
    }
    if (key.ctrl && input === 'r' && filterQueryRef.current !== null) {
      if (!filterLoading) {
        setFilterLoading(true);
        setFilterRetryVersion((current) => current + 1);
      }
      return;
    }
    if (key.ctrl || key.meta) return;
    if (filterQueryRef.current !== null) {
      const matches = filterRowsRef.current.filter((row) => row.kind === 'track'
        && matchesPlaylistTrack(row.track, filterQueryRef.current ?? ''));
      if (key.upArrow && matches.length) {
        filterSelection.current = (filterSelection.current - 1 + matches.length) % matches.length;
        setSelectedIndex(filterSelection.current);
      } else if (key.downArrow && matches.length) {
        filterSelection.current = (filterSelection.current + 1) % matches.length;
        setSelectedIndex(filterSelection.current);
      } else if (key.return) {
        const selected = matches[filterSelection.current];
        if (selected) void playSelected(selected);
      } else if (key.backspace || key.delete) {
        filterQueryRef.current = removeLastGrapheme(filterQueryRef.current);
        setFilterQuery(filterQueryRef.current);
        filterSelection.current = 0;
        setSelectedIndex(0);
      } else if (input && !key.tab && !key.leftArrow && !key.rightArrow) {
        // Sentinels keep leading/trailing spaces while stripping pasted controls.
        const text = sanitizeOneLineText(`_${input}_`).slice(1, -1);
        filterQueryRef.current += text;
        setFilterQuery(filterQueryRef.current);
        filterSelection.current = 0;
        setSelectedIndex(0);
      }
      return;
    }
    if (editMode === 'menu') {
      if (input === 'n') {
        const value = location.kind === 'playlist' ? location.playlist.name : '';
        draftRef.current = value;
        setDraft(value);
        setEditMode('name');
      } else if (input === 'd') {
        const value = location.kind === 'playlist' ? location.playlist.description : '';
        draftRef.current = value;
        setDraft(value);
        setEditMode('description');
      } else if (input === 'v' && location.kind === 'playlist') {
        setEditMode('visibility');
      } else if (input === 'm' && location.kind === 'playlist') {
        draftRef.current = '';
        setDraft('');
        setEditMode('move-target');
      } else if (input === 'r' && location.kind === 'playlist') {
        const row = page?.rows[selectedIndex];
        if (row?.kind === 'track') setEditMode('remove-confirm');
      }
      return;
    }
    if (editMode === 'remove-confirm') {
      if (input === 'y') {
        void removeSelectedTrack();
      } else {
        setEditMode(null);
      }
      return;
    }
    if (editMode === 'visibility') {
      if (input === 'y' && location.kind === 'playlist') {
        void savePlaylistChanges({ isPublic: !(location.playlist.isPublic ?? false) });
      } else if (input === 'n') {
        setEditMode(null);
      }
      return;
    }
    if (editMode === 'move-target') {
      if (key.return) {
        const target = Number(draftRef.current);
        if (!/^\d+$/.test(draftRef.current) || !Number.isSafeInteger(target) || target < 1) {
          setError('Enter a positive playlist position.');
          return;
        }
        void moveSelectedTrack(target);
      } else if (key.backspace || key.delete) {
        draftRef.current = draftRef.current.slice(0, -1);
        setDraft(draftRef.current);
      } else if (/^\d$/.test(input)) {
        draftRef.current += input;
        setDraft(draftRef.current);
      }
      return;
    }
    if (editMode === 'name' || editMode === 'description') {
      if (key.return) {
        void savePlaylistChanges(editMode === 'name' ? { name: draftRef.current } : { description: draftRef.current });
      } else if (key.backspace || key.delete) {
        draftRef.current = draftRef.current.slice(0, -1);
        setDraft(draftRef.current);
      } else if (input && !key.return) {
        draftRef.current += input;
        setDraft(draftRef.current);
      }
      return;
    }
    // Switching category works while a page loads, so passing a category never waits for Spotify.
    if (location.kind === 'category' && (key.tab || key.rightArrow || key.leftArrow)) {
      if (!saving && !togglingSaved) changeCategory(key.leftArrow ? -1 : 1);
      return;
    }
    if (loading || playing || saving || togglingSaved) return;
    if (input === 'h' && !error) {
      void toggleSelectedSaved();
      return;
    }
    if (input === '/' && location.kind === 'playlist' && page) {
      filterOrigin.current = { pageIndex, selectedIndex };
      filterRowsRef.current = [];
      filterQueryRef.current = '';
      filterSelection.current = 0;
      setFilterRows([]);
      setFilterQuery('');
      setFilterLoading(true);
      setFilterError(null);
      setSelectedIndex(0);
      setError(null);
      setConfirmation(null);
      return;
    }
    if (input === 'e' && location.kind === 'playlist') {
      void openEditMenu();
      return;
    }
    if (input === 'u' && location.kind === 'playlist' && !error) {
      void restoreLastRemoval();
      return;
    }
    if (error && (input === 'r' || key.return)) {
      setRetryVersion((current) => current + 1);
      return;
    }
    if (
      location.kind === 'category' &&
      (location.category === 'top-tracks' || location.category === 'top-artists') &&
      input === 't'
    ) {
      const currentRange = TOP_RANGES.indexOf(topRange);
      const nextRange = TOP_RANGES[(currentRange + 1) % TOP_RANGES.length];
      if (nextRange) {
        setTopRange(nextRange);
        setPageIndex(getSession(sessions, getLocationKey(location, nextRange)).index);
      }
      return;
    }
    if (key.upArrow && page?.rows.length) {
      setSelectedIndex((current) => (current - 1 + page.rows.length) % page.rows.length);
      return;
    }
    if (key.downArrow && page?.rows.length) {
      setSelectedIndex((current) => (current + 1) % page.rows.length);
      return;
    }
    if (input === 'n' && page?.nextToken) {
      setPageIndex((current) => current + 1);
      return;
    }
    if (input === 'p' && pageIndex > 0) {
      setPageIndex((current) => current - 1);
      return;
    }
    if (key.return) {
      const selected = page?.rows[selectedIndex];
      const opened = selected ? openedLocation(selected) : null;
      if (opened) {
        const nextLocation = opened;
        setWarning(null);
        setLocation(nextLocation);
        setPageIndex(getSession(sessions, getLocationKey(nextLocation, topRange)).index);
      } else {
        void playSelected();
      }
    }
  });

  const hasPrevious = pageIndex > 0;
  const hasNext = Boolean(page?.nextToken);
  const region = useBoxMetrics(regionRef);
  const footer = useBoxMetrics(footerRef);
  // The list gets what the region has left after the footer and the list's top margin.
  // Before the first layout pass, guess low so the first frame cannot overflow either.
  const listRows = region.hasMeasured && footer.hasMeasured
    ? Math.max(1, region.height - footer.height - 1)
    : Math.max(1, availableRows - 10);
  const visibleRows = createListWindow(displayRows, selectedIndex, listRows);

  return (
    <Box flexDirection="column" height={availableRows} flexShrink={1} minHeight={0} overflow="hidden">
      <Text bold wrap={filterActive ? 'truncate-end' : 'wrap'}>{getLocationTitle(location)}</Text>
      {location.kind === 'category' ? (
        <Box marginTop={1} flexWrap="wrap" columnGap={2}>
          {CATEGORIES.map((category) => (
            <Text
              key={category}
              {...(category === location.category
                ? { bold: true, color: ACCENT }
                : { dimColor: true })}
            >
              {LABELS[category]}
            </Text>
          ))}
        </Box>
      ) : (
        <Text dimColor>{getLocationLabel(location)}</Text>
      )}
      {filterActive ? (
        <>
          <Text wrap="truncate-end">Filter: {blankControlCharacters(filterQuery)}</Text>
          <Text dimColor wrap="truncate-end">{displayRows.length} matches · {filterRows.length} tracks loaded</Text>
          {filterLoading ? <Text color="yellow">Loading playlist…</Text> : null}
          {filterError ? (
            <>
              <Text color="red" wrap="truncate-end">{filterError}</Text>
              <Text dimColor>Ctrl+R retry · Esc clear filter</Text>
            </>
          ) : null}
        </>
      ) : null}
      {location.kind === 'category' && location.category.startsWith('top-') ? (
        <Text dimColor>{rangeLabel(topRange)}</Text>
      ) : null}

      <Box ref={regionRef} flexDirection="column" flexGrow={1} flexBasis={0} minHeight={0} overflow="hidden">
        <Box marginTop={1} flexDirection="column" flexShrink={0}>
          {filterActive && displayRows.length === 0 ? (
            <Text dimColor>{filterLoading ? 'Searching playlist…' : filterError ? 'Search incomplete.' : 'No matching tracks.'}</Text>
          ) : null}
          {loading ? <Text color="yellow">Loading {getLocationLabel(location).toLowerCase()}…</Text> : null}
          {!filterActive && !loading && !error && page?.rows.length === 0 ? (
            <Text dimColor>No {getLocationLabel(location).toLowerCase()} found.</Text>
          ) : null}
          {!loading && (!error || filterActive) && visibleRows.hiddenAbove > 0 ? (
            <Text dimColor>↑ {visibleRows.hiddenAbove} more</Text>
          ) : null}
          {!loading && (!error || filterActive)
            ? visibleRows.items.map((row, visibleIndex) => {
                const index = visibleRows.startIndex + visibleIndex;
                return (
                  <Text
                    key={`${getRowKey(row)}:${index}`}
                    wrap="truncate-end"
                    {...(index === selectedIndex ? { color: ACCENT } : {})}
                  >
                    {index === selectedIndex ? '›' : ' '} {formatRow(row)}
                  </Text>
                );
              })
            : null}
          {!loading && (!error || filterActive) && visibleRows.hiddenBelow > 0 ? (
            <Text dimColor>↓ {visibleRows.hiddenBelow} more</Text>
          ) : null}
        </Box>

        <Box ref={footerRef} flexDirection="column" flexShrink={0}>
          {error ? (
            <Box flexDirection="column">
              <Text color="red">{error}</Text>
              <Text dimColor>{filterActive ? 'Enter retry playback · Esc clear filter' : 'Press r or Enter to retry.'}</Text>
            </Box>
          ) : null}
          {playing ? <Text color="yellow">Starting playback…</Text> : null}
          {saving ? <Text color="yellow">Updating playlist…</Text> : null}
          {togglingSaved ? <Text color="yellow">Updating your library…</Text> : null}
          {warning ? <Text color="yellow">{warning}</Text> : null}
          {confirmation ? <Text color="green">{confirmation}</Text> : null}
          {editMode === 'menu' ? (
            <Box flexDirection="column">
              <Text bold>Edit playlist</Text>
              <Text dimColor>[n] Name · [d] Description · [v] Visibility · [m] Move selected track · [r] Remove selected track · [Esc] Cancel</Text>
            </Box>
          ) : null}
          {editMode === 'name' ? (
            <Box flexDirection="column">
              <Text>New playlist name: {blankControlCharacters(draft)}</Text>
              <Text dimColor>Enter save · Esc cancel</Text>
            </Box>
          ) : null}
          {editMode === 'description' ? (
            <Box flexDirection="column">
              <Text>New playlist description: {blankControlCharacters(draft)}</Text>
              <Text dimColor>Enter save · Esc cancel</Text>
            </Box>
          ) : null}
          {editMode === 'visibility' && location.kind === 'playlist' ? (
            <Box flexDirection="column">
              <Text>Make this playlist {location.playlist.isPublic ? 'private' : 'public'}? [y/N]</Text>
            </Box>
          ) : null}
          {editMode === 'remove-confirm' && location.kind === 'playlist' && page?.rows[selectedIndex]?.kind === 'track' ? (
            <Box flexDirection="column">
              <Text>Remove {formatTrack(page.rows[selectedIndex].track)} from {sanitizeOneLineText(location.playlist.name)}? Every copy of this track is removed. [y/N]</Text>
            </Box>
          ) : null}
          {editMode === 'move-target' ? (
            <Box flexDirection="column">
              <Text>Move selected track to position: {blankControlCharacters(draft)}</Text>
              <Text dimColor>Enter move · Esc cancel</Text>
            </Box>
          ) : null}
          {!filterActive && !loading && !error ? (
            <Text dimColor>
              Page {pageIndex + 1} · {hasPrevious ? 'p previous' : 'p unavailable'} ·{' '}
              {hasNext ? 'n next' : 'n unavailable'}
            </Text>
          ) : null}
          <Box marginTop={1}>
            <Text dimColor>
              {filterActive
                ? 'Type to filter · ↑/↓ select · Enter play · Esc clear · Ctrl+R retry'
                : editMode
                ? 'Type to edit · Enter save · Esc cancel'
              : <>Enter {location.kind === 'category' && OPENING_CATEGORIES.has(location.category) ? 'open/play' : 'play'} · ↑/↓ select · n/p page · h like/save/follow{location.kind === 'category' ? ` · Tab/←/→ category${location.category.startsWith('top-') ? ' · t time range' : ''}` : location.kind === 'playlist' ? ' · / filter · e edit, then m move or r remove track' : ''} · Esc back</>}
            </Text>
          </Box>
        </Box>
      </Box>
    </Box>
  );
}

function getSession(sessions: Map<string, PageSession>, key: string): PageSession {
  const existing = sessions.get(key);
  if (existing) return existing;
  const session: PageSession = { pages: [], index: 0 };
  sessions.set(key, session);
  return session;
}

/** Rows that Enter opens instead of playing. */
const OPENABLE_ROWS: ReadonlySet<DisplayRow['kind']> = new Set(['playlist', 'show', 'audiobook']);
/** Categories whose rows Enter opens. */
const OPENING_CATEGORIES: ReadonlySet<LibraryCategory> = new Set(['playlists', 'podcasts', 'audiobooks']);
/** Where Esc returns to from an opened row. */
const PARENT_CATEGORIES = {
  playlist: 'playlists',
  show: 'podcasts',
  audiobook: 'audiobooks',
} as const satisfies Record<Exclude<Location['kind'], 'category'>, LibraryCategory>;

function openedLocation(row: DisplayRow): Location | null {
  if (row.kind === 'playlist') return { kind: 'playlist', playlist: row.playlist };
  if (row.kind === 'show') return { kind: 'show', show: row.show };
  if (row.kind === 'audiobook') return { kind: 'audiobook', audiobook: row.audiobook };
  return null;
}

function getLocationTitle(location: Location): string {
  if (location.kind === 'playlist') return sanitizeOneLineText(location.playlist.name);
  if (location.kind === 'show') return sanitizeOneLineText(location.show.name);
  if (location.kind === 'audiobook') return sanitizeOneLineText(location.audiobook.name);
  return 'Library';
}

function getLocationKey(location: Location, topRange: TopItemsRange): string {
  if (location.kind === 'playlist') return `playlist:${location.playlist.id}`;
  if (location.kind === 'show') return `show:${location.show.id}`;
  if (location.kind === 'audiobook') return `audiobook:${location.audiobook.id}`;
  if (location.category === 'top-tracks' || location.category === 'top-artists') {
    return `${location.category}:${topRange}`;
  }
  return location.category;
}

function getLocationLabel(location: Location): string {
  if (location.kind === 'category') return LABELS[location.category];
  if (location.kind === 'show') return 'Podcast episodes';
  if (location.kind === 'audiobook') return 'Audiobook chapters';
  return 'Playlist tracks';
}

async function loadPage(
  location: Location,
  token: PageToken | undefined,
  playlists: TuiPlaylistLibrary,
  library: TuiLikedLibrary,
  recent: TuiRecentLibrary,
  catalog: TuiSpokenCatalog,
  topRange: TopItemsRange,
  signal: AbortSignal,
): Promise<CachedPage> {
  const episodeRows = (episodes: Episode[], withShow: boolean): DisplayRow[] =>
    episodes.map((episode) => ({ kind: 'episode', episode, withShow }));
  if (location.kind === 'show') {
    const loaded = await catalog.getShowEpisodesPage(
      location.show, token as OffsetToken | undefined, LIBRARY_PAGE_SIZE, signal,
    );
    return { rows: episodeRows(loaded.items, false), nextToken: loaded.nextToken };
  }
  if (location.kind === 'audiobook') {
    const loaded = await catalog.getAudiobookChaptersPage(
      location.audiobook, token as OffsetToken | undefined, LIBRARY_PAGE_SIZE, signal,
    );
    return { rows: episodeRows(loaded.items, false), nextToken: loaded.nextToken };
  }
  if (location.kind === 'playlist') {
    const loaded = await playlists.getPlaylistItemsPage(
      location.playlist.id,
      token as OffsetToken | undefined,
      PLAYLIST_TRACK_PAGE_SIZE,
      signal,
    );
    return { rows: loaded.items.map((track) => ({ kind: 'track', track })), nextToken: loaded.nextToken };
  }
  if (location.category === 'playlists') {
    const loaded = await playlists.listPlaylistsPage(
      token as OffsetToken | undefined,
      LIBRARY_PAGE_SIZE,
      signal,
    );
    return {
      rows: loaded.items.map((playlist) => ({ kind: 'playlist', playlist })),
      nextToken: loaded.nextToken,
    };
  }
  if (location.category === 'albums') {
    const loaded = await library.getSavedAlbumsPage(
      token as OffsetToken | undefined,
      LIBRARY_PAGE_SIZE,
      signal,
    );
    return {
      rows: loaded.items.map(({ addedAt, album }) => ({ kind: 'album', album, detail: `saved ${addedAt}` })),
      nextToken: loaded.nextToken,
    };
  }
  if (location.category === 'artists') {
    const loaded = await library.getFollowedArtistsPage(
      token as ArtistCursorToken | undefined,
      LIBRARY_PAGE_SIZE,
      signal,
    );
    return { rows: loaded.items.map((artist) => ({ kind: 'artist', artist })), nextToken: loaded.nextToken };
  }
  if (location.category === 'liked') {
    const loaded = await library.getLikedTracksPage(
      token as OffsetToken | undefined,
      LIBRARY_PAGE_SIZE,
      signal,
    );
    return {
      rows: loaded.items.map(({ addedAt, track }) => ({ kind: 'track', track, detail: `liked ${addedAt}` })),
      nextToken: loaded.nextToken,
    };
  }
  if (location.category === 'podcasts') {
    const loaded = await library.getSavedShowsPage(token as OffsetToken | undefined, LIBRARY_PAGE_SIZE, signal);
    return { rows: loaded.items.map((show) => ({ kind: 'show', show })), nextToken: loaded.nextToken };
  }
  if (location.category === 'episodes') {
    const loaded = await library.getSavedEpisodesPage(token as OffsetToken | undefined, LIBRARY_PAGE_SIZE, signal);
    return { rows: episodeRows(loaded.items, true), nextToken: loaded.nextToken };
  }
  if (location.category === 'audiobooks') {
    const loaded = await library.getSavedAudiobooksPage(
      token as OffsetToken | undefined, LIBRARY_PAGE_SIZE, signal,
    );
    return {
      rows: loaded.items.map((audiobook) => ({ kind: 'audiobook', audiobook })),
      nextToken: loaded.nextToken,
    };
  }
  if (location.category === 'top-tracks') {
    const loaded = await library.getTopTracksPage(
      token as OffsetToken | undefined,
      topRange,
      LIBRARY_PAGE_SIZE,
      signal,
    );
    return { rows: loaded.items.map((track) => ({ kind: 'track', track })), nextToken: loaded.nextToken };
  }
  if (location.category === 'top-artists') {
    const loaded = await library.getTopArtistsPage(
      token as OffsetToken | undefined,
      topRange,
      LIBRARY_PAGE_SIZE,
      signal,
    );
    return { rows: loaded.items.map((artist) => ({ kind: 'artist', artist })), nextToken: loaded.nextToken };
  }
  const loaded = await recent.getRecentlyPlayedPage(
    token as RecentCursorToken | undefined,
    LIBRARY_PAGE_SIZE,
    signal,
  );
  return {
    rows: loaded.items.map(({ playedAt, track }) => ({ kind: 'track', track, detail: `played ${playedAt}` })),
    nextToken: loaded.nextToken,
  };
}

function getToggleTarget(row: DisplayRow): LibraryToggleTarget | null {
  switch (row.kind) {
    case 'playlist': return playlistTarget(row.playlist);
    case 'album': return albumTarget(row.album);
    case 'artist': return artistTarget(row.artist);
    case 'track': return trackTarget(row.track);
    case 'show': return podcastTarget(row.show);
    case 'audiobook': return audiobookTarget(row.audiobook);
    case 'episode': return episodeTarget(row.episode);
  }
}

function getRowKey(row: DisplayRow): string {
  switch (row.kind) {
    case 'playlist': return `playlist:${row.playlist.id}`;
    case 'album': return `album:${row.album.id}`;
    case 'artist': return `artist:${row.artist.id}`;
    case 'track': return `track:${row.track.id}`;
    case 'show': return `show:${row.show.id}`;
    case 'audiobook': return `audiobook:${row.audiobook.id}`;
    case 'episode': return `episode:${row.episode.id}`;
  }
}

/** Plays a track, album, artist, or episode row. Rows that Enter opens play nothing. */
async function playRow(row: DisplayRow, player: LibraryPlayer, signal: AbortSignal): Promise<void> {
  switch (row.kind) {
    case 'artist': return player.playContext(row.artist.uri, signal);
    case 'album': return player.playContext(row.album.uri, signal);
    case 'episode': return player.playEpisode(row.episode, signal);
    case 'track':
      return row.track.albumUri
        ? player.playTrack(row.track.uri, signal, row.track.albumUri)
        : player.playTrack(row.track.uri, signal);
    default: return;
  }
}

/** The name a confirmation such as "Playing …" uses for a row. */
function formatRowName(row: DisplayRow): string {
  switch (row.kind) {
    case 'playlist': return sanitizeOneLineText(row.playlist.name);
    case 'album': return sanitizeOneLineText(row.album.name);
    case 'artist': return sanitizeOneLineText(row.artist.name);
    case 'track': return formatTrack(row.track);
    case 'show': return sanitizeOneLineText(row.show.name);
    case 'audiobook': return sanitizeOneLineText(row.audiobook.name);
    case 'episode': {
      const name = sanitizeOneLineText(row.episode.name);
      return row.episode.show ? `${name} — ${sanitizeOneLineText(row.episode.show)}` : name;
    }
  }
}

function formatRow(row: DisplayRow): string {
  if (row.kind === 'show') {
    const count = `${row.show.totalEpisodes} ${row.show.totalEpisodes === 1 ? 'episode' : 'episodes'}`;
    return `${sanitizeOneLineText(row.show.name)} · ${row.show.hasVideo ? 'video · ' : ''}${count}`;
  }
  if (row.kind === 'audiobook') {
    const authors = row.audiobook.authors.map(sanitizeOneLineText).join(', ');
    const count = `${row.audiobook.totalChapters} ${row.audiobook.totalChapters === 1 ? 'chapter' : 'chapters'}`;
    return `${sanitizeOneLineText(row.audiobook.name)}${authors ? ` — ${authors}` : ''} · ${count}`;
  }
  if (row.kind === 'episode') {
    return formatEpisode(row.episode, undefined, plainOutputStyles, { withShow: row.withShow });
  }
  if (row.kind === 'playlist') {
    const count = `${row.playlist.totalTracks} ${row.playlist.totalTracks === 1 ? 'track' : 'tracks'}`;
    return `${sanitizeOneLineText(row.playlist.name)} — ${sanitizeOneLineText(row.playlist.ownerName)} · ${count}`;
  }
  if (row.kind === 'artist') return sanitizeOneLineText(row.artist.name);
  if (row.kind === 'album') {
    const artists = row.album.artists.map(sanitizeOneLineText).join(', ');
    const detail = row.detail ? ` · ${sanitizeOneLineText(row.detail)}` : '';
    return `${sanitizeOneLineText(row.album.name)} — ${artists}${detail}`;
  }
  const detail = row.detail ? ` · ${sanitizeOneLineText(row.detail)}` : '';
  return `${formatTrack(row.track)}${detail}`;
}

function rangeLabel(range: TopItemsRange): string {
  if (range === 'short_term') return 'Last 4 weeks';
  if (range === 'long_term') return 'About 1 year';
  return 'About 6 months';
}

function formatTrack(track: Track): string {
  const artists = track.artists.map(sanitizeOneLineText).join(', ');
  return `${sanitizeOneLineText(track.name)} — ${artists}`;
}

function formatError(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error);
  return sanitizeOneLineText(message) || 'Spotify request failed. Try again.';
}
