import type { SpotifyApi } from '../spotify/client.js';
import type { SpotifySearchResponse } from '../spotify/types.js';
import {
  mapAlbum,
  mapArtist,
  mapAudiobook,
  mapEpisode,
  mapPlaylist,
  mapShow,
  mapTrack,
  normalizeLimit,
} from './mappers.js';
import type { Album, Artist, Audiobook, Episode, Playlist, Show, Track } from './models.js';

const DEFAULT_SEARCH_LIMIT = 10;

export class SearchService {
  constructor(private readonly spotify: SpotifyApi) {}

  async searchTracks(
    query: string,
    limit = DEFAULT_SEARCH_LIMIT,
    signal?: AbortSignal,
  ): Promise<Track[]> {
    const response = await this.search(query, 'track', limit, signal);
    return (response?.tracks?.items ?? [])
      .map(mapTrack)
      .filter((track): track is Track => track !== null);
  }

  async searchAlbums(
    query: string,
    limit = DEFAULT_SEARCH_LIMIT,
    signal?: AbortSignal,
  ): Promise<Album[]> {
    const response = await this.search(query, 'album', limit, signal);
    return (response?.albums?.items ?? [])
      .map(mapAlbum)
      .filter((album): album is Album => album !== null);
  }

  async searchArtists(
    query: string,
    limit = DEFAULT_SEARCH_LIMIT,
    signal?: AbortSignal,
  ): Promise<Artist[]> {
    const response = await this.search(query, 'artist', limit, signal);
    return (response?.artists?.items ?? []).map(mapArtist);
  }

  async searchPlaylists(
    query: string,
    limit = DEFAULT_SEARCH_LIMIT,
    signal?: AbortSignal,
  ): Promise<Playlist[]> {
    const response = await this.search(query, 'playlist', limit, signal);
    return (response?.playlists?.items ?? [])
      .filter((playlist) => playlist !== null)
      .map(mapPlaylist);
  }

  async searchShows(
    query: string,
    limit = DEFAULT_SEARCH_LIMIT,
    signal?: AbortSignal,
  ): Promise<Show[]> {
    const response = await this.search(query, 'show', limit, signal);
    return (response?.shows?.items ?? []).map(mapShow).filter((show): show is Show => show !== null);
  }

  /** Search results leave out each episode's show. */
  async searchEpisodes(
    query: string,
    limit = DEFAULT_SEARCH_LIMIT,
    signal?: AbortSignal,
  ): Promise<Episode[]> {
    const response = await this.search(query, 'episode', limit, signal);
    return (response?.episodes?.items ?? [])
      .map((episode) => mapEpisode(episode))
      .filter((episode): episode is Episode => episode !== null);
  }

  async searchAudiobooks(
    query: string,
    limit = DEFAULT_SEARCH_LIMIT,
    signal?: AbortSignal,
  ): Promise<Audiobook[]> {
    const response = await this.search(query, 'audiobook', limit, signal);
    return (response?.audiobooks?.items ?? [])
      .map(mapAudiobook)
      .filter((audiobook): audiobook is Audiobook => audiobook !== null);
  }

  private async search(
    query: string,
    type: 'track' | 'album' | 'artist' | 'playlist' | 'show' | 'episode' | 'audiobook',
    limit: number,
    signal?: AbortSignal,
  ): Promise<SpotifySearchResponse | null> {
    const normalizedQuery = query.trim();
    if (!normalizedQuery) return null;
    return this.spotify.get<SpotifySearchResponse>('/search', {
      query: {
        q: normalizedQuery,
        type,
        limit: normalizeLimit(limit, DEFAULT_SEARCH_LIMIT, 10),
      },
      ...(signal === undefined ? {} : { signal }),
    });
  }
}
