import type { SpotifyApi } from '../spotify/client.js';
import { AppError } from '../utils/errors.js';
import { sanitizeOneLineText } from '../utils/text.js';
import type {
  SpotifyAudiobook,
  SpotifyFollowedArtistsResponse,
  SpotifyPaging,
  SpotifySavedAlbum,
  SpotifySavedEpisode,
  SpotifySavedShow,
  SpotifySavedTrack,
  SpotifyFullArtist,
  SpotifyTrack,
} from '../spotify/types.js';
import {
  mapAlbum,
  mapArtist,
  mapAudiobook,
  mapEpisode,
  mapNowPlaying,
  mapShow,
  mapTrack,
  normalizeLimit,
} from './mappers.js';
import {
  savableItem,
  type Artist,
  type Audiobook,
  type Episode,
  type Show,
  type NowPlaying,
  type SavedAlbum,
  type SavedTrack,
  type TopItemsRange,
  type Track,
} from './models.js';
import { readPlayerState } from './player.service.js';
import {
  nextArtistCursorToken,
  nextOffsetToken,
  type ArtistCursorToken,
  type OffsetToken,
  type Page,
} from './pagination.js';

const DEFAULT_LIBRARY_LIMIT = 20;

/** What the listener saves or follows. A podcast and an audiobook share the spotify:show: URI type. */
export type LibraryItemKind =
  | 'track'
  | 'episode'
  | 'podcast'
  | 'audiobook'
  | 'album'
  | 'artist'
  | 'playlist';

export const LIBRARY_ITEM_WORDS: Record<LibraryItemKind, { saved: string; removed: string }> = {
  track: { saved: 'Liked', removed: 'Unliked' },
  episode: { saved: 'Saved', removed: 'Removed' },
  podcast: { saved: 'Saved', removed: 'Removed' },
  audiobook: { saved: 'Saved', removed: 'Removed' },
  album: { saved: 'Saved', removed: 'Removed' },
  artist: { saved: 'Followed', removed: 'Unfollowed' },
  playlist: { saved: 'Followed', removed: 'Unfollowed' },
};

const LIBRARY_ITEM_URI = /^spotify:(track|episode|show|album|artist|playlist):[^:\s]+$/;

export function ownPlaylistUnfollowRefusal(playlistName: string): string {
  return `You own ${sanitizeOneLineText(playlistName)}. meteora does not unfollow playlists you own, because Spotify treats that as deleting the playlist.`;
}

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

  async getSavedShowsPage(
    token?: OffsetToken,
    limit = DEFAULT_LIBRARY_LIMIT,
    signal?: AbortSignal,
  ): Promise<Page<Show, OffsetToken>> {
    const response = await this.spotify.get<SpotifyPaging<SpotifySavedShow>>('/me/shows', {
      query: { limit: normalizeLimit(limit), offset: normalizeOffset(token?.offset) },
      ...(signal === undefined ? {} : { signal }),
    });
    return {
      items: response.items
        .map(({ show }) => mapShow(show))
        .filter((show): show is Show => show !== null),
      nextToken: nextOffsetToken(response),
      total: response.total,
    };
  }

  async getSavedAudiobooksPage(
    token?: OffsetToken,
    limit = DEFAULT_LIBRARY_LIMIT,
    signal?: AbortSignal,
  ): Promise<Page<Audiobook, OffsetToken>> {
    // Unlike /me/shows, Spotify lists the audiobooks themselves, without an added_at wrapper.
    const response = await this.spotify.get<SpotifyPaging<SpotifyAudiobook | null>>('/me/audiobooks', {
      query: { limit: normalizeLimit(limit), offset: normalizeOffset(token?.offset) },
      ...(signal === undefined ? {} : { signal }),
    });
    return {
      items: response.items
        .map(mapAudiobook)
        .filter((audiobook): audiobook is Audiobook => audiobook !== null),
      nextToken: nextOffsetToken(response),
      total: response.total,
    };
  }

  /** The episodes saved to Your Episodes, newest first. */
  async getSavedEpisodesPage(
    token?: OffsetToken,
    limit = DEFAULT_LIBRARY_LIMIT,
    signal?: AbortSignal,
  ): Promise<Page<Episode, OffsetToken>> {
    const response = await this.spotify.get<SpotifyPaging<SpotifySavedEpisode>>('/me/episodes', {
      query: { limit: normalizeLimit(limit), offset: normalizeOffset(token?.offset) },
      ...(signal === undefined ? {} : { signal }),
    });
    return {
      items: response.items
        .map(({ episode }) => mapEpisode(episode))
        .filter((episode): episode is Episode => episode !== null),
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

  async toggleSaved(uri: string, signal?: AbortSignal): Promise<boolean> {
    const saved = !(await this.isSaved(uri, signal));
    await (saved ? this.saveItem(uri) : this.removeItem(uri));
    return saved;
  }

  /** Likes the current track, or saves the current episode or audiobook. */
  async saveCurrentItem(): Promise<NowPlaying | null> {
    return this.changeCurrentItemSavedState('put');
  }

  /** Unlikes the current track, or removes the current episode or audiobook. */
  async removeCurrentItem(): Promise<NowPlaying | null> {
    return this.changeCurrentItemSavedState('delete');
  }

  private async changeCurrentItemSavedState(
    method: 'put' | 'delete',
  ): Promise<NowPlaying | null> {
    const playback = await readPlayerState(this.spotify);
    const nowPlaying = mapNowPlaying(playback?.item ?? null);
    const target = nowPlaying ? savableItem(nowPlaying) : null;
    if (!nowPlaying || !target) return null;
    await (method === 'put' ? this.saveItem(target.uri) : this.removeItem(target.uri));
    return nowPlaying;
  }
}

function requireLibraryUri(uri: string): string {
  if (!LIBRARY_ITEM_URI.test(uri.trim())) {
    throw new AppError(
      `Cannot save or follow "${sanitizeOneLineText(uri)}". Only tracks, episodes, podcasts, audiobooks, albums, artists, and playlists can be added to your library.`,
    );
  }
  return uri.trim();
}

function normalizeOffset(offset: number | undefined): number {
  if (offset === undefined || !Number.isFinite(offset)) return 0;
  return Math.max(0, Math.trunc(offset));
}
