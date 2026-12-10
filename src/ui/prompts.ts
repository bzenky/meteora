import { createInterface, type Interface } from 'node:readline/promises';
import type { Key } from 'node:readline';
import { stdin, stdout } from 'node:process';

import type {
  Album,
  Artist,
  Audiobook,
  Episode,
  Playlist,
  Show,
  Track,
} from '../services/models.js';
import type { PageAction, PageView } from './pagination.js';
import {
  createOutputStyles,
  formatAlbum,
  formatArtist,
  formatAudiobook,
  formatEpisode,
  formatPlaylist,
  formatShow,
  formatTrack,
} from './output.js';

export async function selectTrack(tracks: Track[]): Promise<Track | null> {
  const styles = createOutputStyles(Boolean(stdout.isTTY), process.env);
  return selectItem(tracks, (track, index) => formatTrack(track, index, styles));
}

export async function selectAlbum(
  albums: Album[],
  options: { emptyAction?: 'cancel' | 'go back' } = {},
): Promise<Album | null> {
  const styles = createOutputStyles(Boolean(stdout.isTTY), process.env);
  return selectItem(
    albums,
    (album, index) => formatAlbum(album, index, styles),
    options.emptyAction,
  );
}

export async function selectArtist(artists: Artist[]): Promise<Artist | null> {
  const styles = createOutputStyles(Boolean(stdout.isTTY), process.env);
  return selectItem(artists, (artist, index) => formatArtist(artist, index, styles));
}

export async function selectPlaylist(playlists: Playlist[]): Promise<Playlist | null> {
  const styles = createOutputStyles(Boolean(stdout.isTTY), process.env);
  return selectItem(playlists, (playlist, index) => formatPlaylist(playlist, index, styles));
}

export async function selectShow(shows: Show[]): Promise<Show | null> {
  const styles = createOutputStyles(Boolean(stdout.isTTY), process.env);
  return selectItem(shows, (show, index) => formatShow(show, index, styles));
}

export async function selectAudiobook(audiobooks: Audiobook[]): Promise<Audiobook | null> {
  const styles = createOutputStyles(Boolean(stdout.isTTY), process.env);
  return selectItem(audiobooks, (audiobook, index) => formatAudiobook(audiobook, index, styles));
}

export async function selectEpisode(episodes: Episode[]): Promise<Episode | null> {
  const styles = createOutputStyles(Boolean(stdout.isTTY), process.env);
  return selectItem(episodes, (episode, index) => formatEpisode(episode, index, styles));
}


export type AlbumAction = 'play-album' | 'play-track' | 'back';
export type ArtistAction = 'play-artist' | 'select-album';
export type PlaylistAction = 'play-playlist' | 'select-track';

export async function selectAlbumAction(
  options: { allowBack?: boolean } = {},
): Promise<AlbumAction | null> {
  const actions: Array<{ value: AlbumAction; label: string }> = [
    { value: 'play-album', label: 'Play the entire album' },
    { value: 'play-track', label: 'Select a track' },
  ];
  if (options.allowBack) actions.push({ value: 'back', label: 'Back to albums' });
  return selectAction(actions);
}

export async function selectArtistAction(): Promise<ArtistAction | null> {
  return selectAction([
    { value: 'play-artist', label: 'Play the artist' },
    { value: 'select-album', label: 'Select an album' },
  ]);
}

export async function selectPlaylistAction(): Promise<PlaylistAction | null> {
  return selectAction([
    { value: 'play-playlist', label: 'Play the playlist' },
    { value: 'select-track', label: 'Select a track' },
  ]);
}

export interface SetupPromptOptions {
  openDashboard?: () => Promise<void>;
}

