import { defaultTerminalInfo, TerminalInfoContext } from 'ink-picture';
import { render } from 'ink-testing-library';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { CurrentPlayback } from '../src/services/models.js';
import { TuiApp, type TuiServices } from '../src/tui/app.js';

// A 1×1 PNG, so the real ink-picture component lays out the artwork without a network request.
const PIXEL = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';

const playback: CurrentPlayback = {
  kind: 'track',
  isPlaying: true,
  progressMs: 74_000,
  deviceName: 'Desk Speaker',
  volumePercent: 60,
  shuffleState: false,
  repeatMode: 'off',
  track: {
    id: 't', uri: 'spotify:track:t', name: 'Be Quiet and Drive', artists: ['Deftones'],
    album: 'Around the Fur', imageUrl: PIXEL, durationMs: 299_000,
  },
};

function services(): TuiServices {
  const resolved = () => vi.fn().mockResolvedValue(undefined);
  const anyService = () => new Proxy({}, { get: () => resolved() });
  return {
    player: {
      getCurrentPlayback: vi.fn().mockResolvedValue(playback),
      pause: resolved(), resume: resolved(), next: resolved(), previous: resolved(), seek: resolved(),
      setVolume: resolved(), setShuffle: resolved(), setRepeat: resolved(),
      playContext: resolved(), playTrack: resolved(), playEpisode: resolved(),
    },
    library: { isSaved: vi.fn().mockResolvedValue(false), saveItem: resolved(), removeItem: resolved() },
    config: { read: vi.fn().mockResolvedValue({}), set: resolved(), resetKey: resolved() },
    search: anyService(), queue: anyService(), device: anyService(), playlists: anyService(),
    auth: anyService(), recent: anyService(), catalog: anyService(),
  } as unknown as TuiServices;
}

describe('Player artwork layout', () => {
  // Cells 9×23 px give a 7-row cover, as in Windows Terminal; shorter windows must tighten the spacing.
  // The Player adds the time since the last fetch to the progress each second. Stop the clock so a slow
  // runner still shows 1:14. Fake timers would not do: vi.waitFor advances them while it polls.
  beforeEach(() => {
    vi.spyOn(Date, 'now').mockReturnValue(1_000_000);
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it.each([30, 22, 19, 18, 17])('keeps every Player line on its own row in a 92 x %s terminal', async (rows) => {
    const view = render(
      <TerminalInfoContext.Provider value={{ ...defaultTerminalInfo, supportsKittyGraphics: true, cellWidth: 9, cellHeight: 23 }}>
        <TuiApp {...services()} terminalSize={{ columns: 92, rows }} refreshIntervalMs={60_000} />
      </TerminalInfoContext.Provider>,
    );
    // ink-picture writes its own escape sequences to stdout, so read the last full Ink frame.
    const screen = () => view.frames.filter((frame) => frame.startsWith('╭')).at(-1) ?? '';
    try {
      await vi.waitFor(() => expect(screen()).toContain('Not liked'));
      const lines = screen().split('\n');
      expect(lines.length).toBeLessThanOrEqual(rows);
      for (const text of ['Be Quiet and Drive', 'Deftones', 'Around the Fur', 'Volume: 60%', 'Desk Speaker', '1:14', 'Not liked']) {
        expect(lines.filter((line) => line.includes(text))).toHaveLength(1);
      }
      expect(lines.find((line) => line.includes('Desk Speaker'))).not.toContain('Shuffle');
      expect(lines.find((line) => line.includes('1:14'))).not.toContain('Not liked');
      expect(screen()).toContain('[x/Esc] Exit');
    } finally {
      view.unmount();
    }
  });
});
