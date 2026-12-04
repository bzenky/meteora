import { Box, Text, useInput } from 'ink';
import { useCallback, useEffect, useRef, useState } from 'react';

import type { Album, Artist, Audiobook, Episode, Playlist, Show, Track } from '../services/models.js';
import type { PlayerService } from '../services/player.service.js';
import type { SearchService } from '../services/search.service.js';
import type { LibraryItemKind } from '../services/library.service.js';
import { needsActiveDevice } from '../utils/errors.js';
import { blankControlCharacters, sanitizeOneLineText } from '../utils/text.js';
import type { DeviceRequest } from './device-request.js';
import { isUnmodifiedKey, removeLastGrapheme } from './input.js';
import {
  albumTarget,
  artistTarget,
  audiobookTarget,
  episodeTarget,
  playlistTarget,
  podcastTarget,
  toggleLibraryItem,
  trackTarget,
  type LibraryToggleTarget,
  type TuiSavedToggle,
  type TuiToggleAuth,
} from './library-toggle.js';
import { createListWindow } from './viewport.js';
import { ACCENT } from './theme.js';

export type SearchCategory = 'track' | 'album' | 'artist' | 'playlist' | 'show' | 'episode' | 'audiobook';

export type TuiSearch = Pick<
  SearchService,
  | 'searchAlbums'
  | 'searchArtists'
  | 'searchPlaylists'
  | 'searchTracks'
  | 'searchShows'
  | 'searchEpisodes'
  | 'searchAudiobooks'
>;

export type SearchPlayer = Pick<PlayerService, 'playContext' | 'playTrack' | 'playEpisode' | 'confirmEpisodeStarted'>;

/** A searched podcast or audiobook that Enter opens to list its episodes or chapters. */
export type OpenedSearchItem =
  | { kind: 'show'; show: Show }
  | { kind: 'audiobook'; audiobook: Audiobook };

/** What Search keeps while a podcast or audiobook it opened is on screen, so Esc returns to the same results. */
export interface SearchSessionState {
  query: string;
  category: SearchCategory;
  selectedIndex: number;
}

export interface SearchScreenProps {
  search: TuiSearch;
  player: SearchPlayer;
  library: TuiSavedToggle;
  auth: TuiToggleAuth;
  sessionCache?: SearchSessionCache;
  sessionState?: SearchSessionState;
  availableRows?: number;
  onOpen(item: OpenedSearchItem): void;
  onAddToPlaylist?(track: Track): void;
  onLibraryChange?(kind: LibraryItemKind): void;
  /** Called instead of showing an error when no device is active, with a way to repeat the playback. */
  onDeviceNeeded?(request: DeviceRequest): void;
  onBack(): void;
  onExit(): void;
}

type SearchResult =
  | { category: 'track'; item: Track }
  | { category: 'album'; item: Album }
  | { category: 'artist'; item: Artist }
  | { category: 'playlist'; item: Playlist }
  | { category: 'show'; item: Show }
  | { category: 'episode'; item: Episode }
  | { category: 'audiobook'; item: Audiobook };

export type SearchSessionCache = Map<string, SearchResult[]>;

const CATEGORIES: readonly SearchCategory[] = ['track', 'album', 'artist', 'playlist', 'show', 'episode', 'audiobook'];
const CATEGORY_LABELS: Record<SearchCategory, string> = {
  track: 'Tracks',
  album: 'Albums',
  artist: 'Artists',
  playlist: 'Playlists',
  show: 'Podcasts',
  episode: 'Episodes',
  audiobook: 'Audiobooks',
};
const SEARCH_CHROME_ROWS = 7;

