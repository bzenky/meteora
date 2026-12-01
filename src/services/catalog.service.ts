import type { SpotifyApi } from '../spotify/client.js';
import type {
  SpotifyAlbum,
  SpotifyEpisode,
  SpotifyFullArtist,
  SpotifyPaging,
  SpotifySimplifiedAlbum,
} from '../spotify/types.js';
import { mapAlbum, mapAlbumDetail, mapArtist, mapEpisode, normalizeLimit } from './mappers.js';
import type { Album, AlbumDetail, Artist, Episode, Show } from './models.js';
import { nextOffsetToken, type OffsetToken, type Page } from './pagination.js';

export class CatalogService {
  constructor(private readonly spotify: SpotifyApi) {}

  async getAlbum(id: string): Promise<AlbumDetail> {
    const album = await this.spotify.get<SpotifyAlbum>(`/albums/${encodeURIComponent(id)}`);
    return mapAlbumDetail(album);
  }

  async getArtist(id: string): Promise<Artist> {
    const artist = await this.spotify.get<SpotifyFullArtist>(
      `/artists/${encodeURIComponent(id)}`,
    );
    return mapArtist(artist);
  }

  /** Newest first. Spotify lists unavailable episodes as null, and they are left out. */
  async getShowEpisodesPage(
    show: Pick<Show, 'id' | 'name' | 'uri'>,
    token?: OffsetToken,
    limit = 10,
  ): Promise<Page<Episode, OffsetToken>> {
    const response = await this.spotify.get<SpotifyPaging<SpotifyEpisode | null>>(
      `/shows/${encodeURIComponent(show.id)}/episodes`,
      { query: { limit: normalizeLimit(limit, 10), offset: normalizeOffset(token?.offset) } },
    );
    return {
      items: response.items
        .map((episode) => mapEpisode(episode, show))
        .filter((episode): episode is Episode => episode !== null),
      nextToken: nextOffsetToken(response),
      total: response.total,
    };
  }

  /** The episode at a one-based number, counted as getShowEpisodesPage lists them. */
  async getShowEpisode(show: Pick<Show, 'id' | 'name' | 'uri'>, number: number): Promise<Episode | null> {
    let token: OffsetToken | undefined;
    let remaining = number;
    do {
      const page = await this.getShowEpisodesPage(show, token, 50);
      if (remaining <= page.items.length) return page.items[remaining - 1] ?? null;
      remaining -= page.items.length;
      token = page.nextToken ?? undefined;
    } while (token);
    return null;
  }

  async getArtistAlbumsPage(
    id: string,
    token?: OffsetToken,
    limit = 10,
  ): Promise<Page<Album, OffsetToken>> {
    const response = await this.spotify.get<SpotifyPaging<SpotifySimplifiedAlbum>>(
      `/artists/${encodeURIComponent(id)}/albums`,
      {
        query: {
          limit: normalizeLimit(limit, 10, 10),
          offset: normalizeOffset(token?.offset),
        },
      },
    );

    return {
      items: response.items
        .map(mapAlbum)
        .filter((album): album is Album => album !== null)
        .sort(compareAlbumsNewestFirst),
      nextToken: nextOffsetToken(response),
      total: response.total,
    };
  }

  async getArtistAlbums(id: string, limit = 10): Promise<Album[]> {
    return (await this.getArtistAlbumsPage(id, undefined, limit)).items;
  }
}

function normalizeOffset(offset: number | undefined): number {
  return Number.isSafeInteger(offset) && offset! >= 0 ? offset! : 0;
}

function compareAlbumsNewestFirst(left: Album, right: Album): number {
  const leftDate = left.releaseDate ?? '';
  const rightDate = right.releaseDate ?? '';
  if (leftDate !== rightDate) return leftDate < rightDate ? 1 : -1;

  const byName = left.name.localeCompare(right.name);
  return byName !== 0 ? byName : left.id.localeCompare(right.id);
}
