import { stripVTControlCharacters } from 'node:util';

/** Replace escape sequences and control characters so text cannot move the terminal cursor. */
export function blankControlCharacters(value: string): string {
  return Array.from(stripVTControlCharacters(value), (character) => {
    const codePoint = character.codePointAt(0) ?? 0;
    return codePoint <= 31 || (codePoint >= 127 && codePoint <= 159) ? ' ' : character;
  }).join('');
}

/** Normalize external or user-provided text before placing it on one terminal line. */
export function sanitizeOneLineText(value: string): string {
  return blankControlCharacters(value).replace(/\s+/g, ' ').trim();
}