export function SearchScreen({
  search,
  player,
  library,
  auth,
  sessionCache,
  sessionState,
  availableRows = 10,
  onOpen,
  onAddToPlaylist,
  onLibraryChange,
  onDeviceNeeded,
  onBack,
  onExit,
}: SearchScreenProps) {
  const localCache = useRef<SearchSessionCache>(new Map());
  const cache = sessionCache ?? localCache.current;
  const initialQuery = sessionState?.query ?? '';
  const initialCategory = sessionState?.category ?? 'track';
  const [query, setQuery] = useState(initialQuery);
  // Keys can arrive before React re-renders, so input handlers read and extend this, not `query`.
  const queryRef = useRef(initialQuery);
  const [category, setCategory] = useState<SearchCategory>(initialCategory);
  // Keys can arrive before React re-renders, so category switches read and move this, not `category`.
  const categoryRef = useRef<SearchCategory>(initialCategory);
  // Coming back from an opened podcast or audiobook shows the same results, from the cache.
  const [results, setResults] = useState<SearchResult[] | null>(
    () => (initialQuery.trim() ? cache.get(searchCacheKey(initialCategory, initialQuery)) ?? null : null),
  );
  const [selectedIndex, setSelectedIndex] = useState(sessionState?.selectedIndex ?? 0);
  const [loading, setLoading] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [togglingSaved, setTogglingSaved] = useState(false);
  const [warning, setWarning] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [confirmation, setConfirmation] = useState<string | null>(null);
  const request = useRef<AbortController | null>(null);

  useEffect(() => {
    if (!sessionState) return;
    sessionState.query = query;
    sessionState.category = category;
    sessionState.selectedIndex = selectedIndex;
  }, [category, query, selectedIndex, sessionState]);
  const requestVersion = useRef(0);

  // Clears every flag of the cancelled request, whose finally block no longer does once the version moves on.
  const cancelRequest = useCallback(() => {
    requestVersion.current += 1;
    request.current?.abort();
    request.current = null;
    setLoading(false);
    setPlaying(false);
    setTogglingSaved(false);
  }, []);

  useEffect(
    () => () => {
      requestVersion.current += 1;
      request.current?.abort();
      request.current = null;
    },
    [],
  );

  const editQuery = useCallback(
    (nextQuery: string) => {
      cancelRequest();
      queryRef.current = nextQuery;
      setQuery(nextQuery);
      setResults(null);
      setSelectedIndex(0);
      setError(null);
      setConfirmation(null);
    },
    [cancelRequest],
  );

  const runSearch = useCallback(
    async (targetCategory = category, targetQuery = queryRef.current) => {
      const normalizedQuery = targetQuery.trim();
      if (!normalizedQuery) return;

      cancelRequest();
      const cacheKey = searchCacheKey(targetCategory, normalizedQuery);
      const cached = cache.get(cacheKey);
      if (cached) {
        setResults(cached);
        setSelectedIndex(0);
        return;
      }

      const controller = new AbortController();
      const version = requestVersion.current;
      request.current = controller;
      setLoading(true);
      setResults(null);
      setSelectedIndex(0);
      setError(null);
      setConfirmation(null);
      try {
        const loaded = await loadResults(search, targetCategory, normalizedQuery, controller.signal);
        if (controller.signal.aborted || version !== requestVersion.current) return;
        if (!cache.has(cacheKey) && cache.size >= 50) {
          const oldestKey = cache.keys().next().value;
          if (oldestKey !== undefined) cache.delete(oldestKey);
        }
        cache.set(cacheKey, loaded);
        setResults(loaded);
      } catch (caught) {
        if (controller.signal.aborted || version !== requestVersion.current) return;
        setError(formatSearchError(caught));
      } finally {
        if (version === requestVersion.current) {
          request.current = null;
          setLoading(false);
        }
      }
    },
    [cache, cancelRequest, category, search],
  );

  const changeCategory = useCallback(
    (direction: -1 | 1) => {
      const currentIndex = CATEGORIES.indexOf(categoryRef.current);
      const nextCategory = CATEGORIES[(currentIndex + direction + CATEGORIES.length) % CATEGORIES.length];
      if (!nextCategory) return;
      categoryRef.current = nextCategory;
      setCategory(nextCategory);
      setResults(null);
      setSelectedIndex(0);
      setError(null);
      setConfirmation(null);
      if (queryRef.current.trim()) void runSearch(nextCategory, queryRef.current);
    },
    [runSearch],
  );

  const playSelected = useCallback(async () => {
    const selected = results?.[selectedIndex];
    if (!selected || playing) return;
    if (selected.category === 'show') {
      onOpen({ kind: 'show', show: selected.item });
      return;
    }
    if (selected.category === 'audiobook') {
      onOpen({ kind: 'audiobook', audiobook: selected.item });
      return;
    }

    cancelRequest();
    const controller = new AbortController();
    const version = requestVersion.current;
    request.current = controller;
    setPlaying(true);
    setError(null);
    setConfirmation(null);
    try {
      await playResult(selected, player, controller.signal);
      if (controller.signal.aborted || version !== requestVersion.current) return;
      setConfirmation(`▶ Playing ${formatResult(selected)}`);
      if (selected.category === 'episode') {
        // A video podcast may be accepted but never start; say so instead of leaving "Playing" up.
        void player.confirmEpisodeStarted(selected.item, controller.signal).catch((caught: unknown) => {
          if (controller.signal.aborted || version !== requestVersion.current) return;
          setConfirmation(null);
          setError(formatSearchError(caught));
        });
      }
    } catch (caught) {
      if (controller.signal.aborted || version !== requestVersion.current) return;
      if (needsActiveDevice(caught) && onDeviceNeeded) {
        onDeviceNeeded({
          purpose: `play ${formatResult(selected)}`,
          retry: async () => {
            await playResult(selected, player, new AbortController().signal);
            if (selected.category === 'episode') await player.confirmEpisodeStarted(selected.item);
            return `▶ Playing ${formatResult(selected)}`;
          },
        });
        return;
      }
      setError(formatSearchError(caught));
    } finally {
      if (version === requestVersion.current) {
        request.current = null;
        setPlaying(false);
      }
    }
  }, [cancelRequest, onDeviceNeeded, onOpen, player, playing, results, selectedIndex]);

  const toggleSelectedSaved = useCallback(async () => {
    const selected = results?.[selectedIndex];
    if (!selected || togglingSaved) return;
    const target = getToggleTarget(selected);
    if (!target) return;

    cancelRequest();
    const controller = new AbortController();
    const version = requestVersion.current;
    request.current = controller;
    setTogglingSaved(true);
    setError(null);
    setWarning(null);
    setConfirmation(null);
    try {
      const outcome = await toggleLibraryItem({ library, auth }, target, controller.signal, (kind) => {
        onLibraryChange?.(kind);
      });
      if (controller.signal.aborted || version !== requestVersion.current) return;
      if (outcome.changed) setConfirmation(outcome.message);
      else setWarning(outcome.message);
    } catch (caught) {
      if (controller.signal.aborted || version !== requestVersion.current) return;
      setError(formatSearchError(caught));
    } finally {
      if (version === requestVersion.current) {
        request.current = null;
        setTogglingSaved(false);
      }
    }
  }, [auth, cancelRequest, library, onLibraryChange, results, selectedIndex, togglingSaved]);

  useInput((input, key) => {
    if (key.ctrl && input === 'x') {
      cancelRequest();
      onExit();
      return;
    }
    if (key.escape) {
      cancelRequest();
      onBack();
      return;
    }
    if (key.ctrl || key.meta) return;
    if (key.tab || key.rightArrow) {
      changeCategory(1);
      return;
    }
    if (key.leftArrow) {
      changeCategory(-1);
      return;
    }
    if (key.upArrow && results?.length) {
      setSelectedIndex((current) => (current - 1 + results.length) % results.length);
      return;
    }
    if (key.downArrow && results?.length) {
      setSelectedIndex((current) => (current + 1) % results.length);
      return;
    }
    if (input === 'a') {
      const selected = results?.[selectedIndex];
      if (selected?.category === 'track' && !loading && !playing) {
        onAddToPlaylist?.(selected.item);
        return;
      }
    }
    if (input === 'h' && results?.length && !loading && !playing && !togglingSaved) {
      void toggleSelectedSaved();
      return;
    }
    if (key.return) {
      if (results?.length) void playSelected();
      else void runSearch();
      return;
    }
    if (key.backspace || key.delete) {
      editQuery(removeLastGrapheme(queryRef.current));
      return;
    }
    if (isUnmodifiedKey(input, key)) editQuery(`${queryRef.current}${input}`);
  });

  const resultRows = Math.max(1, availableRows - SEARCH_CHROME_ROWS);
  const visibleResults = createListWindow(results ?? [], selectedIndex, resultRows);

  return (
    <Box flexDirection="column" height="100%" overflow="hidden">
      <Text bold>Spotify search</Text>
      <Box marginTop={1} flexWrap="wrap" columnGap={2}>
        {CATEGORIES.map((entry) => (
          <Text
            key={entry}
            {...(entry === category ? { bold: true, color: ACCENT } : { dimColor: true })}
          >
            {CATEGORY_LABELS[entry]}
          </Text>
        ))}
      </Box>
      <Box marginTop={1} overflow="hidden">
        <Text wrap="truncate-start">Search: {blankControlCharacters(query)}▌</Text>
      </Box>
      <Box marginTop={1} flexDirection="column" flexGrow={1} minHeight={0} overflow="hidden">
        {loading ? <Text color="yellow">Searching {CATEGORY_LABELS[category].toLowerCase()}…</Text> : null}
        {!loading && results?.length === 0 ? (
          <Text dimColor>No {CATEGORY_LABELS[category].toLowerCase()} found.</Text>
        ) : null}
        {!loading && visibleResults.hiddenAbove > 0 ? (
          <Text dimColor>↑ {visibleResults.hiddenAbove} more</Text>
        ) : null}
        {!loading
          ? visibleResults.items.map((result, visibleIndex) => {
              const index = visibleResults.startIndex + visibleIndex;
              return (
                <Text
                  key={`${result.category}:${result.item.id}`}
                  wrap="truncate-end"
                  {...(index === selectedIndex ? { color: ACCENT } : {})}
                >
                  {index === selectedIndex ? '›' : ' '} {formatResult(result)}
                </Text>
              );
            })
          : null}
        {!loading && visibleResults.hiddenBelow > 0 ? (
          <Text dimColor>↓ {visibleResults.hiddenBelow} more</Text>
        ) : null}
      </Box>
      {playing ? <Text color="yellow">Starting playback…</Text> : null}
      {togglingSaved ? <Text color="yellow">Updating your library…</Text> : null}
      {warning ? <Text color="yellow">{warning}</Text> : null}
      {confirmation ? <Text color="green">{confirmation}</Text> : null}
      {error ? <Text color="red">{error}</Text> : null}
      <Box marginTop={1}>
        <Text dimColor>
          Type a query · Enter search/play, or open a podcast or audiobook · [a] add selected track · [h] like/save/follow · ↑/↓ select · Tab/←/→ category · Esc back
        </Text>
      </Box>
    </Box>
  );
}

