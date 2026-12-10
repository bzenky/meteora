import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, describe, expect, it } from 'vitest';

import {
  formatChangelogSections,
  parseChangelog,
  readBundledChangelog,
  selectChangelogSections,
} from '../src/changelog.js';
import {
  FileVersionHistoryStore,
  getUpgradeHint,
  recordVersion,
} from '../src/storage/version-history.js';
import { plainOutputStyles } from '../src/ui/output.js';
import { VERSION } from '../src/version.js';

const CHANGELOG = `# Changelog

## [Unreleased]

### Added

- Not shipped yet.

## [1.3.0] - 2026-03-01

### Added

- Third.

## [1.2.0] - 2026-02-01

### Fixed

- Second.

## [1.1.0] - 2026-01-01

- First.
`;

const directories: string[] = [];
afterEach(async () => {
  await Promise.all(directories.splice(0).map((d) => rm(d, { recursive: true, force: true })));
});

describe('changelog', () => {
  it('parses released sections and skips Unreleased', () => {
    expect(parseChangelog(CHANGELOG).map((section) => [section.version, section.date])).toEqual([
      ['1.3.0', '2026-03-01'],
      ['1.2.0', '2026-02-01'],
      ['1.1.0', '2026-01-01'],
    ]);
  });

  it('shows every version since the previous one, or only the current one', () => {
    const sections = parseChangelog(CHANGELOG);
    const versions = (previous: string | null) =>
      selectChangelogSections(sections, '1.3.0', previous).map((section) => section.version);

    expect(versions('1.1.0')).toEqual(['1.3.0', '1.2.0']);
    expect(versions(null)).toEqual(['1.3.0']);
    expect(versions('1.3.0')).toEqual(['1.3.0']);
    expect(versions('2.0.0')).toEqual(['1.3.0']);
    expect(versions('not-a-version')).toEqual(['1.3.0']);
  });

  it('formats sections with a title and plain headings', () => {
    const [section] = parseChangelog(CHANGELOG);
    expect(formatChangelogSections([section!], plainOutputStyles)).toBe(
      'meteora 1.3.0 (2026-03-01)\n\nAdded\n\n- Third.',
    );
  });

  it('ships a changelog entry for the current version', async () => {
    const sections = parseChangelog(await readBundledChangelog());
    expect(sections.some((section) => section.version === VERSION)).toBe(true);
  });
});

describe('version history', () => {
  it('remembers the previous version only when the version changes', () => {
    const first = recordVersion(null, '1.2.0');
    expect(first).toEqual({ lastRunVersion: '1.2.0' });
    expect(recordVersion(first, '1.2.0')).toBe(first);
    expect(recordVersion(first, '1.3.0')).toEqual({
      lastRunVersion: '1.3.0',
      previousVersion: '1.2.0',
    });
  });

  it('hints once after an upgrade, never on a fresh install or downgrade', () => {
    expect(getUpgradeHint(null, '1.3.0')).toBeNull();
    expect(getUpgradeHint({ lastRunVersion: '1.3.0' }, '1.3.0')).toBeNull();
    expect(getUpgradeHint({ lastRunVersion: '1.4.0' }, '1.3.0')).toBeNull();
    expect(getUpgradeHint({ lastRunVersion: '1.2.0' }, '1.3.0')).toBe(
      "meteora updated to 1.3.0. See what's new: meteora changelog",
    );
  });

  it('round-trips the history file and treats bad data as missing', async () => {
    const directory = await mkdtemp(join(tmpdir(), 'meteora-history-'));
    directories.push(directory);
    const store = new FileVersionHistoryStore(directory);

    expect(await store.read()).toBeNull();
    await store.write({ lastRunVersion: '1.3.0', previousVersion: '1.2.0' });
    expect(await store.read()).toEqual({ lastRunVersion: '1.3.0', previousVersion: '1.2.0' });
    expect(JSON.parse(await readFile(store.path, 'utf8'))).toEqual({
      lastRunVersion: '1.3.0',
      previousVersion: '1.2.0',
    });
  });
});
