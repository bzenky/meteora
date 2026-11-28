import type { SpotifyApi } from '../spotify/client.js';
import { AppError } from '../utils/errors.js';
import { sanitizeOneLineText } from '../utils/text.js';
import type {
  SpotifyFollowedArtistsResponse,
  SpotifyPaging,
  SpotifyPlaybackState,
  SpotifySavedAlbum,
  SpotifySavedTrack,
  SpotifyFullArtist,
  SpotifyTrack,
} from '../spotify/types.js';
import { mapAlbum, mapArtist, mapPlaybackItem, mapTrack, normalizeLimit } from './mappers.js';
import type { Artist, SavedAlbum, SavedTrack, TopItemsRange, Track } from './models.js';
import {
  nextArtistCursorToken,
  nextOffsetToken,
  type ArtistCursorToken,
  type OffsetToken,
  type Page,
} from './pagination.js';

const DEFAULT_LIBRARY_LIMIT = 20;

export type LibraryItemKind = 'track' | 'album' | 'artist' | 'playlist';

/** The one place user-facing save/follow copy lives, shared by the CLI and the TUI. */
export const LIBRARY_ITEM_WORDS: Record<LibraryItemKind, { saved: string; removed: string }> = {
  track: { saved: 'Liked', removed: 'Unliked' },
  album: { saved: 'Saved', removed: 'Removed' },
  artist: { saved: 'Followed', removed: 'Unfollowed' },
  playlist: { saved: 'Followed', removed: 'Unfollowed' },
};

const LIBRARY_ITEM_URI = /^spotify:(track|album|artist|playlist):[^:\s]+$/;

/** Returns the library kind of a Spotify URI, or null for anything /me/library cannot store. */
export function libraryItemKind(uri: string): LibraryItemKind | null {
  const match = LIBRARY_ITEM_URI.exec(uri.trim());
  return match ? (match[1] as LibraryItemKind) : null;
}

/** Spotify deletes a playlist you own when you unfollow it, so spoti refuses instead. */
export function ownPlaylistUnfollowRefusal(playlistName: string): string {
  return `You own ${sanitizeOneLineText(playlistName)}. Unfollowing your own playlist deletes it from Spotify, so spoti will not do that.`;
}

/** For example "Followed artist Linkin Park" or "Removed album Meteora". */
export function describeLibraryChange(kind: LibraryItemKind, saved: boolean, label: string): string {
  const words = LIBRARY_ITEM_WORDS[kind];
  return `${saved ? words.saved : words.removed} ${kind} ${label}`;
}

export class LibraryService {
  constructor(private readonly spotify: SpotifyApi) {}

  async getLikedTracks(limit = DEFAULT_LIBRARY_LIMIT): Promise<SavedTrack[]> {
    return (await this.getLikedTracksPage(undefined, limit)).items;
  }

  async getLikedTracksPage(
    token?: OffsetToken,
    limit = DEFAULT_LIBRARY_LIMIT,
    signal?: AbortSignal,
  ): Promise<Page<SavedTrack, OffsetToken>> {
    const offset = normalizeOffset(token?.offset);
    const response = await this.spotify.get<SpotifyPaging<SpotifySavedTrack>>('/me/tracks', {
      query: { limit: normalizeLimit(limit), offset },
      ...(signal === undefined ? {} : { signal }),
    });
    const items = response.items.flatMap(({ added_at: addedAt, track }) => {
      const mapped = mapTrack(track);
      return mapped ? [{ addedAt, track: mapped }] : [];
    });

    return {
      items,
      nextToken: nextOffsetToken(response),
    };
  }

  async getTopTracksPage(
    token?: OffsetToken,
    range: TopItemsRange = 'medium_term',
    limit = DEFAULT_LIBRARY_LIMIT,
    signal?: AbortSignal,
  ): Promise<Page<Track, OffsetToken>> {
    const response = await this.spotify.get<SpotifyPaging<SpotifyTrack>>('/me/top/tracks', {
      query: { limit: normalizeLimit(limit), offset: normalizeOffset(token?.offset), time_range: range },
      ...(signal === undefined ? {} : { signal }),
    });
    return {
      items: response.items.map(mapTrack).filter((track): track is Track => track !== null),
      nextToken: nextOffsetToken(response),
      total: response.total,
    };
  }

