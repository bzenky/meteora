import { mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer as createNetServer } from 'node:net';

import { afterEach, describe, expect, it, vi } from 'vitest';

import { requestAuthorizationCode } from '../src/auth/callback.js';
import { loadAuthConfig } from '../src/auth/config.js';
import { createCodeChallenge } from '../src/auth/pkce.js';
import {
  OAuthTokenError,
  SpotifyAuthClient,
  type SpotifyAuthApi,
  type TokenSet,
} from '../src/auth/spotify-auth-client.js';
import { AuthService } from '../src/services/auth.service.js';
import { SPOTIFY_SCOPES } from '../src/spotify/scopes.js';

import {
  FileCredentialStore,
  isTokenExpired,
  type CredentialStore,
  type Credentials,
} from '../src/storage/credentials.js';

const temporaryDirectories: string[] = [];

async function createTemporaryDirectory(): Promise<string> {
  const directory = await mkdtemp(join(tmpdir(), 'meteora-auth-'));
  temporaryDirectories.push(directory);
  return directory;
}

afterEach(async () => {
  await Promise.all(
    temporaryDirectories.splice(0).map((directory) =>
      rm(directory, { recursive: true, force: true }),
    ),
  );
});

describe('authentication configuration', () => {
  it('uses the environment first, then the stored Spotify client ID', () => {
    expect(() => loadAuthConfig({})).toThrow('meteora setup');
    expect(loadAuthConfig({}, 'stored-client').clientId).toBe('stored-client');
    expect(
      loadAuthConfig({ SPOTIFY_CLIENT_ID: 'environment-client' }, 'stored-client').clientId,
    ).toBe('environment-client');
  });
});

describe('PKCE', () => {
  it('creates the RFC 7636 S256 challenge fixture', () => {
    const verifier = 'dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk';
    expect(createCodeChallenge(verifier)).toBe(
      'E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM',
    );
  });
});

describe('Spotify authentication API', () => {
  it('backs off and retries token requests after a 429 response', async () => {
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        Response.json(
          { error: 'rate_limited' },
          { status: 429, headers: { 'retry-after': '1' } },
        ),
      )
      .mockResolvedValueOnce(
        Response.json({
          access_token: 'access',
          expires_in: 3600,
          scope: 'user-read-playback-state user-read-currently-playing',
        }),
      );
    const sleeper = vi.fn().mockResolvedValue(undefined);
    const client = new SpotifyAuthClient(fetcher, sleeper);

    await expect(
      client.refreshAccessToken({ clientId: 'client', refreshToken: 'refresh' }),
    ).resolves.toEqual({
          accessToken: 'access',
          expiresIn: 3600,
          scopes: ['user-read-playback-state', 'user-read-currently-playing'],
        });
    expect(sleeper).toHaveBeenCalledWith(1_000);
  });

  it('reports long token rate limits without blocking', async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(
      Response.json(
        { error: 'rate_limited' },
        { status: 429, headers: { 'retry-after': '3600' } },
      ),
    );
    const sleeper = vi.fn().mockResolvedValue(undefined);
    const client = new SpotifyAuthClient(fetcher, sleeper);

    await expect(
      client.refreshAccessToken({ clientId: 'client', refreshToken: 'refresh' }),
    ).rejects.toThrow('Spotify rate limit reached. Try again in 1 hour.');
    expect(fetcher).toHaveBeenCalledOnce();
    expect(sleeper).not.toHaveBeenCalled();
  });
});

describe('Spotify profile errors', () => {
  it('explains when the app owner lacks Premium during login', async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(
      Response.json(
        { error: { status: 403, message: 'Active premium subscription required for the owner of the app' } },
        { status: 403 },
      ),
    );

    await expect(new SpotifyAuthClient(fetcher).getCurrentUser('token')).rejects.toThrow(
      'Spotify requires the owner of your developer app to have an active Premium subscription.',
    );
  });
});

