import { createColors } from 'picocolors';

import type { Lyrics } from '../services/lyrics.service.js';
import type {
  Album,
  AlbumDetail,
  Artist,
  Audiobook,
  CurrentPlayback,
  Episode,
  NowPlaying,
  Playlist,
  PlaylistDetail,
  RecentlyPlayedTrack,
  SavedTrack,
  Show,
  Track,
} from '../services/models.js';
import { createProgressBar, formatDuration } from '../utils/time.js';
import { sanitizeOneLineText } from '../utils/text.js';

export { sanitizeOneLineText } from '../utils/text.js';

export interface Output {
  log(message: string): void;
  error(message: string): void;
}

export const consoleOutput: Output = {
  log: (message) => console.log(message),
  error: (message) => console.error(message),
};

type OutputStyle = (value: string) => string;

export interface OutputStyles {
  name: OutputStyle;
  heading: OutputStyle;
  metadata: OutputStyle;
  progress: OutputStyle;
}

const identity: OutputStyle = (value) => value;

export const plainOutputStyles: OutputStyles = Object.freeze({
  name: identity,
  heading: identity,
  metadata: identity,
  progress: identity,
});

export const plainStyles = plainOutputStyles;

interface OutputStyleOptions {
  isTTY?: boolean | undefined;
  env?: NodeJS.ProcessEnv | undefined;
}

export function createOutputStyles(
  isTTY?: boolean,
  env?: NodeJS.ProcessEnv,
): OutputStyles;
export function createOutputStyles(options?: OutputStyleOptions): OutputStyles;
export function createOutputStyles(
  isTTYOrOptions: boolean | OutputStyleOptions | undefined = process.stdout.isTTY,
  environment: NodeJS.ProcessEnv = process.env,
): OutputStyles {
  const isOptions = typeof isTTYOrOptions === 'object';
  const isTTY = isOptions
    ? (isTTYOrOptions.isTTY ?? process.stdout.isTTY)
    : isTTYOrOptions;
  const env = isOptions ? (isTTYOrOptions.env ?? process.env) : environment;
  const colors = createColors(isTTY === true && !('NO_COLOR' in env));

  return {
    name: colors.bold,
    heading: colors.bold,
    metadata: colors.dim,
    progress: colors.green,
  };
}


/** Sanitized display text for what is playing: a track or a podcast/audiobook episode. */
export function describeNowPlaying(nowPlaying: NowPlaying): {
  name: string;
  /** The artists of a track, or the show or audiobook of an episode. */
  byline: string;
  /** The byline, plus the album for a track. */
  details: string;
  durationMs: number;
} {
  if (nowPlaying.kind === 'episode') {
    const { episode } = nowPlaying;
    const show = sanitizeOneLineText(episode.show);
    return {
      name: sanitizeOneLineText(episode.name),
      byline: show,
      details: show,
      durationMs: episode.durationMs,
    };
  }
  const { track } = nowPlaying;
  const artists = track.artists.map(sanitizeOneLineText).join(', ');
  return {
    name: sanitizeOneLineText(track.name),
    byline: artists,
    details: `${artists} · ${sanitizeOneLineText(track.album)}`,
    durationMs: track.durationMs,
  };
}

export function formatPlaybackShort(playback: CurrentPlayback): string {
  const indicator = playback.isPlaying ? '▶' : '⏸';
  const { name, byline } = describeNowPlaying(playback);
  return `${indicator} ${byline} — ${name}`;
}

export function formatPlayback(
  playback: CurrentPlayback,
  styles: OutputStyles = plainOutputStyles,
): string {
  const indicator = playback.isPlaying ? '▶' : '⏸';
  const { name, details, durationMs } = describeNowPlaying(playback);
  const duration = Math.max(0, durationMs);
  const progress = Math.min(Math.max(0, playback.progressMs), duration);
  const progressLine = `${formatDuration(progress)} ${createProgressBar(progress, duration)} ${formatDuration(duration)}`;
  return [
    `${indicator} ${styles.name(name)}`,
    styles.metadata(details),
    '',
    styles.progress(progressLine),
  ].join('\n');
}

