import { describe, expect, it } from 'vitest';

import { createProgram, type AppDependencies } from '../src/app.js';
import {
  generateCompletionScript,
  type CompletionShell,
} from '../src/ui/completions.js';

const commands = [
  'setup',
  'login',
  'logout',
  'status',
  'config',
  'interactive',
  'now',
  'open',
  'launch',
  'pause',
  'resume',
  'next',
  'previous',
  'device',
  'seek',
  'restart',
  'volume',
  'queue',
  'shuffle',
  'repeat',
  'album',
  'artist',
  'playlists',
  'playlist-create',
  'playlist-edit',
  'playlist-move',
  'playlist-remove',
  'undo',
  'add',
  'playlist',
  'liked',
  'like',
  'unlike',
  'albums',
  'following',
  'podcast',
  'podcasts',
  'episodes',
  'audiobook',
  'audiobooks',
  'save',
  'unsave',
  'follow',
  'unfollow',
  'recent',
  'top',
  'update',
  'search',
  'play',
  'completion',
] as const;

const aliases = [
  'i',
  'app',
  'p',
  'pa',
  'r',
  'np',
  'q',
  's',
  'vol',
  'dev',
  'devices',
  'devs',
  'pl',
  'pls',
  'rep',
  'rec',
  'n',
  'prev',
  'sk',
  'rst',
  'alb',
  'art',
  'pod',
  'tt',
  'ta',
] as const;

const configSubcommands = ['get', 'set', 'reset', 'path', 'unset'] as const;

function expectWords(script: string, words: readonly string[]): void {
  for (const word of words) {
    expect(script, `missing completion for ${word}`).toMatch(
      new RegExp(`(^|[^A-Za-z0-9-])${word}([^A-Za-z0-9-]|$)`, 'm'),
    );
  }
}

describe('generateCompletionScript', () => {
  it.each([
    [
      'bash',
      '# bash completion for spoti',
      'complete -F _spoti_completion spoti',
      ['--help', '--version', '--first', '--watch', '--no-watch', '--limit', '--check', '--short', '--default', '--name', '--description', '--public', '--private'],
    ],
    [
      'zsh',
      '#compdef spoti',
      `_spoti "$@"`,
      ['--help', '--version', '--first', '--watch', '--no-watch', '--limit', '--check', '--short', '--default', '--name', '--description', '--public', '--private'],
    ],
    [
      'fish',
      '# fish completion for spoti',
      'complete -c spoti',
      ['-l help', '-l version', '-l first', '-l watch', '-l no-watch', '-l limit', '-l check', '-l short', '-l default', '-l name', '-l description', '-l public', '-l private'],
    ],
  ] as const)(
    'generates a self-contained %s script',
    (shell, header, registration, options) => {
      const script = generateCompletionScript(shell);

      expect(script.startsWith(header)).toBe(true);
      expect(script).toContain(registration);
      expectWords(script, commands);
      expectWords(script, aliases);
      expectWords(script, configSubcommands);
      for (const option of options) expect(script).toContain(option);
      expect(script).not.toMatch(/\$\(\s*spoti\b/);
      expect(script).not.toMatch(/\b(?:curl|wget)\b/);
    },
  );

  it.each(['bash', 'zsh', 'fish'] as const)(
    'completes every command and alias the %s CLI defines',
    (shell) => {
      const program = createProgram({ output: { log: () => undefined, error: () => undefined } } as unknown as AppDependencies);
      const words = program.commands.flatMap((command) => [command.name(), ...command.aliases()]);

      expect(words.length).toBeGreaterThan(40);
      expectWords(generateCompletionScript(shell), words);
    },
  );

  it('includes configuration keys and useful argument values', () => {
    for (const shell of ['bash', 'zsh', 'fish'] satisfies CompletionShell[]) {
      const script = generateCompletionScript(shell);

      expectWords(script, ['spotifyClientId', 'defaultDevice', 'watchAfterPlay', 'refreshIntervalMs']);
      expectWords(script, ['on', 'off', 'track', 'context']);
      expectWords(script, ['playlist-create']);
      expectWords(script, ['playlist-remove']);
      expect(script).toMatch(/(?:--yes|-l yes)/);
      expect(script).toMatch(/(?:--search|-l search)/);
      expect(script).toMatch(/(?:--public|-l public)/);
      expect(script).toMatch(/(?:--private|-l private)/);
      expect(script).toMatch(/(?:--description|-l description)/);
      expectWords(script, ['bash', 'zsh', 'fish']);
      expect(script).not.toContain('--json');
    }
  });

  it('offers the library commands where each shell lists commands', () => {
    const words = 'albums following podcast podcasts episodes audiobook audiobooks save unsave follow unfollow';
    expect(generateCompletionScript('bash')).toContain(`unlike ${words} recent`);
    expect(generateCompletionScript('fish')).toContain(`unlike ${words} recent`);
    for (const word of words.split(' ')) {
      expect(generateCompletionScript('zsh')).toContain(`'${word}:`);
    }
  });

  it('rejects unsupported shells', () => {
    const generateForUnknownShell = generateCompletionScript as (shell: string) => string;

    expect(() => generateForUnknownShell('powershell')).toThrow(
      'Unsupported shell: powershell',
    );
  });
});