export async function promptSpotifyClientId(
  options: SetupPromptOptions = {},
): Promise<string | null> {
  if (!stdin.isTTY || !stdout.isTTY) return null;
  const prompt = createInterface({ input: stdin, output: stdout });
  const typedAhead: string[] = [];
  const keepTypedAhead = (line: string) => typedAhead.push(line);
  prompt.on('line', keepTypedAhead);
  const ask = async (question: string): Promise<string | null> => {
    const line = typedAhead.shift();
    if (line === undefined) return questionWithEscape(prompt, question);
    stdout.write(`${question}${line}\n`);
    return line;
  };
  try {
    if (options.openDashboard) {
      const answer = await ask(
        'Open the Spotify Developer Dashboard in your browser? [Y/n] (Esc to skip) ',
      );
      if (answer !== null && isDefaultYes(answer)) await options.openDashboard();
    }
    const answer = await ask('Spotify Client ID (Esc to cancel): ');
    return answer?.trim() || null;
  } finally {
    prompt.removeListener('line', keepTypedAhead);
    prompt.close();
  }
}

export function confirmUpdate(currentVersion: string, latestVersion: string): Promise<boolean> {
  return confirmDefaultYes(
    `Update meteora ${currentVersion} → ${latestVersion} with npm? [Y/n] (Esc to cancel) `,
  );
}

function isDefaultYes(answer: string): boolean {
  return answer.trim() === '' || /^y(?:es)?$/i.test(answer.trim());
}

export function confirmLogin(reason: string): Promise<boolean> {
  return confirmDefaultYes(`${reason} Log in now? [Y/n] (Esc to cancel) `);
}

async function confirmDefaultYes(question: string): Promise<boolean> {
  if (!stdin.isTTY || !stdout.isTTY) return false;
  const prompt = createInterface({ input: stdin, output: stdout });
  try {
    const answer = await questionWithEscape(prompt, question);
    return answer !== null && isDefaultYes(answer);
  } finally {
    prompt.close();
  }
}

export async function confirmPlaylistRemoval(
  trackLabel: string,
  playlistName: string,
): Promise<boolean> {
  if (!stdin.isTTY || !stdout.isTTY) return false;
  const prompt = createInterface({ input: stdin, output: stdout });
  try {
    const answer = await questionWithEscape(
      prompt,
      `Remove ${trackLabel} from ${playlistName}? Spotify removes every copy of this track from the playlist. [y/N] (Esc to cancel) `,
    );
    return answer !== null && /^y(?:es)?$/i.test(answer.trim());
  } finally {
    prompt.close();
  }
}

async function selectAction<Action extends string>(
  actions: ReadonlyArray<{ value: Action; label: string }>,
): Promise<Action | null> {
  if (!stdin.isTTY || !stdout.isTTY) return null;
  stdout.write(
    `\nWhat do you want to play?\n\n${actions
      .map((action, index) => `${index + 1}. ${action.label}`)
      .join('\n')}\n${actions.length + 1}. Nothing\n\n`,
  );
  const prompt = createInterface({ input: stdin, output: stdout });
  try {
    const index = await promptForSelection(
      prompt,
      `Select [1-${actions.length + 1}] (Esc to cancel): `,
      actions.length + 1,
    );
    return index === null ? null : (actions[index]?.value ?? null);
  } finally {
    prompt.close();
  }
}


async function selectItem<Item>(
  items: Item[],
  format: (item: Item, index?: number) => string,
  emptyAction: 'cancel' | 'go back' = 'cancel',
): Promise<Item | null> {
  if (items.length === 0) return null;
  if (!stdin.isTTY || !stdout.isTTY) return items[0] ?? null;

  stdout.write(`${items.map((item, index) => format(item, index)).join('\n')}\n\n`);
  const prompt = createInterface({ input: stdin, output: stdout });
  try {
    const index = await promptForSelection(
      prompt,
      `Select [1-${items.length}] (Enter or Esc to ${emptyAction}): `,
      items.length,
    );
    return index === null ? null : (items[index] ?? null);
  } finally {
    prompt.close();
  }
}