export function formatLyrics(
  lyrics: Lyrics,
  styles: OutputStyles = plainOutputStyles,
): string {
  const heading = `${sanitizeOneLineText(lyrics.trackName)} — ${sanitizeOneLineText(lyrics.artistName)}`;
  const content = lyrics.instrumental
    ? 'Instrumental track.'
    : sanitizeLyricsText(lyrics.plainLyrics ?? syncedLyricsToPlain(lyrics.syncedLyrics)) ??
      'Lyrics are not available for this track.';
  return [
    styles.heading(heading),
    styles.metadata(sanitizeOneLineText(lyrics.albumName)),
    '',
    content,
    '',
    styles.metadata('Lyrics from LRCLIB: https://lrclib.net'),
  ].join('\n');
}

export function syncedLyricsToPlain(value: string | null): string | null {
  if (!value) return null;
  const lines = value
    .split(/\r?\n/)
    .map((line) => line.replace(/^(?:\[\d{1,3}:\d{2}(?:[.:]\d{1,3})?\])+\s*/, ''))
    .filter((line) => line.trim().length > 0);
  return lines.length ? lines.join('\n') : null;
}

function sanitizeLyricsText(value: string | null): string | null {
  if (!value) return null;
  const lines = value.split(/\r?\n/).map(sanitizeOneLineText);
  const normalized = lines.join('\n').trim();
  return normalized || null;
}

export function formatTrack(
  track: Track,
  index?: number,
  styles: OutputStyles = plainOutputStyles,
): string {
  const prefix = index === undefined ? '' : `${index + 1}. `;
  const artists = track.artists.map(sanitizeOneLineText).join(', ');
  return `${prefix}${styles.name(sanitizeOneLineText(track.name))} — ${styles.metadata(artists)} · ${styles.metadata(sanitizeOneLineText(track.album))}`;
}

export function formatShow(
  show: Show,
  index?: number,
  styles: OutputStyles = plainOutputStyles,
): string {
  const prefix = index === undefined ? '' : `${index + 1}. `;
  const episodes = show.totalEpisodes === 1 ? '1 episode' : `${show.totalEpisodes} episodes`;
  const video = show.hasVideo ? 'video · ' : '';
  return `${prefix}${styles.name(sanitizeOneLineText(show.name))} · ${styles.metadata(`${video}${episodes}`)}`;
}

export function formatAudiobook(
  audiobook: Audiobook,
  index?: number,
  styles: OutputStyles = plainOutputStyles,
): string {
  const prefix = index === undefined ? '' : `${index + 1}. `;
  const authors = audiobook.authors.length > 0
    ? ` — ${styles.metadata(audiobook.authors.map(sanitizeOneLineText).join(', '))}` : '';
  const chapters = audiobook.totalChapters === 1 ? '1 chapter' : `${audiobook.totalChapters} chapters`;
  return `${prefix}${styles.name(sanitizeOneLineText(audiobook.name))}${authors} · ${styles.metadata(chapters)}`;
}

/** Name, show when known, release date, length, and how far the listener got. */
export function formatEpisode(
  episode: Episode,
  index?: number,
  styles: OutputStyles = plainOutputStyles,
  options: { withShow?: boolean } = {},
): string {
  const prefix = index === undefined ? '' : `${index + 1}. `;
  const show = episode.show && options.withShow !== false
    ? ` — ${styles.metadata(sanitizeOneLineText(episode.show))}` : '';
  const details = [
    episode.releaseDate ? sanitizeOneLineText(episode.releaseDate) : null,
    formatDuration(episode.durationMs),
    episode.resumePoint?.fullyPlayed ? 'played'
      : episode.resumePoint && episode.resumePoint.positionMs > 0
        ? `stopped at ${formatDuration(episode.resumePoint.positionMs)}`
        : null,
  ].filter((detail): detail is string => detail !== null);
  return `${prefix}${styles.name(sanitizeOneLineText(episode.name))}${show} · ${styles.metadata(details.join(' · '))}`;
}

export function formatAlbum(
  album: Album,
  index?: number,
  styles: OutputStyles = plainOutputStyles,
): string {
  const prefix = index === undefined ? '' : `${index + 1}. `;
  const release = album.releaseDate
    ? ` · ${styles.metadata(sanitizeOneLineText(album.releaseDate))}`
    : '';
  const artists = album.artists.map(sanitizeOneLineText).join(', ');
  return `${prefix}${styles.name(sanitizeOneLineText(album.name))} — ${styles.metadata(artists)} · ${styles.metadata(`${album.totalTracks} tracks`)}${release}`;
}

