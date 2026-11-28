import type { AuthService } from '../services/auth.service.js';
import {
  describeLibraryChange,
  ownPlaylistUnfollowRefusal,
  type LibraryItemKind,
  type LibraryService,
} from '../services/library.service.js';
import type { Album, Artist, Playlist, Track } from '../services/models.js';
import { sanitizeOneLineText } from '../utils/text.js';

export type TuiSavedToggle = Pick<LibraryService, 'toggleSaved'>;
export type TuiToggleAuth = Pick<AuthService, 'getCurrentUser'>;

/** The item under the cursor that `h` saves, follows, or undoes. */
export type LibraryToggleTarget =
  | { kind: 'track' | 'album' | 'artist'; uri: string; label: string }
  | { kind: 'playlist'; uri: string; label: string; ownerId: string };

export type LibraryToggleOutcome =
  | { changed: false; message: string }
  | { changed: true; saved: boolean; message: string };

/** Library session-cache keys, one per kind, shared by every screen that changes the library. */
export const LIBRARY_CACHE_KEYS: Record<LibraryItemKind, string> = {
  track: 'liked',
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

export function playlistTarget(playlist: Playlist): LibraryToggleTarget {
  return {
    kind: 'playlist',
    uri: playlist.uri,
    label: sanitizeOneLineText(playlist.name),
    ownerId: playlist.ownerId,
  };
}

/**
 * Flips the saved state of one item. Unfollowing a playlist the user owns deletes it,
 * so that case is refused before any request that changes the library is sent.
 */
export async function toggleLibraryItem(
  services: { library: TuiSavedToggle; auth: TuiToggleAuth },
  target: LibraryToggleTarget,
  signal: AbortSignal,
): Promise<LibraryToggleOutcome> {
  if (target.kind === 'playlist') {
    const user = await services.auth.getCurrentUser();
    if (target.ownerId === user.id) {
      return { changed: false, message: ownPlaylistUnfollowRefusal(target.label) };
    }
  }
  const saved = await services.library.toggleSaved(target.uri, signal);
  return {
    changed: true,
    saved,
    message: `✓ ${describeLibraryChange(target.kind, saved, target.label)}`,
  };
}
