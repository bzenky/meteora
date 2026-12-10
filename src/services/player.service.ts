import type { RequestOptions, SpotifyApi } from '../spotify/client.js';
import type { SpotifyPlaybackState } from '../spotify/types.js';
import type { ConfigStore } from '../storage/config.js';
import {
  AppError,
  DeviceChoiceRequiredError,
  EpisodeNotStartedError,
  NoActiveDeviceError,
} from '../utils/errors.js';
import type { DeviceService } from './device.service.js';
import { mapNowPlaying } from './mappers.js';
import { resumePositionMs, type CurrentPlayback, type Episode, type RepeatMode } from './models.js';

/** How long after starting an episode meteora checks that the device really started it. */
export const EPISODE_START_CHECK_MS = 4_000;

const sleep = (milliseconds: number) => new Promise<void>((resolve) => setTimeout(resolve, milliseconds));

export class PlayerService {
  constructor(
    private readonly spotify: SpotifyApi,
    private readonly deviceService?: Pick<DeviceService, 'getControllableDevices'>,
    private readonly config?: Pick<ConfigStore, 'read'>,
    private readonly wait: (milliseconds: number) => Promise<void> = sleep,
  ) {}

  /**
   * Throws EpisodeNotStartedError when a video (or possibly video) podcast
   * episode just started with playEpisode is still at its start position.
   * Audio-only podcasts and audiobook chapters always start, so they cost no request.
   */
  async confirmEpisodeStarted(
    episode: Pick<Episode, 'uri' | 'resumePoint' | 'hasVideo' | 'isAudiobookChapter'>,
    signal?: AbortSignal,
  ): Promise<void> {
    if (episode.hasVideo === false || episode.isAudiobookChapter) return;
    await this.wait(EPISODE_START_CHECK_MS);
    signal?.throwIfAborted();
    const playback = await readPlayerState(this.spotify, signal);
    const item = playback?.item as { uri?: string } | null | undefined;
    if (!playback?.is_playing || item?.uri !== episode.uri) return;
    if ((playback.progress_ms ?? 0) <= resumePositionMs(episode)) {
      throw new EpisodeNotStartedError(playback.device.name);
    }
  }

  async getCurrentPlayback(signal?: AbortSignal): Promise<CurrentPlayback | null> {
    const playback = await readPlayerState(this.spotify, signal);
    const nowPlaying = mapNowPlaying(playback?.item ?? null);
    if (!playback || !nowPlaying) return null;
    return {
      ...nowPlaying,
      isPlaying: playback.is_playing,
      progressMs: playback.progress_ms ?? 0,
      deviceName: playback.device.name,
      shuffleState: playback.shuffle_state,
      ...(isRepeatMode(playback.repeat_state) ? { repeatMode: playback.repeat_state } : {}),
      ...(playback.device.supports_volume && playback.device.volume_percent !== null
        ? { volumePercent: clampVolume(playback.device.volume_percent) }
        : {}),
    };
  }

  async playTrack(
    uri: string,
    signal?: AbortSignal,
    albumUri?: string,
  ): Promise<void> {
    await this.putWithDeviceFallback('/me/player/play', {
      body: albumUri
        ? { context_uri: albumUri, offset: { uri } }
        : { uris: [uri] },
      ...(signal === undefined ? {} : { signal }),
    });
  }

  /**
   * Plays an episode where the listener stopped. Inside its show, so the next
   * episodes follow; alone when the show is unknown, as for search results.
   */
  async playEpisode(
    episode: Pick<Episode, 'uri' | 'showUri' | 'resumePoint'>,
    signal?: AbortSignal,
  ): Promise<void> {
    const positionMs = resumePositionMs(episode);
    await this.putWithDeviceFallback('/me/player/play', {
      body: {
        ...(episode.showUri
          ? { context_uri: episode.showUri, offset: { uri: episode.uri } }
          : { uris: [episode.uri] }),
        ...(positionMs > 0 ? { position_ms: positionMs } : {}),
      },
      ...(signal === undefined ? {} : { signal }),
    });
  }

  /** `position` is the zero-based track to start from; Spotify starts at the first track otherwise. */
  async playContext(contextUri: string, signal?: AbortSignal, position?: number): Promise<void> {
    await this.putWithDeviceFallback('/me/player/play', {
      body:
        position === undefined
          ? { context_uri: contextUri }
          : { context_uri: contextUri, offset: { position } },
      ...(signal === undefined ? {} : { signal }),
    });
  }

  async getShuffleState(): Promise<boolean> {
    const playback = await readPlayerState(this.spotify);
    if (!playback) throw new NoActiveDeviceError();
    if (typeof playback.shuffle_state !== 'boolean') {
      throw new AppError('Spotify did not return the current shuffle state. Try again.');
    }
    return playback.shuffle_state;
  }

  async setShuffle(state: boolean): Promise<void> {
    await this.putWithDeviceFallback('/me/player/shuffle', {
      query: { state },
    });
  }

