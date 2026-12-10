export interface UserProfile {
  id: string;
  displayName: string;
  product?: string;
}

export interface Track {
  id: string;
  uri: string;
  name: string;
  artists: string[];
  album: string;
  albumUri?: string;
  imageUrl?: string;
  durationMs: number;
  externalUrl?: string;
}

/** A podcast episode or an audiobook chapter. Spotify reports both as episodes. */
export interface Episode {
  id: string;
  uri: string;
  name: string;
  /** The podcast or audiobook the episode belongs to. Empty when Spotify leaves it out, as search does. */
  show: string;
  showUri?: string;
  isAudiobookChapter: boolean;
  imageUrl?: string;
  durationMs: number;
  externalUrl?: string;
  releaseDate?: string;
  /** Where the listener stopped. Absent before the first listen. */
  resumePoint?: { positionMs: number; fullyPlayed: boolean };
  /** True for a video podcast's episode; absent when Spotify does not say, as in search results. */
  hasVideo?: boolean;
}

/** A podcast. */
export interface Show {
  id: string;
  uri: string;
  name: string;
  totalEpisodes: number;
  /** A video podcast. Spotify's desktop app will not start one for meteora until the listener has played one there. */
  hasVideo: boolean;
  imageUrl?: string;
  externalUrl?: string;
}

export interface Audiobook {
  id: string;
  /** A spotify:show: URI, like a podcast's. */
  uri: string;
  name: string;
  authors: string[];
  totalChapters: number;
  imageUrl?: string;
  externalUrl?: string;
}

/**
 * The zero-based index of the chapter to continue an audiobook from: the
 * furthest one started and not finished, when it comes after the last finished
 * chapter; else the one after the last finished chapter; else the first.
 */
export function chapterToResume(chapters: ReadonlyArray<Pick<Episode, 'resumePoint'>>): number {
  let lastFinished = -1;
  let lastStarted = -1;
  chapters.forEach(({ resumePoint }, index) => {
    if (resumePoint?.fullyPlayed) lastFinished = index;
    else if (resumePoint && resumePoint.positionMs > 0) lastStarted = index;
  });
  if (lastStarted > lastFinished) return lastStarted;
  return lastFinished + 1 < chapters.length ? lastFinished + 1 : 0;
}

/** Where playing an episode starts: its saved position, unless the listener finished it. */
export function resumePositionMs(episode: Pick<Episode, 'resumePoint'>): number {
  const point = episode.resumePoint;
  return point && !point.fullyPlayed ? point.positionMs : 0;
}

export type NowPlaying =
  | { kind: 'track'; track: Track }
  | { kind: 'episode'; episode: Episode };

export function nowPlayingItem(nowPlaying: NowPlaying): Track | Episode {
  return nowPlaying.kind === 'track' ? nowPlaying.track : nowPlaying.episode;
}

export type SavableKind = 'track' | 'episode' | 'audiobook';

/**
 * What liking or saving the current item changes in the library. Spotify cannot
 * save one audiobook chapter, so a chapter saves its audiobook.
 */
export function savableItem(nowPlaying: NowPlaying): { kind: SavableKind; uri: string } | null {
  if (nowPlaying.kind === 'track') return { kind: 'track', uri: nowPlaying.track.uri };
  const { episode } = nowPlaying;
  if (!episode.isAudiobookChapter) return { kind: 'episode', uri: episode.uri };
  return episode.showUri ? { kind: 'audiobook', uri: episode.showUri } : null;
}

export type CurrentPlayback = NowPlaying & {
  isPlaying: boolean;
  progressMs: number;
  deviceName?: string;
  volumePercent?: number;
  shuffleState?: boolean;
  repeatMode?: RepeatMode;
};

export interface Album {
  id: string;
  uri: string;
  name: string;
  artists: string[];
  releaseDate?: string;
  totalTracks: number;
  imageUrl?: string;
  externalUrl?: string;
}

export interface AlbumDetail extends Album {
  tracks: Track[];
}

export interface Artist {
  id: string;
  uri: string;
  name: string;
  imageUrl?: string;
  externalUrl?: string;
}

export interface Playlist {
  id: string;
  uri: string;
  name: string;
  description: string;
  ownerId: string;
  ownerName: string;
  isPublic: boolean | null;
  totalTracks: number;
  imageUrl?: string;
  externalUrl?: string;
}

export interface PlaylistDetail extends Playlist {
  tracks: Track[];
}

export interface PlaylistDetailsChanges {
  name?: string;
  description?: string;
  isPublic?: boolean;
}

export interface PlaylistItemTarget {
  playlistId: string;
  /** One-based position in the playlist. */
  position: number;
  track: Track;
}

export interface SavedTrack {
  addedAt: string;
  track: Track;
}

export interface SavedAlbum {
  addedAt: string;
  album: Album;
}

export interface RecentlyPlayedTrack {
  playedAt: string;
  track: Track;
  contextUri?: string;
}

export type TopItemsRange = 'short_term' | 'medium_term' | 'long_term';

export type RepeatMode = 'off' | 'track' | 'context';
export type SpotifyContextType = 'album' | 'artist' | 'playlist';
