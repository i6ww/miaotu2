import { NextResponse } from 'next/server';

export async function POST() {
  return NextResponse.json({ error: '\u4ec5\u9650\u65b0\u7528\u6237\u6ce8\u518c\u65f6\u7ed1\u5b9a\u9080\u8bf7\u7801' }, { status: 410 });
}