  async getRepeatState(): Promise<RepeatMode> {
    const playback = await readPlayerState(this.spotify);
    if (!playback) throw new NoActiveDeviceError();
    if (!isRepeatMode(playback.repeat_state)) {
      throw new AppError('Spotify did not return a valid repeat state. Try again.');
    }
    return playback.repeat_state;
  }

  async setRepeat(state: RepeatMode): Promise<void> {
    await this.putWithDeviceFallback('/me/player/repeat', {
      query: { state },
    });
  }

  async pause(): Promise<void> {
    await this.putWithDeviceFallback('/me/player/pause');
  }

  async resume(): Promise<void> {
    await this.putWithDeviceFallback('/me/player/play');
  }

  async next(): Promise<void> {
    await this.postWithDeviceFallback('/me/player/next');
  }

  async previous(): Promise<void> {
    await this.postWithDeviceFallback('/me/player/previous');
  }

  async getVolume(): Promise<number> {
    const playback = await readPlayerState(this.spotify);
    if (!playback) throw new NoActiveDeviceError();
    if (!playback.device.supports_volume || playback.device.volume_percent === null) {
      throw new AppError('The active Spotify device does not support volume control.');
    }
    return clampVolume(playback.device.volume_percent);
  }

  async setVolume(volumePercent: number): Promise<number> {
    const volume = clampVolume(volumePercent);
    await this.putWithDeviceFallback('/me/player/volume', {
      query: { volume_percent: volume },
    });
    return volume;
  }

  async changeVolume(delta: number): Promise<number> {
    return this.setVolume((await this.getVolume()) + delta);
  }

  async seek(positionMs: number): Promise<number> {
    const position = Math.max(0, Math.round(positionMs));
    await this.putWithDeviceFallback('/me/player/seek', {
      query: { position_ms: position },
    });
    return position;
  }

  async changePosition(deltaMs: number): Promise<number> {
    const playback = await readPlayerState(this.spotify);
    if (!playback?.item) {
      throw new AppError('Nothing is currently playing, so there is no position to seek.');
    }
    return this.seek((playback.progress_ms ?? 0) + deltaMs);
  }

  private async putWithDeviceFallback(
    path: string,
    options?: RequestOptions,
  ): Promise<void> {
    await this.requestWithDeviceFallback(
      (requestOptions) => this.spotify.put<void>(path, requestOptions),
      options,
    );
  }

  private async postWithDeviceFallback(
    path: string,
    options?: RequestOptions,
  ): Promise<void> {
    await this.requestWithDeviceFallback(
      (requestOptions) => this.spotify.post<void>(path, requestOptions),
      options,
    );
  }

  private async requestWithDeviceFallback(
    request: (options?: RequestOptions) => Promise<void>,
    options?: RequestOptions,
  ): Promise<void> {
    try {
      await request(options);
      return;
    } catch (error) {
      options?.signal?.throwIfAborted();
      if (!(error instanceof NoActiveDeviceError) || !this.deviceService) throw error;
    }

    const devices =
      options?.signal === undefined
        ? await this.deviceService.getControllableDevices()
        : await this.deviceService.getControllableDevices(options.signal);
    options?.signal?.throwIfAborted();
    const activeDevices = devices.filter((device) => device.isActive);
    let device = activeDevices.length === 1 ? activeDevices[0] : undefined;
    if (!device && this.config) {
      const preference = (await this.config.read()).defaultDevice;
      if (preference) device = findPreferredDevice(devices, preference);
    }
    device ??= devices.length === 1 ? devices[0] : undefined;
    if (!device?.id) {
      if (devices.length > 1) {
        throw new DeviceChoiceRequiredError();
      }
      throw new NoActiveDeviceError();
    }

    await request({
      ...options,
      query: { ...options?.query, device_id: device.id },
    });
  }
}

/**
 * Reads /me/player. Without additional_types=episode, Spotify reports no item
 * while a podcast episode or audiobook chapter plays.
 */
export function readPlayerState(
  spotify: SpotifyApi,
  signal?: AbortSignal,
): Promise<SpotifyPlaybackState | undefined> {
  return spotify.get<SpotifyPlaybackState | undefined>('/me/player', {
    query: { additional_types: 'episode' },
    ...(signal === undefined ? {} : { signal }),
  });
}

function findPreferredDevice(
  devices: Awaited<ReturnType<DeviceService['getControllableDevices']>>,
  preference: string,
) {
  const normalized = preference.trim().toLocaleLowerCase();
  const idMatch = devices.find((device) => device.id?.toLocaleLowerCase() === normalized);
  if (idMatch) return idMatch;
  const nameMatches = devices.filter(
    (device) => device.name.toLocaleLowerCase() === normalized,
  );
  return nameMatches.length === 1 ? nameMatches[0] : undefined;
}

function isRepeatMode(value: string): value is RepeatMode {
  return value === 'off' || value === 'track' || value === 'context';
}

function clampVolume(volume: number): number {
  return Math.min(100, Math.max(0, Math.round(volume)));
}
