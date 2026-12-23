import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { parseCampaign, parsePopup } from '@/lib/campaign';
import { readCampaign, readPopup, writeCampaign, writePopup, saveBackground } from '@/lib/campaign-storage';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const session = await getServerSession(authOptions);
  if (session?.user?.role !== 'admin') return new NextResponse(null, { status: 403 });
  try {
    return NextResponse.json(new URL(request.url).searchParams.get('slot') === 'popup'
      ? await readPopup() : await readCampaign());
  } catch {
    return NextResponse.json({ error: 'Campaign unavailable' }, { status: 500 });
  }
}

export async function POST(request: Request) {
  const session = await getServerSession(authOptions);
  if (session?.user?.role !== 'admin') return new NextResponse(null, { status: 403 });
  if (Number(request.headers.get('content-length')) > 2300000) return new NextResponse(null, { status: 413 });
  let campaign;
  let image: Uint8Array | undefined;
  try {
    const body = await request.formData();
    const input = JSON.parse(String(body.get('campaign')));
    const file = body.get('background');
    campaign = new URL(request.url).searchParams.get('slot') === 'popup'
      ? parsePopup(input, file !== null) : parseCampaign(input);
    if (file !== null) {
      if (typeof file === 'string' || file.size > 2097152) throw new Error('Invalid image size');
      image = new Uint8Array(await file.arrayBuffer());
      const header = Buffer.from(image.subarray(0, 16)).toString('ascii');
      if (!header.startsWith('RIFF') || !header.startsWith('WEBPVP8', 8)) throw new Error('Invalid WebP');
    }
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : 'Invalid campaign' }, { status: 400 });
  }
  try {
    if (image) campaign.image = await saveBackground(image);
    if ('title' in campaign) await writePopup(campaign);
    else await writeCampaign(campaign);
    return NextResponse.json(campaign);
  } catch {
    return NextResponse.json({ error: '\u5e7f\u544a\u4fdd\u5b58\u5931\u8d25\uff0c\u8bf7\u68c0\u67e5\u5b58\u50a8\u76ee\u5f55\u6743\u9650' }, { status: 500 });
  }
}
