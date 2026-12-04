export type TuiScreen =
  | 'player'
  | 'lyrics'
  | 'search'
  | 'queue'
  | 'devices'
  | 'library'
  | 'add-to-playlist'
  | 'help';

export interface NavigationItem {
  screen: TuiScreen;
  key: string;
  label: string;
}

export interface ShortcutHelp {
  keys: string;
  description: string;
}

export const NAVIGATION_ITEMS: readonly NavigationItem[] = [
  { screen: 'player', key: '1', label: 'Player' },
  { screen: 'lyrics', key: 'y', label: 'Lyrics' },
  { screen: 'search', key: '/', label: 'Search' },
  { screen: 'queue', key: 'q', label: 'Queue' },
  { screen: 'devices', key: 'd', label: 'Devices' },
  { screen: 'library', key: 'l', label: 'Library' },
  { screen: 'help', key: '?', label: 'Help' },
];

export const PLAYER_SHORTCUTS: readonly ShortcutHelp[] = [
  { keys: 'Space', description: 'Play or pause' },
  { keys: 'n / p', description: 'Next or previous track' },
  { keys: '← / →', description: 'Seek backward or forward 10 seconds' },
  { keys: '0', description: 'Restart the current track' },
  { keys: '- / +', description: 'Lower or raise volume by 5%' },
  { keys: 's', description: 'Toggle shuffle' },
  { keys: 'r', description: 'Cycle repeat off, track, and context' },
  { keys: 'h', description: 'Like or unlike the current track, or save or remove the current episode' },
  { keys: 'a', description: 'Add the current track to a playlist' },
  { keys: 'Ctrl+R', description: 'Refresh playback' },
];

export const LYRICS_SHORTCUTS: readonly ShortcutHelp[] = [
  { keys: '↑ / ↓', description: 'Scroll lyrics manually' },
  { keys: 'f', description: 'Resume following synced lyrics' },
  { keys: 'Enter', description: 'Retry after an LRCLIB error' },
  { keys: 'Esc', description: 'Return to Player' },
  ...PLAYER_SHORTCUTS.filter((shortcut) => shortcut.keys !== 'a'),
];

export const SEARCH_SHORTCUTS: readonly ShortcutHelp[] = [
  { keys: 'Type', description: 'Edit the query' },
  { keys: 'Enter', description: 'Search, play the selected result, or open a podcast or audiobook' },
  { keys: 'a', description: 'Add the selected track to a playlist' },
  { keys: 'h', description: 'Like, save, or follow the selected result, or undo it' },
  { keys: '↑ / ↓', description: 'Select a result' },
  { keys: 'Tab / ← / →', description: 'Change category' },
  { keys: 'Esc', description: 'Cancel and return to Player' },
];

export const QUEUE_SHORTCUTS: readonly ShortcutHelp[] = [
  { keys: 'a', description: 'Search for a track to add' },
  { keys: 'r / Ctrl+R', description: 'Refresh the queue' },
  { keys: '↑ / ↓', description: 'Select an add-search result' },
  { keys: 'Enter', description: 'Search or add the selected track' },
  { keys: 'Esc', description: 'Cancel add flow or return to Player' },
];

export const DEVICE_SHORTCUTS: readonly ShortcutHelp[] = [
  { keys: '↑ / ↓', description: 'Select a Spotify Connect device' },
  { keys: 'Enter', description: 'Transfer playback, and start what was waiting for a device; or retry' },
  { keys: 's', description: 'Set or clear the selected default device' },
  { keys: 'i', description: 'Show or hide device IDs' },
  { keys: 'r / Ctrl+R', description: 'Refresh devices' },
  { keys: 'o', description: 'Open Spotify locally and refresh devices' },
  { keys: 'Esc', description: 'Return to Player' },
];

export const LIBRARY_SHORTCUTS: readonly ShortcutHelp[] = [
  { keys: '/', description: 'Filter tracks in a playlist by title or artist' },
  { keys: 'Ctrl+R', description: 'Retry playlist filter loading' },
  { keys: 'Tab / ← / →', description: 'Switch Library categories' },
  { keys: '↑ / ↓', description: 'Select an item' },
  { keys: 'Enter', description: 'Open a playlist, podcast, or audiobook, or play a track, album, artist, or episode' },
  { keys: 'h', description: 'Like, save, or follow the selected item, or undo it (not your own playlists)' },
  { keys: 'e', description: 'Edit an owned playlist' },
  { keys: 'u', description: 'Put back the last removed track in its playlist (one copy, even if removal took several)' },
  { keys: 'n / d / v', description: 'In the edit menu: rename, change the description, or toggle visibility' },
  { keys: 'm / r', description: 'In the edit menu: move or remove the selected track' },
  { keys: 'y', description: 'Confirm a visibility change or track removal' },
  { keys: 't', description: 'Cycle Top items: ~4 weeks, ~6 months, ~1 year' },
  { keys: 'n / p', description: 'Load next page or reuse previous page' },
  { keys: 'Esc', description: 'Go back one level' },
];

export const PLAYLIST_PICKER_SHORTCUTS: readonly ShortcutHelp[] = [
  { keys: '↑ / ↓', description: 'Select a playlist' },
  { keys: 'Enter', description: 'Add the track to the selected playlist' },
  { keys: 'n / p', description: 'Load next page or reuse previous page' },
  { keys: 'r', description: 'Retry after a loading error' },
  { keys: 'Esc', description: 'Cancel and go back' },
];

export const HELP_SHORTCUTS: readonly ShortcutHelp[] = [
  { keys: '↑ / ↓', description: 'Scroll this list' },
  { keys: 'PgUp / PgDn', description: 'Scroll this list' },
  { keys: 'Home / End', description: 'Jump to the top or bottom' },
];

export const GLOBAL_SHORTCUTS: readonly ShortcutHelp[] = [
  { keys: 'Esc', description: 'Back, or exit from Player' },
  { keys: 'x', description: 'Exit spoti from Player or Help' },
  { keys: 'Ctrl+X', description: 'Exit spoti from any other screen' },
  { keys: 'Ctrl+C', description: 'Exit spoti' },
];

export function getNavigationScreen(input: string): TuiScreen | undefined {
  return NAVIGATION_ITEMS.find((item) => item.key === input)?.screen;
}
