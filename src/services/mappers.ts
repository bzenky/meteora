import type {
  SpotifyAlbum,
  SpotifyAudiobook,
  SpotifyChapter,
  SpotifyEpisode,
  SpotifyFullArtist,
  SpotifyShow,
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
  Audiobook,
  Episode,
  NowPlaying,
  Playlist,
  Show,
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

/**
 * Maps an episode or audiobook chapter. Pass `fromShow` when listing a show's
 * episodes, because Spotify then leaves the show out of each episode.
 */
export function mapEpisode(
  episode: SpotifyEpisode | SpotifyChapter | null,
  fromShow?: Pick<Show, 'name' | 'uri'> & Partial<Pick<Show, 'hasVideo'>>,
): Episode | null {
  if (!episode || episode.is_playable === false) return null;
  const { id, uri, name, duration_ms: durationMs } = episode;
  if (
    typeof id !== 'string' || !id ||
    typeof uri !== 'string' || !uri.startsWith('spotify:episode:') ||
    typeof name !== 'string' ||
    typeof durationMs !== 'number'
  ) {
    return null;
  }
  const show = episode.show;
  const imageUrl = episode.images?.[0]?.url ?? show?.images?.[0]?.url;
  const externalUrl = episode.external_urls?.spotify;
  const showName = typeof show?.name === 'string' ? show.name : fromShow?.name ?? '';
  const showUri = isShowUri(show?.uri) ? show.uri : fromShow?.uri;
  // Audiobook chapters report a release date of "0000".
  const releaseDate = episode.release_date && !/^0+$/.test(episode.release_date)
    ? episode.release_date : undefined;
  const resume = episode.resume_point;
  const hasVideo = typeof show?.media_type === 'string' ? isVideoMediaType(show.media_type) : fromShow?.hasVideo;
  return {
    id,
    uri,
    name,
    show: showName,
    ...(showUri ? { showUri } : {}),
    // Observed 2026-12: a podcast reports its episode count; an audiobook reports null.
    isAudiobookChapter: show?.total_episodes === null,
    durationMs,
    ...(imageUrl ? { imageUrl } : {}),
    ...(externalUrl ? { externalUrl } : {}),
    ...(releaseDate ? { releaseDate } : {}),
    ...(resume && typeof resume.resume_position_ms === 'number'
      ? { resumePoint: { positionMs: resume.resume_position_ms, fullyPlayed: resume.fully_played === true } }
      : {}),
    ...(hasVideo === undefined ? {} : { hasVideo }),
  };
}

function isVideoMediaType(mediaType: string): boolean {
  return mediaType !== 'audio';
}

/** Maps a chapter of an audiobook's chapter list, which leaves out the audiobook. */
export function mapChapter(
  chapter: SpotifyChapter | null,
  audiobook: Pick<Audiobook, 'name' | 'uri'>,
): Episode | null {
  const episode = mapEpisode(chapter, audiobook);
  if (!episode) return null;
  const mapped: Episode = { ...episode, isAudiobookChapter: true };
  // Every chapter carries the audiobook's release date, which says nothing about the chapter.
  delete mapped.releaseDate;
  return mapped;
}

export function mapAudiobook(audiobook: SpotifyAudiobook | null): Audiobook | null {
  if (
    !audiobook || typeof audiobook.id !== 'string' || !audiobook.id ||
    !isShowUri(audiobook.uri) || typeof audiobook.name !== 'string'
  ) {
    return null;
  }
  const imageUrl = audiobook.images?.[0]?.url;
  const externalUrl = audiobook.external_urls?.spotify;
  return {
    id: audiobook.id,
    uri: audiobook.uri,
    name: audiobook.name,
    authors: (audiobook.authors ?? []).flatMap(({ name }) => (typeof name === 'string' ? [name] : [])),
    totalChapters: audiobook.total_chapters ?? 0,
    ...(imageUrl ? { imageUrl } : {}),
    ...(externalUrl ? { externalUrl } : {}),
  };
}

export function mapShow(show: SpotifyShow | null): Show | null {
  if (!show || typeof show.id !== 'string' || !show.id || !isShowUri(show.uri) || typeof show.name !== 'string') {
    return null;
  }
  const imageUrl = show.images?.[0]?.url;
  const externalUrl = show.external_urls?.spotify;
  return {
    id: show.id,
    uri: show.uri,
    name: show.name,
    totalEpisodes: show.total_episodes ?? 0,
    hasVideo: typeof show.media_type === 'string' && isVideoMediaType(show.media_type),
    ...(imageUrl ? { imageUrl } : {}),
    ...(externalUrl ? { externalUrl } : {}),
  };
}

function isShowUri(uri: string | undefined): uri is string {
  return typeof uri === 'string' && uri.startsWith('spotify:show:');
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
