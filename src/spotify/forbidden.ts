import { AppError, PremiumRequiredError, SpotifyApiError } from '../utils/errors.js';

const DASHBOARD_URL = 'https://developer.spotify.com/dashboard';

interface ForbiddenRule {
  matches(message: string, path: string): boolean;
  toError(message: string): Error;
}

const FORBIDDEN_RULES: readonly ForbiddenRule[] = [
  {
    matches: (message) => /premium subscription required for the owner/i.test(message),
    toError: () =>
      new AppError(
        'Spotify requires the owner of your developer app to have an active Premium subscription.\n\n' +
          'meteora signs in through an app you own, so your account needs Premium.\n' +
          'If you subscribed recently, Spotify can take a few hours to apply it.',
      ),
  },
  {
    matches: (message) => /not be registered|not registered/i.test(message),
    toError: () =>
      new AppError(
        'This Spotify account is not allowed to use your developer app.\n\n' +
          `In ${DASHBOARD_URL}, open your app, go to User Management, and add this account.\n` +
          'A Personal tier app allows you plus up to 5 other users.',
      ),
  },
  {
    matches: (message) => /premium/i.test(message),
    toError: () => new PremiumRequiredError(),
  },
  {
    matches: (message, path) => path === '/me/player/repeat' && /restriction violated/i.test(message),
    toError: () =>
      new AppError(
        'Spotify does not allow this repeat mode for what is playing. Podcasts and audiobooks cannot repeat one episode, or repeat a whole show.',
      ),
  },
  {
    matches: (message, path) => path === '/me/player/previous' && /restriction violated/i.test(message),
    toError: () =>
      new AppError('Spotify does not allow going back from what is playing, such as the first episode of a podcast or a single episode.'),
  },
  {
    matches: (_message, path) => /^\/playlists\/[^/]+\/items$/.test(path),
    toError: (message) =>
      new SpotifyApiError(
        `${message}\n\nSpotify only lets developer apps read and change the tracks of playlists you own or collaborate on.`,
        403,
      ),
  },
];

export function mapForbiddenError(message: string, path: string): Error {
  const rule = FORBIDDEN_RULES.find((candidate) => candidate.matches(message, path));
  return rule ? rule.toError(message) : new SpotifyApiError(message, 403);
}
