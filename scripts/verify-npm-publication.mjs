/* global console, fetch, process, URL */
import { readFile } from 'node:fs/promises';

const packageJson = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8'));
const version = process.argv[2] ?? packageJson.version;
const registryUrl = `https://registry.npmjs.org/${packageJson.name.replace('/', '%2F')}/${version}`;

let response;
try {
  response = await fetch(registryUrl, { headers: { accept: 'application/json' } });
} catch (error) {
  console.error(`Unable to reach npm to check ${packageJson.name}@${version}: ${error.cause?.code ?? error.message}.`);
  process.exit(1);
}
if (response.status === 404) {
  console.error(
    `${packageJson.name}@${version} is not published on npm. Publish it before pushing the v${version} tag, then re-run this workflow.`,
  );
  process.exit(1);
}
if (!response.ok) {
  console.error(`Unable to check npm for ${packageJson.name}@${version}: HTTP ${response.status}.`);
  process.exit(1);
}

console.log(`${packageJson.name}@${version} is published on npm.`);
