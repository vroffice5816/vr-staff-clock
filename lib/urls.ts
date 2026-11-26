/** Only same-site paths, so a crafted link can't send people elsewhere after sign-in. */
export function safeNext(next: unknown): string {
  const v = typeof next === 'string' ? next : '';
  return v.startsWith('/') && !v.startsWith('//') && !v.startsWith('/\\') ? v : '/';
}
