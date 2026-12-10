import { resolveRedirectUri, validateRedirectUri } from './auth/config.js';
import type { AuthService } from './services/auth.service.js';
import type { DeviceService } from './services/device.service.js';
import type { ConfigStore } from './storage/config.js';
import type { OutputStyles } from './ui/output.js';
import { toError } from './utils/errors.js';
import { sanitizeOneLineText } from './utils/text.js';

export type CheckStatus = 'ok' | 'warn' | 'fail';

export interface DoctorCheck {
  label: string;
  status: CheckStatus;
  detail: string;
  fix?: string;
}

export interface DoctorContext {
  auth: Pick<AuthService, 'getCredentialStatus' | 'getCurrentUser'>;
  device: Pick<DeviceService, 'getDevices'>;
  config: Pick<ConfigStore, 'read'>;
  environment: NodeJS.ProcessEnv;
  version: string;
  nodeVersion: string;
  isCallbackPortFree: (redirectUri: string) => Promise<boolean>;
}

const CLIENT_ID_PATTERN = /^[0-9a-f]{32}$/i;

export async function runDoctorChecks(context: DoctorContext): Promise<DoctorCheck[]> {
  const checks: DoctorCheck[] = [
    { label: 'meteora', status: 'ok', detail: `${context.version} on Node ${context.nodeVersion}` },
  ];
  try {
    checks.push(checkClientId(context.environment, (await context.config.read()).spotifyClientId));
  } catch (error) {
    checks.push({
      label: 'Client ID',
      status: 'fail',
      detail: toError(error).message,
      fix: 'Run meteora config path to find the file, then fix or delete it and run: meteora setup',
    });
  }

  const redirectUri = resolveRedirectUri(context.environment);
  try {
    validateRedirectUri(redirectUri);
  } catch (error) {
    checks.push({ label: 'Redirect URI', status: 'fail', detail: redirectUri, fix: toError(error).message });
    return checks;
  }
  checks.push({
    label: 'Redirect URI',
    status: 'ok',
    detail: redirectUri,
    fix: 'It must be registered exactly like this in your Spotify app.',
  });
  checks.push(
    (await context.isCallbackPortFree(redirectUri))
      ? { label: 'Callback port', status: 'ok', detail: 'free for meteora login' }
      : {
          label: 'Callback port',
          status: 'warn',
          detail: 'in use by another program',
          fix: 'Close any other meteora login, or set SPOTIFY_REDIRECT_URI to another registered port.',
        },
  );

  let credentials: Awaited<ReturnType<DoctorContext['auth']['getCredentialStatus']>>;
  try {
    credentials = await context.auth.getCredentialStatus();
  } catch (error) {
    checks.push({
      label: 'Login',
      status: 'fail',
      detail: toError(error).message,
      fix: 'Run: meteora logout, then: meteora login',
    });
    return checks;
  }
  if (credentials.state === 'logged-out') {
    checks.push({ label: 'Login', status: 'fail', detail: 'not logged in', fix: 'Run: meteora login' });
    return checks;
  }
  if (credentials.state === 'missing-scopes') {
    checks.push({
      label: 'Login',
      status: 'fail',
      detail: `missing permissions: ${credentials.missingScopes.join(', ')}`,
      fix: 'Run: meteora login',
    });
    return checks;
  }
  checks.push({ label: 'Login', status: 'ok', detail: 'saved credentials have every permission' });

  try {
    const user = await context.auth.getCurrentUser();
    checks.push({ label: 'Spotify account', status: 'ok', detail: sanitizeOneLineText(user.displayName) });
  } catch (error) {
    checks.push({ label: 'Spotify account', status: 'fail', detail: toError(error).message });
    return checks;
  }

  try {
    const devices = await context.device.getDevices();
    checks.push(
      devices.length === 0
        ? {
            label: 'Devices',
            status: 'warn',
            detail: 'none online',
            fix: 'Open Spotify on a phone or computer, or at https://open.spotify.com.',
          }
        : {
            label: 'Devices',
            status: 'ok',
            detail: devices.map((device) => sanitizeOneLineText(device.name)).join(', '),
          },
    );
  } catch (error) {
    checks.push({ label: 'Devices', status: 'fail', detail: toError(error).message });
  }
  return checks;
}

function checkClientId(environment: NodeJS.ProcessEnv, savedClientId: string | null): DoctorCheck {
  const environmentClientId = environment.SPOTIFY_CLIENT_ID?.trim() || null;
  const clientId = environmentClientId ?? savedClientId;
  if (!clientId) {
    return { label: 'Client ID', status: 'fail', detail: 'not configured', fix: 'Run: meteora setup' };
  }
  const source = environmentClientId ? 'from SPOTIFY_CLIENT_ID' : 'saved';
  const detail = `${source} (${clientId.slice(0, 4)}…${clientId.slice(-4)})`;
  if (!CLIENT_ID_PATTERN.test(clientId)) {
    return {
      label: 'Client ID',
      status: 'fail',
      detail,
      fix: 'A Spotify client ID has 32 hexadecimal characters. Run: meteora setup',
    };
  }
  if (environmentClientId && savedClientId && environmentClientId !== savedClientId) {
    return {
      label: 'Client ID',
      status: 'warn',
      detail,
      fix: 'SPOTIFY_CLIENT_ID overrides your saved client ID. Unset it to use the saved one.',
    };
  }
  return { label: 'Client ID', status: 'ok', detail };
}

const STATUS_MARKS: Record<CheckStatus, string> = { ok: '✓', warn: '!', fail: '✗' };

export function formatDoctorChecks(checks: readonly DoctorCheck[], styles: OutputStyles): string {
  const width = Math.max(...checks.map((check) => check.label.length));
  const indent = ' '.repeat(width + 3);
  return checks
    .map((check) => {
      const detail = check.detail.replace(/\n+/g, `\n${indent}`);
      const line = `${STATUS_MARKS[check.status]} ${styles.heading(check.label.padEnd(width))} ${detail}`;
      return check.fix ? `${line}\n${indent}${styles.metadata(check.fix)}` : line;
    })
    .join('\n');
}