export function formatAlbumDetail(
  album: AlbumDetail,
  styles: OutputStyles = plainOutputStyles,
): string {
  const lines = [formatAlbum(album, undefined, styles), '', styles.heading('Tracks:')];
  if (album.tracks.length === 0) lines.push('No playable tracks found.');
  else {
    lines.push(
      ...album.tracks.map((track, index) => formatTrack(track, index, styles)),
    );
  }
  if (album.tracks.length < album.totalTracks) {
    lines.push(styles.metadata(`Showing ${album.tracks.length} of ${album.totalTracks} tracks.`));
  }
  if (album.externalUrl) {
    lines.push('', styles.metadata(`Spotify: ${sanitizeOneLineText(album.externalUrl)}`));
  }
  return lines.join('\n');
}

export function formatArtist(
  artist: Artist,
  index?: number,
  styles: OutputStyles = plainOutputStyles,
): string {
  const prefix = index === undefined ? '' : `${index + 1}. `;
  return `${prefix}${styles.name(sanitizeOneLineText(artist.name))}`;
}

export function formatArtistDetail(
  artist: Artist,
  styles: OutputStyles = plainOutputStyles,
): string {
  const lines = [formatArtist(artist, undefined, styles)];
  if (artist.externalUrl) {
    lines.push(styles.metadata(`Spotify: ${sanitizeOneLineText(artist.externalUrl)}`));
  }
  return lines.join('\n');
}

export function formatPlaylist(
  playlist: Playlist,
  index?: number,
  styles: OutputStyles = plainOutputStyles,
): string {
  const prefix = index === undefined ? '' : `${index + 1}. `;
  const itemLabel = playlist.totalTracks === 1 ? 'item' : 'items';
  const metadata = `${sanitizeOneLineText(playlist.ownerName)} · ${playlist.totalTracks} ${itemLabel}`;
  return `${prefix}${styles.name(sanitizeOneLineText(playlist.name))} — ${styles.metadata(metadata)}`;
}

export function formatPlaylistOverview(
  playlist: Playlist,
  styles: OutputStyles = plainOutputStyles,
): string {
  const lines = [formatPlaylist(playlist, undefined, styles)];
  if (playlist.description) {
    lines.push(styles.metadata(sanitizeOneLineText(playlist.description)));
  }
  if (playlist.externalUrl) {
    lines.push(styles.metadata(`Spotify: ${sanitizeOneLineText(playlist.externalUrl)}`));
  }
  return lines.join('\n');
}

export function formatPlaylistDetail(
  playlist: PlaylistDetail,
  styles: OutputStyles = plainOutputStyles,
): string {
  const lines = [formatPlaylist(playlist, undefined, styles)];
  if (playlist.description) {
    lines.push(styles.metadata(sanitizeOneLineText(playlist.description)));
  }
  lines.push('', styles.heading('Tracks:'));
  if (playlist.tracks.length === 0) lines.push('No playable tracks found.');
  else {
    lines.push(
      ...playlist.tracks.map((track, index) => formatTrack(track, index, styles)),
    );
  }
  if (playlist.externalUrl) {
    lines.push('', styles.metadata(`Spotify: ${sanitizeOneLineText(playlist.externalUrl)}`));
  }
  return lines.join('\n');
}

export function formatSavedTrack(
  item: SavedTrack,
  index?: number,
  styles: OutputStyles = plainOutputStyles,
): string {
  const playedMetadata = styles.metadata(`liked ${sanitizeOneLineText(item.addedAt)}`);
  return `${formatTrack(item.track, index, styles)} · ${playedMetadata}`;
}

export function formatRecentlyPlayed(
  item: RecentlyPlayedTrack,
  index?: number,
  styles: OutputStyles = plainOutputStyles,
): string {
  const playedMetadata = styles.metadata(`played ${sanitizeOneLineText(item.playedAt)}`);
  return `${formatTrack(item.track, index, styles)} · ${playedMetadata}`;
}
