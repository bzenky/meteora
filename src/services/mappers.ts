import type {
  SpotifyAlbum,
  SpotifyEpisode,
  SpotifyFullArtist,
  SpotifyPlaybackItem,
  SpotifyPlaylist,
  SpotifySimplifiedAlbum,
  SpotifySimplifiedPlaylist,
  SpotifySimplifiedTrack,
  SpotifyTrack,
} from '../spotify/types.js';
import type {
  Album,
  AlbumDetail,
  Artist,
  Episode,
  NowPlaying,
  Playlist,
  Track,
} from './models.js';

export function mapTrack(track: SpotifyTrack): Track | null {
  if (!isSpotifyTrack(track) || track.is_local || track.is_playable === false) return null;
  return mapTrackFields(track, track.album.name, track.album.uri, track.album.images[0]?.url);
}

export function mapSimplifiedTrack(
  track: SpotifySimplifiedTrack,
  albumName: string,
  albumUri?: string,
): Track | null {
  if (!isSpotifyTrack(track) || track.is_local || track.is_playable === false) return null;
  return mapTrackFields(track, albumName, albumUri);
}

export function mapPlaybackItem(item: SpotifyPlaybackItem | null): Track | null {
  return isFullSpotifyTrack(item) ? mapTrack(item) : null;
}

export function mapNowPlaying(item: SpotifyPlaybackItem | null): NowPlaying | null {
  if (item?.type === 'episode') {
    const episode = mapEpisode(item as SpotifyEpisode);
    return episode ? { kind: 'episode', episode } : null;
  }
  const track = mapPlaybackItem(item);
  return track ? { kind: 'track', track } : null;
}

function mapEpisode(episode: SpotifyEpisode): Episode | null {
  const { id, uri, name, duration_ms: durationMs, show } = episode;
  if (
    typeof id !== 'string' || !id ||
    typeof uri !== 'string' || !uri.startsWith('spotify:episode:') ||
    typeof name !== 'string' ||
    typeof durationMs !== 'number'
  ) {
    return null;
  }
  const imageUrl = episode.images?.[0]?.url ?? show?.images?.[0]?.url;
  const externalUrl = episode.external_urls?.spotify;
  const showUri = typeof show?.uri === 'string' && show.uri.startsWith('spotify:show:') ? show.uri : undefined;
  return {
    id,
    uri,
    name,
    show: typeof show?.name === 'string' ? show.name : '',
    ...(showUri ? { showUri } : {}),
    // Observed 2026-12: a podcast reports its episode count; an audiobook reports null.
    isAudiobookChapter: show?.total_episodes === null,
    durationMs,
    ...(imageUrl ? { imageUrl } : {}),
    ...(externalUrl ? { externalUrl } : {}),
  };
}

export function mapAlbum(album: SpotifySimplifiedAlbum): Album | null {
  if (!album.id || !album.uri) return null;
  const imageUrl = album.images[0]?.url;
  const externalUrl = album.external_urls?.spotify;
  return {
    id: album.id,
    uri: album.uri,
    name: album.name,
    artists: (album.artists ?? []).map((artist) => artist.name),
    totalTracks: album.total_tracks ?? 0,
    ...(album.release_date ? { releaseDate: album.release_date } : {}),
    ...(imageUrl ? { imageUrl } : {}),
    ...(externalUrl ? { externalUrl } : {}),
  };
}

export function mapAlbumDetail(album: SpotifyAlbum): AlbumDetail {
  const mapped = mapAlbum(album);
  const base: Album = mapped ?? {
    id: album.id,
    uri: album.uri,
    name: album.name,
    artists: album.artists.map((artist) => artist.name),
    totalTracks: album.total_tracks ?? album.tracks.total,
  };
  return {
    ...base,
    tracks: album.tracks.items
      .map((track) => mapSimplifiedTrack(track, album.name, album.uri))
      .filter((track): track is Track => track !== null),
  };
}

export function mapArtist(artist: SpotifyFullArtist): Artist {
  const imageUrl = artist.images[0]?.url;
  const externalUrl = artist.external_urls?.spotify;
  return {
    id: artist.id,
    uri: artist.uri,
    name: artist.name,
    ...(imageUrl ? { imageUrl } : {}),
    ...(externalUrl ? { externalUrl } : {}),
  };
}

const HTML_ENTITIES: Record<string, string> = {
  amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ',
};

// Spotify returns descriptions as escaped HTML, and the literal "null" for
// playlists created without a description; that value cannot be cleared later.
function decodePlaylistDescription(value: string | null | undefined): string {
  if (!value || value === 'null') return '';
  return value
    .replace(/<[^>]*>/g, '')
    .replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (match, entity: string) => {
      if (entity[0] !== '#') return HTML_ENTITIES[entity.toLowerCase()] ?? match;
      const codePoint = entity[1] === 'x' || entity[1] === 'X'
        ? Number.parseInt(entity.slice(2), 16)
        : Number.parseInt(entity.slice(1), 10);
      return codePoint <= 0x10ffff ? String.fromCodePoint(codePoint) : match;
    });
}

export function mapPlaylist(
  playlist: SpotifySimplifiedPlaylist | SpotifyPlaylist,
): Playlist {
  const imageUrl = playlist.images?.[0]?.url;
  const externalUrl = playlist.external_urls?.spotify;
  return {
    id: playlist.id,
    uri: playlist.uri,
    name: playlist.name,
    description: decodePlaylistDescription(playlist.description),
    ownerId: playlist.owner.id,
    ownerName: playlist.owner.display_name ?? playlist.owner.id,
    isPublic: playlist.public,
    totalTracks: playlist.items.total,
    ...(imageUrl ? { imageUrl } : {}),
    ...(externalUrl ? { externalUrl } : {}),
  };
}

export function normalizeLimit(limit: number, defaultLimit = 20, maximum = 50): number {
  if (!Number.isFinite(limit)) return defaultLimit;
  return Math.min(maximum, Math.max(1, Math.round(limit)));
}

function mapTrackFields(
  track: SpotifySimplifiedTrack,
  albumName: string,
  albumUri?: string,
  imageUrl?: string,
): Track {
  const externalUrl = track.external_urls?.spotify;
  return {
    id: track.id!,
    uri: track.uri,
    name: track.name,
    artists: track.artists.map((artist) => artist.name),
    album: albumName,
    ...(albumUri?.startsWith('spotify:album:') ? { albumUri } : {}),
    ...(imageUrl ? { imageUrl } : {}),
    durationMs: track.duration_ms,
    ...(externalUrl ? { externalUrl } : {}),
  };
}

function isSpotifyTrack(item: SpotifySimplifiedTrack): boolean {
  return (
    typeof item.id === 'string' &&
    item.id.length > 0 &&
    typeof item.uri === 'string' &&
    item.uri.startsWith('spotify:track:') &&
    typeof item.name === 'string' &&
    typeof item.duration_ms === 'number' &&
    Array.isArray(item.artists)
  );
}

function isFullSpotifyTrack(item: SpotifyPlaybackItem | null): item is SpotifyTrack {
  if (!item || item.type === 'episode' || !('album' in item)) return false;
  const candidate = item as Partial<SpotifyTrack>;
  return Boolean(candidate.album && typeof candidate.album.name === 'string');
}
