/** Loads `open` only when a command actually opens something; it costs startup time otherwise. */
export async function openExternal(target: string): Promise<unknown> {
  const { default: open } = await import('open');
  return open(target);
}
