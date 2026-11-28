import { Box, Text, useInput } from 'ink';
import { useCallback, useEffect, useRef, useState } from 'react';

import type { AuthService } from '../services/auth.service.js';
import type { LibraryService } from '../services/library.service.js';
import type { Album, Artist, Playlist, PlaylistDetailsChanges, TopItemsRange, Track } from '../services/models.js';
import type { ArtistCursorToken, OffsetToken, RecentCursorToken } from '../services/pagination.js';
import type { PlayerService } from '../services/player.service.js';
import type { PlaylistService } from '../services/playlist.service.js';
import type { RecentService } from '../services/recent.service.js';
import { sanitizeOneLineText } from '../utils/text.js';
import { createListWindow } from './viewport.js';
import { removeLastGrapheme } from './input.js';
import {
  LIBRARY_CACHE_KEYS,
  albumTarget,
  artistTarget,
  playlistTarget,
  toggleLibraryItem,
  trackTarget,
  type LibraryToggleTarget,
} from './library-toggle.js';
import { matchesPlaylistTrack } from './playlist-filter.js';

export type LibraryCategory =
  | 'playlists'
  | 'albums'
  | 'artists'
  | 'liked'
  | 'recent'
  | 'top-tracks'
  | 'top-artists';

export type TuiPlaylistLibrary = Pick<
  PlaylistService,
  'getPlaylistItemsPage' | 'listPlaylistsPage' | 'updatePlaylistDetails' | 'moveItem' | 'getItemAt' | 'removeItem'
>;
export type TuiLibraryAuth = Pick<AuthService, 'getCurrentUser'>;
export type TuiLikedLibrary = Pick<
  LibraryService,
  | 'getLikedTracksPage'
  | 'getTopTracksPage'
  | 'getTopArtistsPage'
  | 'getSavedAlbumsPage'
  | 'getFollowedArtistsPage'
  | 'toggleSaved'
>;
export type TuiRecentLibrary = Pick<RecentService, 'getRecentlyPlayedPage'>;
export type LibraryPlayer = Pick<PlayerService, 'playContext' | 'playTrack'>;

export interface LibraryScreenProps {
  playlists: TuiPlaylistLibrary;
  auth: TuiLibraryAuth;
  library: TuiLikedLibrary;
  recent: TuiRecentLibrary;
  player: LibraryPlayer;
  sessionCache?: LibrarySessionCache;
  availableRows?: number;
  onBack(): void;
  onExit?(): void;
}

type Location =
  | { kind: 'category'; category: LibraryCategory }
  | { kind: 'playlist'; playlist: Playlist };

type PageToken = OffsetToken | RecentCursorToken | ArtistCursorToken;
type DisplayRow =
  | { kind: 'playlist'; playlist: Playlist }
  | { kind: 'album'; album: Album; detail?: string }
  | { kind: 'artist'; artist: Artist }
  | { kind: 'track'; track: Track; detail?: string };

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
];
const LABELS: Record<LibraryCategory, string> = {
  playlists: 'Playlists',
  albums: 'Albums',
  artists: 'Artists',
  liked: 'Liked',
  recent: 'Recent',
  'top-tracks': 'Top tracks',
  'top-artists': 'Top artists',
};
const TOP_RANGES: readonly TopItemsRange[] = ['short_term', 'medium_term', 'long_term'];
const LIBRARY_PAGE_SIZE = 20;
const PLAYLIST_TRACK_PAGE_SIZE = 50;