async function loadResults(
  search: TuiSearch,
  category: SearchCategory,
  query: string,
  signal: AbortSignal,
): Promise<SearchResult[]> {
  switch (category) {
    case 'track':
      return (await search.searchTracks(query, 10, signal)).map((item) => ({ category, item }));
    case 'album':
      return (await search.searchAlbums(query, 10, signal)).map((item) => ({ category, item }));
    case 'artist':
      return (await search.searchArtists(query, 10, signal)).map((item) => ({ category, item }));
    case 'playlist':
      return (await search.searchPlaylists(query, 10, signal)).map((item) => ({ category, item }));
    case 'show':
      return (await search.searchShows(query, 10, signal)).map((item) => ({ category, item }));
    case 'episode':
      return (await search.searchEpisodes(query, 10, signal)).map((item) => ({ category, item }));
    case 'audiobook':
      return (await search.searchAudiobooks(query, 10, signal)).map((item) => ({ category, item }));
  }
}

/** Starts a track, an episode, or an album, artist, or playlist. Podcasts and audiobooks open instead. */
async function playResult(
  result: Exclude<SearchResult, { category: 'show' | 'audiobook' }>,
  player: SearchPlayer,
  signal: AbortSignal,
): Promise<void> {
  switch (result.category) {
    case 'track':
      return result.item.albumUri
        ? player.playTrack(result.item.uri, signal, result.item.albumUri)
        : player.playTrack(result.item.uri, signal);
    case 'episode':
      return player.playEpisode(result.item, signal);
    default:
      return player.playContext(result.item.uri, signal);
  }
}

