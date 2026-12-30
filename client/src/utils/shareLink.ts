export type ShareLinkMode = 'local' | 'lan';

export function buildShareLink(origin: string, sessionId: string, mode: ShareLinkMode, lanIp: string): string {
  const url = new URL(origin);
  if (mode === 'lan' && lanIp) url.hostname = lanIp;
  url.searchParams.set('session', sessionId);
  return url.toString();
}
