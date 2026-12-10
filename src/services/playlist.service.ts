import type { SpotifyApi } from '../spotify/client.js';
import type { PlaylistRemoval } from '../storage/last-removal.js';
import { AppError } from '../utils/errors.js';
import type {
  SpotifyPaging,
  SpotifyPlaylist,
  SpotifyPlaylistDetailsUpdate,
  SpotifyPlaylistItem,
  SpotifyRemovePlaylistItemsRequest,
  SpotifySimplifiedPlaylist,
  SpotifyUpdatePlaylistItemsRequest,
} from '../spotify/types.js';
import { mapPlaybackItem, mapPlaylist, normalizeLimit } from './mappers.js';
import type {
  Playlist,
  PlaylistDetail,
  PlaylistDetailsChanges,
  PlaylistItemTarget,
  Track,
} from './models.js';
import { nextOffsetToken, type OffsetToken, type Page } from './pagination.js';

const DEFAULT_PLAYLIST_LIMIT = 20;
const DEFAULT_ITEM_LIMIT = 50;

export class PlaylistService {
  constructor(private readonly spotify: SpotifyApi) {}

  async listPlaylists(limit = DEFAULT_PLAYLIST_LIMIT): Promise<Playlist[]> {
    return (await this.listPlaylistsPage(undefined, limit)).items;
  }

  async listPlaylistsPage(
    token?: OffsetToken,
    limit = DEFAULT_PLAYLIST_LIMIT,
    signal?: AbortSignal,
  ): Promise<Page<Playlist, OffsetToken>> {
    const response = await this.spotify.get<SpotifyPaging<SpotifySimplifiedPlaylist>>(
      '/me/playlists',
      {
        query: { limit: normalizeLimit(limit), offset: token?.offset ?? 0 },
        ...(signal === undefined ? {} : { signal }),
      },
    );
    return {
      items: response.items.map(mapPlaylist),
      nextToken: nextOffsetToken(response),
      total: response.total,
    };
  }

  async getPlaylistByNumber(number: number): Promise<Playlist | null> {
    if (!Number.isSafeInteger(number) || number < 1) return null;
    const page = await this.listPlaylistsPage({ offset: number - 1 }, 1);
    return page.items[0] ?? null;
  }

  async createPlaylist(name: string, isPublic = false, signal?: AbortSignal): Promise<Playlist> {
    const playlistName = name.trim();
    if (!playlistName) throw new AppError('A playlist name is required.');

    const response = await this.spotify.post<SpotifyPlaylist>('/me/playlists', {
      // Without an explicit description, Spotify stores the literal text "null".
      body: { name: playlistName, public: isPublic, description: '' },
      ...(signal === undefined ? {} : { signal }),
    });
    return mapPlaylist(response);
  }

  async getPlaylist(id: string, itemLimit = DEFAULT_ITEM_LIMIT): Promise<PlaylistDetail> {
    const playlist = await this.spotify.get<SpotifyPlaylist>(
      `/playlists/${encodeURIComponent(id)}`,
    );
    const tracks = await this.getPlaylistItems(id, itemLimit);
    return { ...mapPlaylist(playlist), tracks };
  }

  async updatePlaylistDetails(
    id: string,
    changes: PlaylistDetailsChanges,
    signal?: AbortSignal,
  ): Promise<void> {
    const playlistId = id.trim();
    if (!playlistId) throw new AppError('A Spotify playlist ID is required.');

    const body = this.normalizePlaylistDetailsChanges(changes);
    if (Object.keys(body).length === 0) {
      throw new AppError('At least one playlist detail must be provided.');
    }

    await this.spotify.put<void>(`/playlists/${encodeURIComponent(playlistId)}`, {
      body,
      ...(signal === undefined ? {} : { signal }),
    });
  }

  async getPlaylistItems(id: string, limit = DEFAULT_ITEM_LIMIT): Promise<Track[]> {
    return (await this.getPlaylistItemsPage(id, undefined, limit)).items;
  }

  async addItems(id: string, uris: string[], signal?: AbortSignal): Promise<void> {
    const playlistId = id.trim();
    const items = uris.map((uri) => uri.trim()).filter(Boolean);
    if (!playlistId) throw new AppError('A Spotify playlist ID is required.');
    if (items.length === 0) throw new AppError('At least one Spotify item URI is required.');
    if (items.length > 100) {
      throw new AppError('Spotify accepts at most 100 playlist items per request.');
    }

    await this.spotify.post<void>(`/playlists/${encodeURIComponent(playlistId)}/items`, {
      body: { uris: items },
      ...(signal === undefined ? {} : { signal }),
    });
  }

