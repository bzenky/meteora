import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

import * as navigation from '../src/tui/navigation.js';
import type { ShortcutHelp } from '../src/tui/navigation.js';

const KEY_NAMES: Record<string, string> = {
  upArrow: '↑',
  downArrow: '↓',
  leftArrow: '←',
  rightArrow: '→',
  tab: 'Tab',
  return: 'Enter',
  escape: 'Esc',
  pageUp: 'PgUp',
  pageDown: 'PgDn',
  home: 'Home',
  end: 'End',
};

/** Every key a screen's useInput handler reacts to, named the way Help writes it. */
function handledKeys(file: string): string[] {
  const source = readFileSync(new URL(`../src/tui/${file}`, import.meta.url), 'utf8');
  const handler = /useInput\(([\s\S]*?)\n {2}\}/.exec(source)?.[1];
  if (!handler) throw new Error(`${file} has no useInput handler`);
  const keys = new Set<string>();
  for (const [, ctrl, character] of handler.matchAll(/(?<!!)(key\.ctrl && )?input === '(.)'/g)) {
    const name = character === ' ' ? 'Space' : character!;
    keys.add(ctrl ? `Ctrl+${name.toUpperCase()}` : name);
  }
  for (const [, name] of handler.matchAll(/(?<!!)key\.(\w+)/g)) {
    const label = KEY_NAMES[name!];
    if (label) keys.add(label);
  }
  return [...keys].sort();
}

function listedKeys(...sections: ReadonlyArray<readonly ShortcutHelp[]>): Set<string> {
  return new Set(sections.flat().flatMap((shortcut) => shortcut.keys.split(' / ')));
}

const SCREENS: Array<[file: string, sections: () => ReadonlyArray<readonly ShortcutHelp[]>]> = [
  ['app.tsx', () => [navigation.PLAYER_SHORTCUTS]],
  ['lyrics-screen.tsx', () => [navigation.LYRICS_SHORTCUTS]],
  ['search-screen.tsx', () => [navigation.SEARCH_SHORTCUTS]],
  ['queue-screen.tsx', () => [navigation.QUEUE_SHORTCUTS]],
  ['devices-screen.tsx', () => [navigation.DEVICE_SHORTCUTS]],
  ['library-screen.tsx', () => [navigation.LIBRARY_SHORTCUTS]],
  ['playlist-picker-screen.tsx', () => [navigation.PLAYLIST_PICKER_SHORTCUTS]],
  ['screens.tsx', () => [navigation.HELP_SHORTCUTS]],
];

describe('Help', () => {
  it.each(SCREENS)('lists every key %s handles', (file, sections) => {
    const listed = listedKeys(...sections(), navigation.GLOBAL_SHORTCUTS);
    expect(handledKeys(file).filter((key) => !listed.has(key))).toEqual([]);
  });
});
