import type { AuthService } from '../services/auth.service.js';
import {
  describeLibraryChange,
  ownPlaylistUnfollowRefusal,
  type LibraryItemKind,
  type LibraryService,
} from '../services/library.service.js';
import type { Album, Artist, Audiobook, Episode, Playlist, Show, Track } from '../services/models.js';
import { sanitizeOneLineText } from '../utils/text.js';

export type TuiSavedToggle = Pick<LibraryService, 'toggleSaved'>;
export type TuiToggleAuth = Pick<AuthService, 'getCurrentUser'>;

export type LibraryToggleTarget =
  | { kind: Exclude<LibraryItemKind, 'playlist'>; uri: string; label: string }
  | { kind: 'playlist'; uri: string; label: string; ownerId: string };

export type LibraryToggleOutcome =
  | { changed: false; message: string }
  | { changed: true; saved: boolean; message: string };

export const LIBRARY_CACHE_KEYS: Record<LibraryItemKind, string> = {
  track: 'liked',
  episode: 'episodes',
  podcast: 'podcasts',
  audiobook: 'audiobooks',
  album: 'albums',
  artist: 'artists',
  playlist: 'playlists',
};

export function trackTarget(track: Track): LibraryToggleTarget {
  const artists = track.artists.map(sanitizeOneLineText).join(', ');
  return { kind: 'track', uri: track.uri, label: `${sanitizeOneLineText(track.name)} — ${artists}` };
}

export function albumTarget(album: Album): LibraryToggleTarget {
  return { kind: 'album', uri: album.uri, label: sanitizeOneLineText(album.name) };
}

export function artistTarget(artist: Artist): LibraryToggleTarget {
  return { kind: 'artist', uri: artist.uri, label: sanitizeOneLineText(artist.name) };
}

export function podcastTarget(show: Show): LibraryToggleTarget {
  return { kind: 'podcast', uri: show.uri, label: sanitizeOneLineText(show.name) };
}

export function audiobookTarget(audiobook: Pick<Audiobook, 'uri' | 'name'>): LibraryToggleTarget {
  return { kind: 'audiobook', uri: audiobook.uri, label: sanitizeOneLineText(audiobook.name) };
}

/** Spotify cannot save one audiobook chapter, so a chapter targets its audiobook. */
export function episodeTarget(episode: Episode): LibraryToggleTarget | null {
  if (episode.isAudiobookChapter) {
    return episode.showUri ? audiobookTarget({ uri: episode.showUri, name: episode.show }) : null;
  }
  const show = episode.show ? ` — ${sanitizeOneLineText(episode.show)}` : '';
  return { kind: 'episode', uri: episode.uri, label: `${sanitizeOneLineText(episode.name)}${show}` };
}

export function playlistTarget(playlist: Playlist): LibraryToggleTarget {
  return {
    kind: 'playlist',
    uri: playlist.uri,
    label: sanitizeOneLineText(playlist.name),
    ownerId: playlist.ownerId,
  };
}

export async function toggleLibraryItem(
  services: { library: TuiSavedToggle; auth: TuiToggleAuth },
  target: LibraryToggleTarget,
  signal: AbortSignal,
  onChanged: (kind: LibraryItemKind) => void,
): Promise<LibraryToggleOutcome> {
  if (target.kind === 'playlist') {
    const user = await services.auth.getCurrentUser();
    if (target.ownerId === user.id) {
      return { changed: false, message: ownPlaylistUnfollowRefusal(target.label) };
    }
  }
  const saved = await services.library.toggleSaved(target.uri, signal);
  onChanged(target.kind);
  return {
    changed: true,
    saved,
    message: `✓ ${describeLibraryChange(target.kind, saved, target.label)}`,
  };
}
