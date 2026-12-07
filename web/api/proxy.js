// Relais (fonction Vercel) utilisé seulement si le navigateur refuse l'appel
// direct à Chess.com / Lichess. N'accepte que ces deux API, en lecture.
const ALLOWED = new Set(['api.chess.com', 'lichess.org']);

export async function GET(request) {
  const target = new URL(request.url).searchParams.get('url') ?? '';
  let url;
  try {
    url = new URL(target);
  } catch {
    return new Response('URL invalide', { status: 400 });
  }
  if (url.protocol !== 'https:' || !ALLOWED.has(url.hostname)) return new Response('Hôte non autorisé', { status: 403 });
  const upstream = await fetch(url, {
    headers: { Accept: request.headers.get('accept') ?? 'application/json', 'User-Agent': 'echecs-analyse (pwa)' },
  });
  return new Response(upstream.body, {
    status: upstream.status,
    headers: {
      'Content-Type': upstream.headers.get('content-type') ?? 'application/json',
      'Cache-Control': 'no-store',
      'Cross-Origin-Resource-Policy': 'same-origin',
    },
  });
}