export type SelectionInput =
  | { status: 'cancelled' | 'invalid' }
  | { status: 'selected'; index: number };

export type PageSelectionInput = PageAction | { type: 'invalid' };

export function parsePageSelectionInput(
  value: string,
  view: Pick<PageView<unknown>, 'hasNext' | 'hasPrevious' | 'items' | 'startIndex'>,
): PageSelectionInput {
  const normalized = value.trim().toLocaleLowerCase();
  if (!normalized) return { type: 'cancel' };
  if (normalized === 'n') return view.hasNext ? { type: 'next' } : { type: 'invalid' };
  if (normalized === 'p') {
    return view.hasPrevious ? { type: 'previous' } : { type: 'invalid' };
  }
  if (!/^\d+$/.test(normalized)) return { type: 'invalid' };

  const index = Number(normalized) - view.startIndex - 1;
  if (!Number.isSafeInteger(index) || index < 0 || index >= view.items.length) {
    return { type: 'invalid' };
  }
  return { type: 'select', index };
}

export async function selectPageAction<Item>(
  view: PageView<Item>,
  options: { emptyAction?: string } = {},
): Promise<PageAction> {
  if (!stdin.isTTY || !stdout.isTTY) return { type: 'cancel' };

  const prompt = createInterface({ input: stdin, output: stdout });
  const choices = pageChoices(view);
  try {
    while (true) {
      const answer = await questionWithEscape(
        prompt,
        `Select ${choices} (Enter or Esc to ${options.emptyAction ?? 'cancel'}): `,
      );
      if (answer === null) return { type: 'cancel' };
      const selection = parsePageSelectionInput(answer, view);
      if (selection.type !== 'invalid') return selection;
      stdout.write(`Choose ${choices}, or press Enter or Esc to ${options.emptyAction ?? 'cancel'}.\n`);
    }
  } finally {
    prompt.close();
  }
}

function pageChoices<Item>(view: PageView<Item>): string {
  const choices: string[] = [];
  if (view.items.length > 0) {
    choices.push(
      `[${view.startIndex + 1}-${view.startIndex + view.items.length}]`,
    );
  }
  if (view.hasNext) choices.push('n for next');
  if (view.hasPrevious) choices.push('p for previous');
  return choices.join(', ') || 'an available action';
}

export function parseSelectionInput(value: string, itemCount: number): SelectionInput {
  const normalized = value.trim();
  if (!normalized) return { status: 'cancelled' };
  if (!/^\d+$/.test(normalized)) return { status: 'invalid' };
  const index = Number(normalized) - 1;
  if (!Number.isSafeInteger(index) || index < 0 || index >= itemCount) {
    return { status: 'invalid' };
  }
  return { status: 'selected', index };
}

async function promptForSelection(
  prompt: Interface,
  question: string,
  itemCount: number,
): Promise<number | null> {
  while (true) {
    const answer = await questionWithEscape(prompt, question);
    if (answer === null) return null;
    const result = parseSelectionInput(answer, itemCount);
    if (result.status === 'cancelled') return null;
    if (result.status === 'selected') return result.index;
    stdout.write(`Selection must be a number between 1 and ${itemCount}.\n`);
  }
}

async function questionWithEscape(prompt: Interface, question: string): Promise<string | null> {
  const controller = new AbortController();
  const cancel = () => controller.abort();
  const onKeypress = (_input: string, key: Key) => {
    if (key.name === 'escape') controller.abort();
  };
  stdin.on('keypress', onKeypress);
  prompt.on('SIGINT', cancel);
  prompt.on('close', cancel);
  try {
    return await prompt.question(question, { signal: controller.signal });
  } catch (error) {
    if (!controller.signal.aborted) throw error;
    stdout.write('\n');
    return null;
  } finally {
    stdin.removeListener('keypress', onKeypress);
    prompt.removeListener('SIGINT', cancel);
    prompt.removeListener('close', cancel);
  }
}