describe('OAuth callback', () => {
  it('ignores a mismatched state and continues waiting for the valid callback', async () => {
    const port = await getAvailablePort();
    const redirectUri = `http://127.0.0.1:${port}/callback`;
    const authorization = requestAuthorizationCode(
      'https://accounts.spotify.com/authorize',
      redirectUri,
      'expected-state',
      {
        timeoutMs: 2_000,
        openBrowser: async () => {
          const wrong = await fetch(`${redirectUri}?state=wrong&code=wrong-code`);
          expect(wrong.status).toBe(400);
          const valid = await fetch(`${redirectUri}?state=expected-state&code=valid-code`);
          expect(valid.status).toBe(200);
        },
      },
    );

    await expect(authorization).resolves.toBe('valid-code');
  });

  it('serves an HTML confirmation page and announces when it is ready', async () => {
    const port = await getAvailablePort();
    const redirectUri = `http://127.0.0.1:${port}/callback`;
    const onListening = vi.fn();
    let callbackResponse: Promise<Response> | undefined;
    const authorization = requestAuthorizationCode('https://example.test', redirectUri, 'state', {
      timeoutMs: 2_000,
      onListening,
      openBrowser: async () => {
        expect(onListening).toHaveBeenCalledOnce();
        callbackResponse = fetch(`${redirectUri}?state=state&code=code`);
        await callbackResponse;
      },
    });

    await expect(authorization).resolves.toBe('code');
    const response = await callbackResponse!;
    expect(response.headers.get('content-type')).toBe('text/html; charset=utf-8');
    const page = await response.text();
    expect(page).toContain('meteora is connected');
  });

  it('keeps waiting when the browser cannot be opened', async () => {
    const port = await getAvailablePort();
    const redirectUri = `http://127.0.0.1:${port}/callback`;
    const authorization = requestAuthorizationCode('https://example.test', redirectUri, 'state', {
      timeoutMs: 2_000,
      onListening: () => {
        setTimeout(() => void fetch(`${redirectUri}?state=state&code=manual-code`), 50);
      },
      openBrowser: () => Promise.reject(new Error('no browser available')),
    });

    await expect(authorization).resolves.toBe('manual-code');
  });

  it('explains the redirect URI when authorization times out', async () => {
    const port = await getAvailablePort();
    const redirectUri = `http://127.0.0.1:${port}/callback`;
    const authorization = requestAuthorizationCode('https://example.test', redirectUri, 'state', {
      timeoutMs: 50,
      openBrowser: async () => undefined,
    });

    await expect(authorization).rejects.toThrow(
      `Invalid redirect URI", add this exact\nRedirect URI in your app settings at https://developer.spotify.com/dashboard:\n  ${redirectUri}`,
    );
    await expect(authorization).rejects.toThrow(`ssh -L ${port}:127.0.0.1:${port} <host>`);
  });

  it('explains how to recover when the callback port is already in use', async () => {
    const blocker = createNetServer();
    await new Promise<void>((resolve) => blocker.listen(0, '127.0.0.1', resolve));
    const address = blocker.address();
    if (!address || typeof address === 'string') throw new Error('Expected a TCP address');
    try {
      const authorization = requestAuthorizationCode(
        'https://example.test',
        `http://127.0.0.1:${address.port}/callback`,
        'state',
        { timeoutMs: 2_000, openBrowser: async () => undefined },
      );
      await expect(authorization).rejects.toThrow(
        `port ${address.port} on 127.0.0.1 is already in use`,
      );
    } finally {
      await new Promise((resolve) => blocker.close(resolve));
    }
  });
});

describe('token expiry', () => {
  it('uses a 60-second safety buffer', () => {
    const now = 1_000_000;
    expect(isTokenExpired({ expiresAt: now + 60_001 }, now)).toBe(false);
    expect(isTokenExpired({ expiresAt: now + 60_000 }, now)).toBe(true);
    expect(isTokenExpired({ expiresAt: now - 1 }, now)).toBe(true);
  });
});

