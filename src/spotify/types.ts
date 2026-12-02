export interface SpotifyImage {
  url: string;
  height: number | null;
  width: number | null;
}

export interface SpotifyExternalUrls {
  spotify?: string;
}

export interface SpotifyUserProfile {
  id: string;
  display_name: string | null;
  product?: string;
}

export interface SpotifyArtist {
  id: string;
  uri?: string;
  name: string;
  external_urls?: SpotifyExternalUrls;
}

export interface SpotifyFullArtist extends SpotifyArtist {
  uri: string;
  images: SpotifyImage[];
}

export interface SpotifySimplifiedAlbum {
  id?: string;
  uri?: string;
  name: string;
  album_type?: string;
  artists?: SpotifyArtist[];
  images: SpotifyImage[];
  release_date?: string;
  total_tracks?: number;
  external_urls?: SpotifyExternalUrls;
}

export interface SpotifyTrack {
  type?: 'track';
  id: string | null;
  uri: string;
  name: string;
  duration_ms: number;
  artists: SpotifyArtist[];
  album: SpotifySimplifiedAlbum;
  is_local?: boolean;
  is_playable?: boolean;
  external_urls?: SpotifyExternalUrls;
}

export interface SpotifySimplifiedTrack {
  type?: 'track';
  id: string | null;
  uri: string;
  name: string;
  duration_ms: number;
  artists: SpotifyArtist[];
  is_local?: boolean;
  is_playable?: boolean;
  external_urls?: SpotifyExternalUrls;
}

export interface SpotifyAlbum extends SpotifySimplifiedAlbum {
  id: string;
  uri: string;
  artists: SpotifyArtist[];
  tracks: SpotifyPaging<SpotifySimplifiedTrack>;
}

export interface SpotifyPlaylistOwner {
  id: string;
  display_name: string | null;
}

export interface SpotifySimplifiedPlaylist {
  id: string;
  uri: string;
  name: string;
  description: string | null;
  public: boolean | null;
  collaborative: boolean;
  owner: SpotifyPlaylistOwner;
  images: SpotifyImage[] | null;
  external_urls?: SpotifyExternalUrls;
  items: { total: number };
}

export interface SpotifyPlaylist extends SpotifySimplifiedPlaylist {
  followers?: { total: number };
  snapshot_id: string;
}

export interface SpotifyPlaylistDetailsUpdate {
  name?: string;
  description?: string;
  public?: boolean;
}

export interface SpotifyRemovePlaylistItemsRequest {
  items: Array<{ uri: string }>;
}

export interface SpotifyUpdatePlaylistItemsRequest {
  range_start: number;
  insert_before: number;
  range_length: 1;
  snapshot_id: string;
}

export interface SpotifyResumePoint {
  fully_played: boolean;
  resume_position_ms: number;
}

/** A simplified show, as listed by search and /me/shows. */
export interface SpotifyShow {
  id?: string | null;
  uri?: string;
  name?: string;
  images?: SpotifyImage[];
  external_urls?: SpotifyExternalUrls;
  /** null when the show is an audiobook and the item one of its chapters. */
  total_episodes?: number | null;
  /** "audio" for audio-only podcasts; "mixed" (or "video") when episodes can be video. */
  media_type?: string;
}

/** A simplified audiobook, as listed by search and /me/audiobooks. Its URI is a spotify:show: URI. */
export interface SpotifyAudiobook {
  id?: string | null;
  uri?: string;
  name?: string;
  authors?: Array<{ name?: string }>;
  total_chapters?: number;
  images?: SpotifyImage[];
  external_urls?: SpotifyExternalUrls;
}

/** An audiobook chapter as /audiobooks/{id}/chapters lists it. Its URI is a spotify:episode: URI. */
export type SpotifyChapter = Omit<SpotifyEpisode, 'type'> & { type: 'chapter'; chapter_number?: number };

export interface SpotifyEpisode {
  type: 'episode';
  id?: string | null;
  uri?: string;
  name?: string;
  duration_ms?: number;
  release_date?: string;
  is_playable?: boolean;
  resume_point?: SpotifyResumePoint;
  images?: SpotifyImage[];
  external_urls?: SpotifyExternalUrls;
  /** Absent from search results and show episode lists. Audiobook chapters arrive with their audiobook here. */
  show?: SpotifyShow | null;
}

export type SpotifyPlaybackItem = SpotifyTrack | SpotifyEpisode | Record<string, unknown>;

export interface SpotifyPlaylistItem {
  added_at: string | null;
  is_local: boolean;
  item: SpotifyPlaybackItem | null;
}

export interface SpotifyRecentlyPlayedItem {
  track: SpotifyPlaybackItem | null;
  played_at: string;
  context: { uri: string } | null;
}

export interface SpotifyPaging<T> {
  items: T[];
  limit: number;
  offset: number;
  total: number;
  next: string | null;
  previous: string | null;
}

export interface SpotifyCursorPaging<T> {
  items: T[];
  limit: number;
  next: string | null;
  cursors?: { after?: string; before?: string };
}

export interface SpotifyPlaybackState {
  is_playing: boolean;
  repeat_state: string;
  shuffle_state: boolean;
  progress_ms: number | null;
  item: SpotifyPlaybackItem | null;
  device: {
    id: string | null;
    name: string;
    is_active: boolean;
    volume_percent: number | null;
    supports_volume: boolean;
  };
}

export interface SpotifySearchResponse {
  tracks?: SpotifyPaging<SpotifyTrack> | { items: SpotifyTrack[] };
  albums?: SpotifyPaging<SpotifySimplifiedAlbum>;
  artists?: SpotifyPaging<SpotifyFullArtist>;
  playlists?: SpotifyPaging<SpotifySimplifiedPlaylist | null>;
  shows?: SpotifyPaging<SpotifyShow | null>;
  episodes?: SpotifyPaging<SpotifyEpisode | null>;
  audiobooks?: SpotifyPaging<SpotifyAudiobook | null>;
}

export interface SpotifySavedShow {
  added_at: string;
  show: SpotifyShow;
}

export interface SpotifySavedEpisode {
  added_at: string;
  episode: SpotifyEpisode;
}

export interface SpotifySavedTrack {
  added_at: string;
  track: SpotifyTrack;
}

export interface SpotifySavedAlbum {
  added_at: string;
  album: SpotifySimplifiedAlbum;
}

export interface SpotifyFollowedArtistsResponse {
  artists: SpotifyCursorPaging<SpotifyFullArtist> & { total?: number };
}

export type SpotifyRecentlyPlayedResponse =
  SpotifyCursorPaging<SpotifyRecentlyPlayedItem>;

export interface SpotifyErrorBody {
  error?: {
    status?: number;
    message?: string;
    reason?: string;
  } | string;
  error_description?: string;
}
