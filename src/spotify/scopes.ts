export const LEGACY_SPOTIFY_SCOPES = [
  'user-read-playback-state',
  'user-modify-playback-state',
] as const;

export const SPOTIFY_SCOPES = [
  ...LEGACY_SPOTIFY_SCOPES,
  'playlist-read-private',
  'playlist-modify-public',
  'playlist-modify-private',
  'user-library-read',
  'user-library-modify',
  'user-read-recently-played',
  'user-top-read',
  'user-follow-read',
  'user-follow-modify',
  'user-read-playback-position',
] as const;
