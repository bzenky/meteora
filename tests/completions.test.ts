import { describe, expect, it } from 'vitest';

import { createProgram, LEGACY_COMMANDS, type AppDependencies } from '../src/app.js';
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
  'playlist',
  'library',
  'like',
  'unlike',
  'podcast',
  'audiobook',
  'save',
  'unsave',
  'follow',
  'unfollow',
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
  'rep',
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

/** The words each script offers right after `meteora`. */
function topLevelWords(shell: CompletionShell, script: string): string[] {
  if (shell === 'bash') return /local commands="([^"]+)"/.exec(script)?.[1]?.split(' ') ?? [];
  if (shell === 'fish') {
    return [...script.matchAll(/-n __meteora_needs_command -a '?([^' ]+(?: [^' -][^' ]*)*)'?/g)]
      .flatMap((match) => match[1]?.split(' ') ?? []);
  }
  const block = /commands=\(\n([\s\S]*?)\n {2}\)/.exec(script)?.[1] ?? '';
  return [...block.matchAll(/'([^':]+):/g)].map((match) => match[1] ?? '');
}

describe('generateCompletionScript', () => {
  it.each([
    [
      'bash',
      '# bash completion for meteora',
      'complete -F _meteora_completion meteora',
      ['--help', '--version', '--first', '--watch', '--no-watch', '--limit', '--check', '--short', '--default', '--name', '--description', '--public', '--private'],
    ],
    [
      'zsh',
      '#compdef meteora',
      `_meteora "$@"`,
      ['--help', '--version', '--first', '--watch', '--no-watch', '--limit', '--check', '--short', '--default', '--name', '--description', '--public', '--private'],
    ],
    [
      'fish',
      '# fish completion for meteora',
      'complete -c meteora',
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
      expect(script).not.toMatch(/\$\(\s*meteora\b/);
      expect(script).not.toMatch(/\b(?:curl|wget)\b/);
    },
  );

  it.each(['bash', 'zsh', 'fish'] as const)(
    'completes every command and alias the %s CLI defines',
    (shell) => {
      const program = createProgram({ output: { log: () => undefined, error: () => undefined } } as unknown as AppDependencies);
      const words = program.commands.flatMap((command) => [
        command.name(),
        ...command.aliases(),
        ...command.commands.map((subcommand) => subcommand.name()),
      ]);

      expect(words.length).toBeGreaterThan(40);
      expectWords(generateCompletionScript(shell), words);
    },
  );

  it('includes configuration keys and useful argument values', () => {
    for (const shell of ['bash', 'zsh', 'fish'] satisfies CompletionShell[]) {
      const script = generateCompletionScript(shell);

      expectWords(script, ['spotifyClientId', 'defaultDevice', 'watchAfterPlay', 'refreshIntervalMs']);
      expectWords(script, ['on', 'off', 'track', 'context']);
      expect(script).toMatch(/(?:--yes|-l yes)/);
      expect(script).toMatch(/(?:--search|-l search)/);
      expect(script).toMatch(/(?:--public|-l public)/);
      expect(script).toMatch(/(?:--private|-l private)/);
      expect(script).toMatch(/(?:--description|-l description)/);
      expect(script).toMatch(/(?:--from|-l from)/);
      expectWords(script, ['recent', 'liked', 'short', 'medium', 'long']);
      expectWords(script, ['bash', 'zsh', 'fish']);
      expect(script).not.toContain('--json');
    }
  });

  it('offers the grouped commands without the old names they replace', () => {
    for (const shell of ['bash', 'zsh', 'fish'] satisfies CompletionShell[]) {
      const script = generateCompletionScript(shell);

      expectWords(script, ['list', 'show', 'create', 'edit', 'move', 'remove', 'undo', 'add']);
      expectWords(script, ['tracks', 'albums', 'artists', 'podcasts', 'episodes', 'audiobooks', 'recent']);
      const topLevel = topLevelWords(shell, script);
      expect(topLevel).toEqual(expect.arrayContaining(['playlist', 'library', 'pl']));
      for (const legacy of Object.keys(LEGACY_COMMANDS)) {
        expect(topLevel, `offers the old name ${legacy}`).not.toContain(legacy);
      }
    }
  });

  it('rejects unsupported shells', () => {
    const generateForUnknownShell = generateCompletionScript as (shell: string) => string;

    expect(() => generateForUnknownShell('powershell')).toThrow(
      'Unsupported shell: powershell',
    );
  });
});
