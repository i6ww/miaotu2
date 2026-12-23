import { referenceKind, referenceSizeBytes } from '@/lib/vivid-video-capabilities';
import { getServerSession } from 'next-auth';
import { NextRequest, NextResponse } from 'next/server';
import { authOptions } from '@/lib/auth';
import { uploadVideoReference, vividVideoSpec } from '@/lib/vivid-video';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  if (!(await getServerSession(authOptions))?.user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  try {
    const { spec } = await vividVideoSpec(request.nextUrl.searchParams.get('modelId') || '');
    return NextResponse.json(spec);
  } catch (error) {
    return NextResponse.json({ error: (error as Error).message }, { status: 400 });
  }
}

export async function POST(request: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session?.user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  try {
    const mime = (request.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
    const kind = referenceKind(mime);
    if (!kind) return NextResponse.json({ error: 'Unsupported reference type' }, { status: 415 });
    const maxBytes = referenceSizeBytes(kind);
    if (Number(request.headers.get('content-length')) > maxBytes) {
      return NextResponse.json({ error: 'Reference too large' }, { status: 413 });
    }
    const reader = request.body?.getReader();
    if (!reader) throw new Error('Missing file');
    let length = 0;
    const chunks: Uint8Array[] = [];
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      length += value.byteLength;
      if (length > maxBytes) { await reader.cancel(); return NextResponse.json({ error: 'Reference too large' }, { status: 413 }); }
      chunks.push(value);
    }
    const ticket = await uploadVideoReference(request.nextUrl.searchParams.get('modelId') || '', session.user.id, mime, Buffer.concat(chunks));
    return NextResponse.json(ticket);
  } catch (error) {
    return NextResponse.json({ error: (error as Error).message }, { status: 400 });
  }
}
