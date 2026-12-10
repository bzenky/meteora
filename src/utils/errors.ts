export class AppError extends Error {
  constructor(
    message: string,
    public readonly exitCode = 1,
  ) {
    super(message);
    this.name = new.target.name;
  }
}

export class ConfigurationError extends AppError {}

export class ClientIdRequiredError extends ConfigurationError {
  constructor() {
    super(
      'A Spotify client ID is required.\n\nRun: meteora setup\nOr set SPOTIFY_CLIENT_ID in your environment.',
    );
  }
}

export class AuthenticationRequiredError extends AppError {
  constructor(message = 'You are not logged in.\n\nRun: meteora login') {
    super(message);
  }
}

export class AuthorizationDeniedError extends AppError {}

export class NoActiveDeviceError extends AppError {
  constructor() {
    super(
      'No active Spotify device found.\n\nOpen Spotify on one of your devices and try again.',
    );
  }
}

/** Several devices are available but none is active, so the listener has to pick one. */
export class DeviceChoiceRequiredError extends AppError {
  constructor() {
    super(
      'Multiple Spotify devices are available, but none is active.\n\nRun: meteora device\nThen select one with: meteora device <number>',
    );
  }
}

/**
 * Spotify accepted an episode but the device never started it. Spotify's
 * desktop app does this with video podcasts until the listener has played
 * something in the app since it was opened (observed 2026-12-02).
 */
export class EpisodeNotStartedError extends AppError {
  constructor(deviceName: string | undefined) {
    super(
      `Spotify on ${deviceName || 'this device'} did not start this video podcast. It starts video podcasts for other apps only after you have played something in the Spotify app yourself since opening it. Play any song or podcast there, then try again.`,
    );
  }
}

/** True when a command failed only because no Spotify device is active. */
export function needsActiveDevice(error: unknown): boolean {
  return error instanceof NoActiveDeviceError || error instanceof DeviceChoiceRequiredError;
}

export class PremiumRequiredError extends AppError {
  constructor() {
    super('Spotify Premium is required for playback control.');
  }
}

export class RateLimitedError extends AppError {
  constructor(public readonly retryAfterSeconds: number) {
    super(`Spotify rate limit reached. Try again in ${formatRetryDuration(retryAfterSeconds)}.`);
  }
}

export class DevelopmentQuotaExceededError extends RateLimitedError {
  readonly reason = 'QUOTA_EXCEEDED';

  constructor(retryAfterSeconds: number) {
    super(retryAfterSeconds);
    this.message = `Spotify development quota exceeded. Try again in ${formatRetryDuration(retryAfterSeconds)}.`;
  }
}

function formatRetryDuration(seconds: number): string {
  if (seconds < 60) return `${seconds} ${seconds === 1 ? 'second' : 'seconds'}`;

  const totalMinutes = Math.ceil(seconds / 60);
  if (totalMinutes < 60) {
    return `${totalMinutes} ${totalMinutes === 1 ? 'minute' : 'minutes'}`;
  }

  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  const hoursText = `${hours} ${hours === 1 ? 'hour' : 'hours'}`;
  return minutes === 0
    ? hoursText
    : `${hoursText} ${minutes} ${minutes === 1 ? 'minute' : 'minutes'}`;
}

export class SpotifyApiError extends AppError {
  constructor(
    message: string,
    public readonly status: number,
  ) {
    super(message);
  }
}

export function toError(value: unknown): Error {
  return value instanceof Error ? value : new Error(String(value));
}