  async getItemAt(
    id: string,
    position: number,
    signal?: AbortSignal,
  ): Promise<PlaylistItemTarget> {
    const playlistId = id.trim();
    if (!playlistId) throw new AppError('A Spotify playlist ID is required.');
    if (!Number.isSafeInteger(position) || position < 1) {
      throw new AppError('Playlist position must be a positive whole number.');
    }

    const playlist = await this.spotify.get<SpotifyPlaylist>(
      `/playlists/${encodeURIComponent(playlistId)}`,
      signal === undefined ? undefined : { signal },
    );
    if (position > playlist.items.total) {
      throw new AppError(`Playlist positions must be between 1 and ${playlist.items.total}.`);
    }

    const response = await this.spotify.get<SpotifyPaging<SpotifyPlaylistItem>>(
      `/playlists/${encodeURIComponent(playlistId)}/items`,
      {
        query: { limit: 1, offset: position - 1 },
        ...(signal === undefined ? {} : { signal }),
      },
    );
    const track = mapPlaybackItem(response.items[0]?.item ?? null);
    if (!track) {
      throw new AppError(`The item at position ${position} can't be removed by meteora.`);
    }
    return { playlistId, position, track };
  }

  async removeItem(target: PlaylistItemTarget, signal?: AbortSignal): Promise<void> {
    // Spotify accepts snapshot_id here but then silently removes nothing (live-tested Nov 2026).
    const body: SpotifyRemovePlaylistItemsRequest = { items: [{ uri: target.track.uri }] };
    await this.spotify.delete<void>(`/playlists/${encodeURIComponent(target.playlistId)}/items`, {
      body,
      ...(signal === undefined ? {} : { signal }),
    });
  }

  /**
   * Puts one copy of a removed track back at its old position, or at the end if the playlist shrank.
   * Spotify removes every copy of a URI, but only one copy comes back.
   * Resolves to the one-based position the track now has.
   */
  async restoreItem(removal: PlaylistRemoval, signal?: AbortSignal): Promise<number> {
    const playlistId = encodeURIComponent(removal.playlistId);
    const playlist = await this.spotify.get<SpotifyPlaylist>(
      `/playlists/${playlistId}`,
      signal === undefined ? undefined : { signal },
    );
    const position = Math.min(removal.position - 1, playlist.items.total);
    // Like removal, adds must not send snapshot_id.
    await this.spotify.post<void>(`/playlists/${playlistId}/items`, {
      body: { uris: [removal.track.uri], position },
      ...(signal === undefined ? {} : { signal }),
    });
    return position + 1;
  }

  async moveItem(id: string, from: number, to: number, signal?: AbortSignal): Promise<void> {
    const playlistId = id.trim();
    if (!playlistId) throw new AppError('A Spotify playlist ID is required.');
    if (!Number.isSafeInteger(from) || !Number.isSafeInteger(to) || from < 1 || to < 1) {
      throw new AppError('Playlist positions must be positive whole numbers.');
    }

    const playlist = await this.spotify.get<SpotifyPlaylist>(
      `/playlists/${encodeURIComponent(playlistId)}`,
      signal === undefined ? undefined : { signal },
    );
    if (from > playlist.items.total || to > playlist.items.total) {
      throw new AppError(`Playlist positions must be between 1 and ${playlist.items.total}.`);
    }
    if (from === to) return;

    const body: SpotifyUpdatePlaylistItemsRequest = {
      range_start: from - 1,
      insert_before: from < to ? to : to - 1,
      range_length: 1,
      snapshot_id: playlist.snapshot_id,
    };
    await this.spotify.put<void>(`/playlists/${encodeURIComponent(playlistId)}/items`, {
      body,
      ...(signal === undefined ? {} : { signal }),
    });
  }

  async getPlaylistItemsPage(
    id: string,
    token?: OffsetToken,
    limit = DEFAULT_ITEM_LIMIT,
    signal?: AbortSignal,
  ): Promise<Page<Track, OffsetToken>> {
    const response = await this.spotify.get<SpotifyPaging<SpotifyPlaylistItem>>(
      `/playlists/${encodeURIComponent(id)}/items`,
      {
        query: { limit: normalizeLimit(limit), offset: token?.offset ?? 0 },
        ...(signal === undefined ? {} : { signal }),
      },
    );
    return {
      items: response.items
        .map(({ item }) => mapPlaybackItem(item))
        .filter((track): track is Track => track !== null),
      nextToken: nextOffsetToken(response),
    };
  }

  private normalizePlaylistDetailsChanges(
    changes: PlaylistDetailsChanges,
  ): SpotifyPlaylistDetailsUpdate {
    const body: SpotifyPlaylistDetailsUpdate = {};

    if (changes.name !== undefined) {
      const name = changes.name.trim();
      if (!name) throw new AppError('A playlist name cannot be empty.');
      body.name = name;
    }
    if (changes.description !== undefined) body.description = changes.description;
    if (changes.isPublic !== undefined) body.public = changes.isPublic;

    return body;
  }
}
