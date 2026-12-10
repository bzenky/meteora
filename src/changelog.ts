import { readFile } from 'node:fs/promises';

import { compareSemanticVersions } from './services/update.service.js';
import type { OutputStyles } from './ui/output.js';

export interface ChangelogSection {
  version: string;
  date: string | null;
  body: string;
}

const SECTION_HEADING = /^## \[([^\]]+)\](?: - (\S+))?[^\n]*\n?/;

export function parseChangelog(text: string): ChangelogSection[] {
  return text
    .split(/^(?=## \[)/m)
    .flatMap((chunk) => {
      const heading = SECTION_HEADING.exec(chunk);
      if (!heading?.[1] || heading[1] === 'Unreleased') return [];
      const body = chunk.slice(heading[0].length).trim();
      return body ? [{ version: heading[1], date: heading[2] ?? null, body }] : [];
    });
}

export function selectChangelogSections(
  sections: readonly ChangelogSection[],
  currentVersion: string,
  previousVersion: string | null,
): ChangelogSection[] {
  const isNewer = (version: string, than: string): boolean => {
    try {
      return compareSemanticVersions(version, than) > 0;
    } catch {
      return false;
    }
  };
  const since =
    previousVersion !== null && isNewer(currentVersion, previousVersion) ? previousVersion : null;
  return sections.filter((section) =>
    since === null
      ? section.version === currentVersion
      : isNewer(section.version, since) && !isNewer(section.version, currentVersion),
  );
}

export function formatChangelogSections(
  sections: readonly ChangelogSection[],
  styles: OutputStyles,
): string {
  return sections
    .map((section) => {
      const title = `meteora ${section.version}${section.date ? ` (${section.date})` : ''}`;
      const body = section.body.replace(/^### (.+)$/gm, (_line, heading: string) =>
        styles.heading(heading),
      );
      return `${styles.heading(title)}\n\n${body}`;
    })
    .join('\n\n');
}

export function readBundledChangelog(): Promise<string> {
  return readFile(new URL('../CHANGELOG.md', import.meta.url), 'utf8');
}
