/** Deterministic thread id for a 1:1 conversation, independent of who started it. */
export function conversationIdFor(a: string, b: string): string {
  return [a, b].sort().join('_');
}