describe('FileCredentialStore', () => {
  it('treats a missing file as unauthenticated and deletes idempotently', async () => {
    const store = new FileCredentialStore({
      directory: await createTemporaryDirectory(),
    });

    expect(await store.read()).toBeNull();
    await store.delete();
    await store.delete();
  });


  it('round-trips validated credentials with private file permissions', async () => {
    const store = new FileCredentialStore({
      directory: await createTemporaryDirectory(),
    });
    const credentials: Credentials = {
      accessToken: 'access',
      refreshToken: 'refresh',
      expiresAt: 123_456,
    };

    await store.write(credentials);

    expect(await store.read()).toEqual(credentials);
    if (process.platform !== 'win32') {
      expect((await stat(store.path)).mode & 0o777).toBe(0o600);
    }
  });

  it('rejects malformed stored credentials', async () => {
    const directory = await createTemporaryDirectory();
    const store = new FileCredentialStore({ directory });
    await writeFile(join(directory, 'credentials.json'), '{"accessToken": 1}');

    await expect(store.read()).rejects.toThrow('invalid format');
  });

  it('atomically replaces previous credentials without leaving temp files as the target', async () => {
    const directory = await createTemporaryDirectory();
    const store = new FileCredentialStore({ directory });
    await store.write({ accessToken: 'old', refreshToken: 'refresh', expiresAt: 1 });
    await store.write({ accessToken: 'new', refreshToken: 'refresh', expiresAt: 2 });

    expect(JSON.parse(await readFile(store.path, 'utf8'))).toEqual({
      accessToken: 'new',
      refreshToken: 'refresh',
      expiresAt: 2,
    });
  });
});

describe('AuthService login', () => {
  it('does not replace existing credentials until the new account is verified', async () => {
    const existing: Credentials = {
      accessToken: 'existing-access',
      refreshToken: 'existing-refresh',
      expiresAt: 999_999,
    };
    const store = new MemoryCredentialStore(existing);
    const api: SpotifyAuthApi = {
      exchangeCode: vi.fn().mockResolvedValue({
        accessToken: 'new-access',
        refreshToken: 'new-refresh',
        expiresIn: 3600,
      }),
      refreshAccessToken: vi.fn(),
      getCurrentUser: vi.fn().mockRejectedValue(new Error('profile unavailable')),
    };
    const service = new AuthService({
      credentialStore: store,
      spotifyAuthApi: api,
      loadConfig: () => ({
        clientId: 'client-id',
        redirectUri: 'http://127.0.0.1:43821/callback',
      }),
      requestAuthorizationCode: async () => 'authorization-code',
      createPkcePair: () => ({ verifier: 'verifier', challenge: 'challenge' }),
      createState: () => 'state',
    });

    await expect(service.login()).rejects.toThrow('profile unavailable');
    expect(store.credentials).toEqual(existing);
  });
});

