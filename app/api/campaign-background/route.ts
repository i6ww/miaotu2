import { readBackground } from '@/lib/campaign-storage';

export async function GET(request: Request) {
  const id = new URL(request.url).searchParams.get('id');
  if (!id || !/^[0-9a-f]{64}$/.test(id)) return new Response(null, { status: 404 });
  try {
    const file = await readBackground(id);
    return new Response(new Uint8Array(file), {
      headers: {
        'Content-Type': 'image/webp',
        'X-Content-Type-Options': 'nosniff',
        'Cache-Control': 'public, max-age=31536000, immutable',
      },
    });
  } catch {
    return new Response(null, { status: 404 });
  }
}
