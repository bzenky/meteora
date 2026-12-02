import type { SpotifyApi } from '../spotify/client.js';
import type {
  SpotifyAlbum,
  SpotifyChapter,
  SpotifyEpisode,
  SpotifyFullArtist,
  SpotifyPaging,
  SpotifySimplifiedAlbum,
} from '../spotify/types.js';
import { mapAlbum, mapAlbumDetail, mapArtist, mapChapter, mapEpisode, normalizeLimit } from './mappers.js';
import {
  chapterToResume,
  type Album,
  type AlbumDetail,
  type Artist,
  type Audiobook,
  type Episode,
  type Show,
} from './models.js';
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
    show: ShowRef,
    token?: OffsetToken,
    limit = 10,
    signal?: AbortSignal,
  ): Promise<Page<Episode, OffsetToken>> {
    const response = await this.spotify.get<SpotifyPaging<SpotifyEpisode | null>>(
      `/shows/${encodeURIComponent(show.id)}/episodes`,
      {
        query: { limit: normalizeLimit(limit, 10), offset: normalizeOffset(token?.offset) },
        ...(signal === undefined ? {} : { signal }),
      },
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
  async getShowEpisode(
    show: ShowRef,
    number: number,
    signal?: AbortSignal,
  ): Promise<Episode | null> {
    return findNumbered((token) => this.getShowEpisodesPage(show, token, 50, signal), number);
  }

  /** In book order. Unavailable chapters are left out. */
  async getAudiobookChaptersPage(
    audiobook: Pick<Audiobook, 'id' | 'name' | 'uri'>,
    token?: OffsetToken,
    limit = 10,
    signal?: AbortSignal,
  ): Promise<Page<Episode, OffsetToken>> {
    const response = await this.spotify.get<SpotifyPaging<SpotifyChapter | null>>(
      `/audiobooks/${encodeURIComponent(audiobook.id)}/chapters`,
      {
        query: { limit: normalizeLimit(limit, 10), offset: normalizeOffset(token?.offset) },
        ...(signal === undefined ? {} : { signal }),
      },
    );
    return {
      items: response.items
        .map((chapter) => mapChapter(chapter, audiobook))
        .filter((chapter): chapter is Episode => chapter !== null),
      nextToken: nextOffsetToken(response),
      total: response.total,
    };
  }

  /** The chapter at a one-based number, counted as getAudiobookChaptersPage lists them. */
  async getAudiobookChapter(
    audiobook: Pick<Audiobook, 'id' | 'name' | 'uri'>,
    number: number,
    signal?: AbortSignal,
  ): Promise<Episode | null> {
    return findNumbered((token) => this.getAudiobookChaptersPage(audiobook, token, 50, signal), number);
  }

  /** The chapter to continue listening from, with its one-based number. Reads every chapter page. */
  async getAudiobookChapterToResume(
    audiobook: Pick<Audiobook, 'id' | 'name' | 'uri'>,
    signal?: AbortSignal,
  ): Promise<{ chapter: Episode; number: number } | null> {
    const chapters: Episode[] = [];
    let token: OffsetToken | undefined;
    do {
      const page = await this.getAudiobookChaptersPage(audiobook, token, 50, signal);
      chapters.push(...page.items);
      token = page.nextToken ?? undefined;
    } while (token);
    const index = chapterToResume(chapters);
    const chapter = chapters[index];
    return chapter ? { chapter, number: index + 1 } : null;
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

/** A podcast to list episodes of; `hasVideo`, when known, is passed on to each episode. */
type ShowRef = Pick<Show, 'id' | 'name' | 'uri'> & Partial<Pick<Show, 'hasVideo'>>;

/** The item at a one-based number across pages, counting only the items each page keeps. */
async function findNumbered<Item>(
  loadPage: (token?: OffsetToken) => Promise<Page<Item, OffsetToken>>,
  number: number,
): Promise<Item | null> {
  let token: OffsetToken | undefined;
  let remaining = number;
  do {
    const page = await loadPage(token);
    if (remaining <= page.items.length) return page.items[remaining - 1] ?? null;
    remaining -= page.items.length;
    token = page.nextToken ?? undefined;
  } while (token);
  return null;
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
