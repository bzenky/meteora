import { vi } from 'vitest';

// Tests wait for the TUI to reach a state with vi.waitFor, whose 1 s default is shorter than a slow
// CI runner sometimes needs. A passing wait still returns as soon as its condition holds.
const DEFAULT_WAIT_TIMEOUT_MS = 5_000;
const waitFor = vi.waitFor.bind(vi);
vi.waitFor = ((callback, options) =>
  waitFor(callback, typeof options === 'number' ? options : { timeout: DEFAULT_WAIT_TIMEOUT_MS, ...options })
) as typeof vi.waitFor;
