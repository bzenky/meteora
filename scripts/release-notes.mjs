/* global console, process, URL */
import { readFile } from 'node:fs/promises';

const tag = process.argv[2];
if (!tag) {
  console.error('Usage: node scripts/release-notes.mjs <tag>');
  process.exit(1);
}

const version = tag.replace(/^v/, '');
const changelog = await readFile(new URL('../CHANGELOG.md', import.meta.url), 'utf8');
const sections = changelog.split(/^(?=## \[)/m);
const index = sections.findIndex((section) => section.startsWith(`## [${version}]`));

if (index === -1) {
  console.error(`CHANGELOG.md has no section for ${version}.`);
  process.exit(1);
}

const body = sections[index].replace(/^.*\n/, '').trim();
if (!body) {
  console.error(`CHANGELOG.md section for ${version} is empty.`);
  process.exit(1);
}

const previous = sections[index + 1]?.match(/^## \[([^\]]+)\]/)?.[1];
const compare = previous
  ? `**Full Changelog**: https://github.com/bzenky/meteora/compare/v${previous}...v${version}`
  : `**Full Changelog**: https://github.com/bzenky/meteora/commits/v${version}`;

console.log(`${body}\n\n${compare}`);