function searchCacheKey(category: SearchCategory, query: string): string {
  return `${category}:${query.trim().toLocaleLowerCase()}`;
}

function getToggleTarget(result: SearchResult): LibraryToggleTarget | null {
  switch (result.category) {
    case 'track': return trackTarget(result.item);
    case 'album': return albumTarget(result.item);
    case 'artist': return artistTarget(result.item);
    case 'playlist': return playlistTarget(result.item);
    case 'show': return podcastTarget(result.item);
    case 'episode': return episodeTarget(result.item);
    case 'audiobook': return audiobookTarget(result.item);
  }
}

function formatResult(result: SearchResult): string {
  const name = sanitizeOneLineText(result.item.name);
  switch (result.category) {
    case 'artist':
      return name;
    case 'playlist':
      return `${name} — ${sanitizeOneLineText(result.item.ownerName)}`;
    case 'show':
      return `${name} · ${result.item.hasVideo ? 'video · ' : ''}${result.item.totalEpisodes} episodes`;
    case 'episode':
      return result.item.releaseDate ? `${name} · ${sanitizeOneLineText(result.item.releaseDate)}` : name;
    case 'audiobook':
      return result.item.authors.length > 0
        ? `${name} — ${result.item.authors.map(sanitizeOneLineText).join(', ')}`
        : name;
    default:
      return `${name} — ${result.item.artists.map(sanitizeOneLineText).join(', ')}`;
  }
}

function formatSearchError(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error);
  return sanitizeOneLineText(message) || 'Spotify search failed. Try again.';
}