describe('AuthService refresh', () => {
  it('caches credentials in memory for repeated requests in one process', async () => {
    const credentials: Credentials = {
      accessToken: 'access',
      refreshToken: 'refresh',
      expiresAt: 999_999,
      scopes: [...SPOTIFY_SCOPES],
    };
    const store: CredentialStore = {
      read: vi.fn().mockResolvedValue(credentials),
      write: vi.fn(),
      delete: vi.fn(),
    };
    const service = new AuthService({ credentialStore: store, now: () => 100_000 });

    await expect(Promise.all([service.getAccessToken(), service.getAccessToken()])).resolves.toEqual([
      'access',
      'access',
    ]);
    await expect(service.isAuthenticated()).resolves.toBe(true);
    expect(store.read).toHaveBeenCalledOnce();
  });

  it('reuses a token refreshed by another request instead of refreshing it again', async () => {
    const store = new MemoryCredentialStore({
      accessToken: 'fresh',
      refreshToken: 'refresh',
      expiresAt: 999_999,
      scopes: [...SPOTIFY_SCOPES],
    });
    const refreshAccessToken = vi.fn();
    const service = new AuthService({
      credentialStore: store,
      spotifyAuthApi: {
        exchangeCode: vi.fn(),
        refreshAccessToken,
        getCurrentUser: vi.fn(),
      },
      now: () => 100_000,
    });

    await expect(service.forceRefreshAccessToken('stale')).resolves.toBe('fresh');
    expect(refreshAccessToken).not.toHaveBeenCalled();
  });

  it('requires login again when stored credentials lack a newly required scope', async () => {
    const store = new MemoryCredentialStore({
      accessToken: 'access',
      refreshToken: 'refresh',
      expiresAt: 999_999,
    });
    const service = new AuthService({ credentialStore: store, now: () => 100_000 });

    await expect(service.getAccessToken()).rejects.toThrow('playlist-read-private');
  });

  it('asks for meteora login again when stored credentials predate the follow permissions', async () => {
    const store = new MemoryCredentialStore({
      accessToken: 'access',
      refreshToken: 'refresh',
      expiresAt: 999_999,
      scopes: SPOTIFY_SCOPES.filter((scope) => !scope.startsWith('user-follow-')),
    });
    const service = new AuthService({ credentialStore: store, now: () => 100_000 });

    await expect(service.getAccessToken()).rejects.toThrow(
      'meteora needs new Spotify permissions (user-follow-read, user-follow-modify).\n\nRun: meteora login',
    );
  });

  it('deduplicates concurrent refresh and preserves an omitted refresh token', async () => {
    const credentials: Credentials = {
      accessToken: 'expired',
      refreshToken: 'keep-me',
      expiresAt: 1,
      scopes: [...SPOTIFY_SCOPES],
    };
    const store = new MemoryCredentialStore(credentials);
    let releaseRefresh: ((token: TokenSet) => void) | undefined;
    const refreshAccessToken = vi.fn(
      () =>
        new Promise<TokenSet>((resolve) => {
          releaseRefresh = resolve;
        }),
    );
    const api: SpotifyAuthApi = {
      exchangeCode: vi.fn(),
      refreshAccessToken,
      getCurrentUser: vi.fn(),
    };
    const service = new AuthService({
      credentialStore: store,
      spotifyAuthApi: api,
      loadConfig: () => ({
        clientId: 'client-id',
        redirectUri: 'http://127.0.0.1:43821/callback',
      }),
      now: () => 100_000,
    });

    const first = service.getAccessToken();
    const second = service.getAccessToken();
    await vi.waitFor(() => expect(refreshAccessToken).toHaveBeenCalledTimes(1));
    releaseRefresh?.({ accessToken: 'fresh', expiresIn: 3600 });

    await expect(Promise.all([first, second])).resolves.toEqual(['fresh', 'fresh']);
    expect(store.credentials).toEqual({
      accessToken: 'fresh',
      refreshToken: 'keep-me',
      expiresAt: 3_700_000,
      scopes: [...SPOTIFY_SCOPES],
    });
  });

  it('clears expired refresh credentials and asks the user to log in again', async () => {
    const store = new MemoryCredentialStore({
      accessToken: 'expired',
      refreshToken: 'expired-refresh',
      expiresAt: 1,
      scopes: [...SPOTIFY_SCOPES],
    });
    const api: SpotifyAuthApi = {
      exchangeCode: vi.fn(),
      refreshAccessToken: vi
        .fn()
        .mockRejectedValue(new OAuthTokenError('invalid_grant', 'Refresh token revoked')),
      getCurrentUser: vi.fn(),
    };
    const service = new AuthService({
      credentialStore: store,
      spotifyAuthApi: api,
      loadConfig: () => ({
        clientId: 'client-id',
        redirectUri: 'http://127.0.0.1:43821/callback',
      }),
      now: () => 100_000,
    });

    await expect(service.getAccessToken()).rejects.toThrow('Run: meteora login');
    expect(store.credentials).toBeNull();
  });
});

async function getAvailablePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const server = createNetServer();
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      if (!address || typeof address === 'string') {
        server.close();
        reject(new Error('Unable to allocate a test port.'));
        return;
      }
      server.close((error?: Error) => {
        if (error) reject(error);
        else resolve(address.port);
      });
    });
  });
}

class MemoryCredentialStore implements CredentialStore {
  constructor(public credentials: Credentials | null) {}

  async read(): Promise<Credentials | null> {
    return this.credentials;
  }

  async write(credentials: Credentials): Promise<void> {
    this.credentials = credentials;
  }

  async delete(): Promise<void> {
    this.credentials = null;
  }
}
