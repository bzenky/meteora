export interface Page<Item, Token> {
  items: Item[];
  nextToken: Token | null;
  total?: number;
}

export interface OffsetToken {
  offset: number;
}

/** Cursor for followed artists: the id of the last artist on the previous page. */
export interface ArtistCursorToken {
  after: string;
}

export type RecentCursorToken =
  | { after: number; before?: never }
  | { after?: never; before: number };

export function nextOffsetToken(page: {
  next: string | null;
  offset: number;
  limit: number;
}): OffsetToken | null {
  if (!page.next) return null;
  if (!Number.isSafeInteger(page.offset) || page.offset < 0) return null;
  if (!Number.isSafeInteger(page.limit) || page.limit <= 0) return null;

  const offset = page.offset + page.limit;
  return Number.isSafeInteger(offset) && offset > page.offset ? { offset } : null;
}

export function nextArtistCursorToken(page: {
  next?: string | null;
  cursors?: { after?: string };
}): ArtistCursorToken | null {
  if (!page.next) return null;
  const after = page.cursors?.after;
  return typeof after === 'string' && after.length > 0 ? { after } : null;
}
