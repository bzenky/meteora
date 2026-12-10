import type { AppDependencies } from './app.js';
import { resolveRedirectUri } from './auth/config.js';
import { parseConfigValue } from './storage/config.js';
import {
  formatAwaitingAuthorization,
  formatEnvironmentClientIdWarning,
  formatLoginNextSteps,
  formatSetupGuide,
  SPOTIFY_DASHBOARD_URL,
} from './ui/onboarding.js';
import { promptSpotifyClientId } from './ui/prompts.js';
import { ClientIdRequiredError, ConfigurationError } from './utils/errors.js';
import { sanitizeOneLineText } from './utils/text.js';

export interface LoginOptions {
  showNextSteps?: boolean;
}

export function createLoginFlow(dependencies: AppDependencies) {
  const requestClientId = dependencies.requestSpotifyClientId ?? promptSpotifyClientId;
  const environment = dependencies.environment ?? process.env;
  const redirectUri = resolveRedirectUri(environment);
  const isInteractive =
    dependencies.isInteractive ?? Boolean(process.stdin.isTTY && process.stdout.isTTY);
  const { output } = dependencies;

  const saveClientId = async (providedClientId?: string): Promise<void> => {
    if (providedClientId === undefined) output.log(formatSetupGuide(redirectUri));
    const openExternal = dependencies.openExternal;
    const clientId =
      providedClientId ??
      (await requestClientId(
        isInteractive && openExternal
          ? {
              openDashboard: () =>
                openExternal(SPOTIFY_DASHBOARD_URL).then(
                  () => undefined,
                  () => undefined,
                ),
            }
          : {},
      ));
    if (!clientId) {
      throw new ConfigurationError(
        'A Spotify client ID is required.\n\nRun: meteora setup <client-id>',
      );
    }
    const validatedClientId = parseConfigValue('spotifyClientId', clientId);
    await dependencies.config.set('spotifyClientId', validatedClientId);
    output.log('✓ Spotify client ID saved.');
    if (environment.SPOTIFY_CLIENT_ID?.trim()) output.log(formatEnvironmentClientIdWarning());
  };

  const login = async (options: LoginOptions = {}): Promise<void> => {
    const user = await dependencies.auth.login({
      onAwaitingAuthorization: (url) => output.log(formatAwaitingAuthorization(url)),
    });
    output.log(`✓ Logged in as ${sanitizeOneLineText(user.displayName)}`);
    if (options.showNextSteps === false) return;
    const devices = await dependencies.device.getDevices().catch(() => null);
    output.log(`\n${formatLoginNextSteps(devices)}`);
  };

  const loginOrSetup = async (options: LoginOptions = {}): Promise<void> => {
    try {
      await login(options);
    } catch (error) {
      if (!(error instanceof ClientIdRequiredError) || !isInteractive) throw error;
      output.log('meteora is not connected to a Spotify app yet.\n');
      await saveClientId();
      output.log('');
      await login(options);
    }
  };

  return { isInteractive, saveClientId, login, loginOrSetup };
}
