import { createServer } from 'node:net';

import { describe, expect, it, vi } from 'vitest';

import { isCallbackPortFree } from '../src/auth/callback.js';
import { formatDoctorChecks, runDoctorChecks, type DoctorContext } from '../src/doctor.js';
import { DEFAULT_CONFIG } from '../src/storage/config.js';
import { plainOutputStyles } from '../src/ui/output.js';
import { AppError } from '../src/utils/errors.js';

const CLIENT_ID = '0123456789abcdef0123456789abcdef';

function context(overrides: Partial<DoctorContext> = {}): DoctorContext {
  return {
    auth: {
      getCredentialStatus: vi.fn().mockResolvedValue({ state: 'ok' }),
      getCurrentUser: vi.fn().mockResolvedValue({ id: 'u', displayName: 'Bruno' }),
    },
    device: {
      getDevices: vi.fn().mockResolvedValue([{ name: 'Desk' }]),
    } as unknown as DoctorContext['device'],
    config: { read: vi.fn().mockResolvedValue({ ...DEFAULT_CONFIG, spotifyClientId: CLIENT_ID }) },
    environment: {},
    version: '1.15.0',
    nodeVersion: '22.11.0',
    isCallbackPortFree: vi.fn().mockResolvedValue(true),
    ...overrides,
  };
}

const summary = (checks: Awaited<ReturnType<typeof runDoctorChecks>>) =>
  checks.map((check) => `${check.status} ${check.label}`);

describe('meteora doctor', () => {
  it('reports a healthy setup', async () => {
    const checks = await runDoctorChecks(context());

    expect(summary(checks)).toEqual([
      'ok meteora',
      'ok Client ID',
      'ok Redirect URI',
      'ok Callback port',
      'ok Login',
      'ok Spotify account',
      'ok Devices',
    ]);
    expect(formatDoctorChecks(checks, plainOutputStyles)).toBe(
      [
        '✓ meteora         1.15.0 on Node 22.11.0',
        '✓ Client ID       saved (0123…cdef)',
        '✓ Redirect URI    http://127.0.0.1:43821/callback',
        '                  It must be registered exactly like this in your Spotify app.',
        '✓ Callback port   free for meteora login',
        '✓ Login           saved credentials have every permission',
        '✓ Spotify account Bruno',
        '✓ Devices         Desk',
      ].join('\n'),
    );
  });

  it('stops at the first failure that blocks later checks', async () => {
    const loggedOut = await runDoctorChecks(
      context({
        auth: {
          getCredentialStatus: vi.fn().mockResolvedValue({ state: 'logged-out' }),
          getCurrentUser: vi.fn(),
        },
      }),
    );
    expect(summary(loggedOut).at(-1)).toBe('fail Login');
    expect(loggedOut.at(-1)?.fix).toBe('Run: meteora login');

    const missing = await runDoctorChecks(
      context({
        auth: {
          getCredentialStatus: vi
            .fn()
            .mockResolvedValue({ state: 'missing-scopes', missingScopes: ['user-follow-read'] }),
          getCurrentUser: vi.fn(),
        },
      }),
    );
    expect(missing.at(-1)).toMatchObject({
      status: 'fail',
      detail: 'missing permissions: user-follow-read',
    });
  });

  it('shows the Spotify explanation when the account is refused', async () => {
    const checks = await runDoctorChecks(
      context({
        auth: {
          getCredentialStatus: vi.fn().mockResolvedValue({ state: 'ok' }),
          getCurrentUser: vi
            .fn()
            .mockRejectedValue(new AppError('Spotify requires the owner of your developer app to have Premium.')),
        },
      }),
    );
    expect(checks.at(-1)).toMatchObject({
      label: 'Spotify account',
      status: 'fail',
      detail: 'Spotify requires the owner of your developer app to have Premium.',
    });
  });

  it('warns about an overriding environment client ID, a busy port, and no devices', async () => {
    const checks = await runDoctorChecks(
      context({
        environment: { SPOTIFY_CLIENT_ID: 'fedcba9876543210fedcba9876543210' },
        isCallbackPortFree: vi.fn().mockResolvedValue(false),
        device: { getDevices: vi.fn().mockResolvedValue([]) } as unknown as DoctorContext['device'],
      }),
    );
    expect(summary(checks)).toEqual([
      'ok meteora',
      'warn Client ID',
      'ok Redirect URI',
      'warn Callback port',
      'ok Login',
      'ok Spotify account',
      'warn Devices',
    ]);
    expect(checks[1]?.detail).toBe('from SPOTIFY_CLIENT_ID (fedc…3210)');
  });

  it('fails a missing or malformed client ID and an invalid redirect URI', async () => {
    const noClient = await runDoctorChecks(
      context({ config: { read: vi.fn().mockResolvedValue({ ...DEFAULT_CONFIG }) } }),
    );
    expect(noClient[1]).toMatchObject({ status: 'fail', fix: 'Run: meteora setup' });

    const malformed = await runDoctorChecks(context({ environment: { SPOTIFY_CLIENT_ID: 'abc123' } }));
    expect(malformed[1]?.status).toBe('fail');

    const badRedirect = await runDoctorChecks(
      context({ environment: { SPOTIFY_REDIRECT_URI: 'http://localhost:43821/callback' } }),
    );
    expect(summary(badRedirect).at(-1)).toBe('fail Redirect URI');
  });

  it('keeps checking when the config or credentials file cannot be read', async () => {
    const checks = await runDoctorChecks(
      context({
        config: { read: vi.fn().mockRejectedValue(new Error('Application configuration is not valid JSON.')) },
        auth: {
          getCredentialStatus: vi
            .fn()
            .mockRejectedValue(new Error('Stored Spotify credentials are not valid JSON.')),
          getCurrentUser: vi.fn(),
        },
      }),
    );

    expect(summary(checks)).toEqual([
      'ok meteora',
      'fail Client ID',
      'ok Redirect URI',
      'ok Callback port',
      'fail Login',
    ]);
    expect(checks[1]?.detail).toBe('Application configuration is not valid JSON.');
    expect(checks.at(-1)?.fix).toBe('Run: meteora logout, then: meteora login');
  });

  it('detects whether the callback port is free', async () => {
    const blocker = createServer();
    await new Promise<void>((resolve) => blocker.listen(0, '127.0.0.1', resolve));
    const address = blocker.address();
    if (!address || typeof address === 'string') throw new Error('Expected a TCP address');
    try {
      await expect(isCallbackPortFree(`http://127.0.0.1:${address.port}/callback`)).resolves.toBe(false);
    } finally {
      await new Promise((resolve) => blocker.close(resolve));
    }
    await expect(isCallbackPortFree(`http://127.0.0.1:${address.port}/callback`)).resolves.toBe(true);
  });
});