export function LibraryScreen({
  playlists,
  auth,
  library,
  recent,
  player,
  sessionCache,
  availableRows = 10,
  onBack,
  onExit,
}: LibraryScreenProps) {
  const [location, setLocation] = useState<Location>({ kind: 'category', category: 'playlists' });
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

  const locationKey = getLocationKey(location, topRange);

  const cancelRequest = useCallback(() => {
    requestVersion.current += 1;
    request.current?.abort();
    request.current = null;
  }, []);

  useEffect(() => cancelRequest, [cancelRequest]);

  useEffect(() => {
    const version = ++requestVersion.current;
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

    void load();
    return () => {
      active = false;
      requestVersion.current += 1;
      request.current?.abort();
      request.current = null;
    };
  }, [library, location, locationKey, pageIndex, playlists, recent, retryVersion, sessions, topRange]);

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
      if (location.kind !== 'category' || loading || playing) return;
      const current = CATEGORIES.indexOf(location.category);
      const category = CATEGORIES[(current + direction + CATEGORIES.length) % CATEGORIES.length];
      if (!category) return;
      const nextLocation: Location = { kind: 'category', category };
      setWarning(null);
      setLocation(nextLocation);
      setPageIndex(getSession(sessions, getLocationKey(nextLocation, topRange)).index);
    },
    [loading, location, playing, sessions, topRange],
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
    if (location.kind === 'playlist') {
      const nextLocation: Location = { kind: 'category', category: 'playlists' };
      setLocation(nextLocation);
      setPageIndex(getSession(sessions, getLocationKey(nextLocation, topRange)).index);
      return;
    }
    onBack();
  }, [cancelRequest, location.kind, onBack, sessions, topRange]);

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
      if (controller.signal.aborted) return;
      const lastOnPage = page.rows.length === 1 && pageIndex > 0;
      restoreSelection.current = lastOnPage ? Number.MAX_SAFE_INTEGER : selectedIndex;
      sessions.delete(locationKey);
      setPage(null);
      if (lastOnPage) setPageIndex(pageIndex - 1);
      setEditMode(null);
      setRetryVersion((current) => current + 1);
      setConfirmation(`✓ Removed ${formatTrack(row.track)}.`);
    } catch (caught) {
      if (controller.signal.aborted) return;
      setError(`Unable to remove playlist item: ${formatError(caught)}`);
    } finally {
      if (request.current === controller) {
        request.current = null;
        setSaving(false);
      }
    }
  }, [auth, location, locationKey, page, pageIndex, playlists, saving, selectedIndex, sessions]);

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
      const outcome = await toggleLibraryItem({ library, auth }, target, controller.signal);
      if (outcome.changed) {
        // The write is done, so the cached pages for this kind are stale even if the user navigated away.
        const cacheKey = LIBRARY_CACHE_KEYS[target.kind];
        sessions.delete(cacheKey);
        if (controller.signal.aborted) return;
        setConfirmation(outcome.message);
        if (cacheKey === locationKey) {
          restoreSelection.current = selectedIndex;
          setPage(null);
          setPageIndex(0);
          setRetryVersion((current) => current + 1);
        }
      } else {
        if (controller.signal.aborted) return;
        setWarning(outcome.message);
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
    if (!selected || selected.kind === 'playlist' || playing) return;

    cancelRequest();
    const controller = new AbortController();
    const version = requestVersion.current;
    request.current = controller;
    setPlaying(true);
    setError(null);
    setConfirmation(null);
    setWarning(null);
    try {
      if (selected.kind === 'artist') {
        await player.playContext(selected.artist.uri, controller.signal);
      } else if (selected.kind === 'album') {
        await player.playContext(selected.album.uri, controller.signal);
      } else if (selected.track.albumUri) {
        await player.playTrack(selected.track.uri, controller.signal, selected.track.albumUri);
      } else {
        await player.playTrack(selected.track.uri, controller.signal);
      }
      if (controller.signal.aborted || version !== requestVersion.current) return;
      setConfirmation(
        selected.kind === 'artist'
          ? `▶ Playing ${sanitizeOneLineText(selected.artist.name)}`
          : selected.kind === 'album'
            ? `▶ Playing ${sanitizeOneLineText(selected.album.name)}`
            : `▶ Playing ${formatTrack(selected.track)}`,
      );
    } catch (caught) {
      if (controller.signal.aborted || version !== requestVersion.current) return;
      setError(`Unable to start playback: ${formatError(caught)}`);
    } finally {
      if (version === requestVersion.current) {
        request.current = null;
        setPlaying(false);
      }
    }
  }, [cancelRequest, displayRows, player, playing, selectedIndex]);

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
    if (error && (input === 'r' || key.return)) {
      setRetryVersion((current) => current + 1);
      return;
    }
    if (location.kind === 'category' && (key.tab || key.rightArrow)) {
      changeCategory(1);
      return;
    }
    if (location.kind === 'category' && key.leftArrow) {
      changeCategory(-1);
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
      if (selected?.kind === 'playlist') {
        const nextLocation: Location = { kind: 'playlist', playlist: selected.playlist };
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
  const filterListRows = Math.max(1, availableRows - 8
    - (filterError ? 2 : 0) - (error ? 2 : 0) - Number(playing) - Number(Boolean(confirmation)));
  const visibleRows = createListWindow(displayRows, selectedIndex, filterActive ? filterListRows : availableRows);

  return (
    <Box flexDirection="column" height="100%" overflow="hidden">
      <Text bold wrap={filterActive ? 'truncate-end' : 'wrap'}>{location.kind === 'playlist' ? sanitizeOneLineText(location.playlist.name) : 'Library'}</Text>
      {location.kind === 'category' ? (
        <Box marginTop={1} flexWrap="wrap" columnGap={2}>
          {CATEGORIES.map((category) => (
            <Text
              key={category}
              {...(category === location.category
                ? { bold: true, color: 'green' as const }
                : { dimColor: true })}
            >
              {LABELS[category]}
            </Text>
          ))}
        </Box>
      ) : (
        <Text dimColor>Playlist tracks</Text>
      )}
      {filterActive ? (
        <>
          <Text wrap="truncate-end">Filter: {sanitizeOneLineText(filterQuery)}</Text>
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

      <Box marginTop={1} flexDirection="column">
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
                  {...(index === selectedIndex ? { color: 'green' as const } : {})}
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
          <Text>New playlist name: {draft}</Text>
          <Text dimColor>Enter save · Esc cancel</Text>
        </Box>
      ) : null}
      {editMode === 'description' ? (
        <Box flexDirection="column">
          <Text>New playlist description: {draft}</Text>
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
          <Text>Move selected track to position: {draft}</Text>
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
          : <>Enter {location.kind === 'playlist' ? 'play' : location.category === 'playlists' ? 'open/play' : 'play'} · ↑/↓ select · n/p page · h like/save/follow{location.kind === 'category' ? ` · Tab/←/→ category${location.category.startsWith('top-') ? ' · t time range' : ''}` : ' · / filter · e edit, then m move or r remove track'} · Esc back</>}
        </Text>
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

function getLocationKey(location: Location, topRange: TopItemsRange): string {
  if (location.kind === 'playlist') return `playlist:${location.playlist.id}`;
  if (location.category === 'top-tracks' || location.category === 'top-artists') {
    return `${location.category}:${topRange}`;
  }
  return location.category;
}

function getLocationLabel(location: Location): string {
  return location.kind === 'category' ? LABELS[location.category] : 'playlist tracks';
}

async function loadPage(
  location: Location,
  token: PageToken | undefined,
  playlists: TuiPlaylistLibrary,
  library: TuiLikedLibrary,
  recent: TuiRecentLibrary,
  topRange: TopItemsRange,
  signal: AbortSignal,
): Promise<CachedPage> {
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

function getToggleTarget(row: DisplayRow): LibraryToggleTarget {
  if (row.kind === 'playlist') return playlistTarget(row.playlist);
  if (row.kind === 'album') return albumTarget(row.album);
  if (row.kind === 'artist') return artistTarget(row.artist);
  return trackTarget(row.track);
}

function getRowKey(row: DisplayRow): string {
  if (row.kind === 'playlist') return `playlist:${row.playlist.id}`;
  if (row.kind === 'album') return `album:${row.album.id}`;
  if (row.kind === 'artist') return `artist:${row.artist.id}`;
  return `track:${row.track.id}`;
}

function formatRow(row: DisplayRow): string {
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