  async getTopArtistsPage(
    token?: OffsetToken,
    range: TopItemsRange = 'medium_term',
    limit = DEFAULT_LIBRARY_LIMIT,
    signal?: AbortSignal,
  ): Promise<Page<Artist, OffsetToken>> {
    const response = await this.spotify.get<SpotifyPaging<SpotifyFullArtist>>('/me/top/artists', {
      query: { limit: normalizeLimit(limit), offset: normalizeOffset(token?.offset), time_range: range },
      ...(signal === undefined ? {} : { signal }),
    });
    return {
      items: response.items.map(mapArtist),
      nextToken: nextOffsetToken(response),
      total: response.total,
    };
  }

  async getSavedAlbumsPage(
    token?: OffsetToken,
    limit = DEFAULT_LIBRARY_LIMIT,
    signal?: AbortSignal,
  ): Promise<Page<SavedAlbum, OffsetToken>> {
    const response = await this.spotify.get<SpotifyPaging<SpotifySavedAlbum>>('/me/albums', {
      query: { limit: normalizeLimit(limit), offset: normalizeOffset(token?.offset) },
      ...(signal === undefined ? {} : { signal }),
    });
    const items = response.items.flatMap(({ added_at: addedAt, album }) => {
      const mapped = mapAlbum(album);
      return mapped ? [{ addedAt, album: mapped }] : [];
    });
    return {
      items,
      nextToken: nextOffsetToken(response),
      total: response.total,
    };
  }

  async getFollowedArtistsPage(
    token?: ArtistCursorToken,
    limit = DEFAULT_LIBRARY_LIMIT,
    signal?: AbortSignal,
  ): Promise<Page<Artist, ArtistCursorToken>> {
    const response = await this.spotify.get<SpotifyFollowedArtistsResponse>('/me/following', {
      query: {
        type: 'artist',
        limit: normalizeLimit(limit),
        ...(token?.after ? { after: token.after } : {}),
      },
      ...(signal === undefined ? {} : { signal }),
    });
    const { artists } = response;
    return {
      items: artists.items.map(mapArtist),
      nextToken: nextArtistCursorToken(artists),
      ...(artists.total === undefined ? {} : { total: artists.total }),
    };
  }

  async saveItem(uri: string): Promise<void> {
    await this.spotify.put<void>('/me/library', { query: { uris: requireLibraryUri(uri) } });
  }

  async removeItem(uri: string): Promise<void> {
    await this.spotify.delete<void>('/me/library', { query: { uris: requireLibraryUri(uri) } });
  }

  async isSaved(uri: string, signal?: AbortSignal): Promise<boolean> {
    const response = await this.spotify.get<boolean[]>('/me/library/contains', {
      query: { uris: requireLibraryUri(uri) },
      ...(signal === undefined ? {} : { signal }),
    });
    if (!Array.isArray(response) || typeof response[0] !== 'boolean') {
      throw new AppError('Spotify returned an invalid saved status. Try again.');
    }
    return response[0];
  }

  /** Flips the saved state and returns the new one. */
  async toggleSaved(uri: string, signal?: AbortSignal): Promise<boolean> {
    const saved = !(await this.isSaved(uri, signal));
    await (saved ? this.saveItem(uri) : this.removeItem(uri));
    return saved;
  }

  async likeCurrentTrack(): Promise<Track | null> {
    return this.changeCurrentTrackSavedState('put');
  }

  async unlikeCurrentTrack(): Promise<Track | null> {
    return this.changeCurrentTrackSavedState('delete');
  }

  private async changeCurrentTrackSavedState(
    method: 'put' | 'delete',
  ): Promise<Track | null> {
    const playback = await this.spotify.get<SpotifyPlaybackState | undefined>('/me/player');
    const track = mapPlaybackItem(playback?.item ?? null);
    if (!track) return null;
    await (method === 'put' ? this.saveItem(track.uri) : this.removeItem(track.uri));
    return track;
  }
}

function requireLibraryUri(uri: string): string {
  if (libraryItemKind(uri) === null) {
    throw new AppError(
      `Cannot save or follow "${sanitizeOneLineText(uri)}". Only tracks, albums, artists, and playlists can be added to your library.`,
    );
  }
  return uri.trim();
}

function normalizeOffset(offset: number | undefined): number {
  if (offset === undefined || !Number.isFinite(offset)) return 0;
  return Math.max(0, Math.trunc(offset));
}
