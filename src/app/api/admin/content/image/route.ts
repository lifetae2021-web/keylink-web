import { NextResponse } from 'next/server';
import { requireAdmin } from '@/lib/requireAdmin';
import { ContentPostError, addContentImage } from '@/lib/contentPosts';
import { CONTENT_IMAGE_MAX_BYTES } from '@/lib/contentRules';

// 관리자: 홍보 글에 이미지 한 장 올리기 (multipart: id, image). 화면에서 JPEG 로 줄여 한 장씩 보낸다.
export async function POST(req: Request) {
  const gate = await requireAdmin(req);
  if (gate instanceof NextResponse) return gate;
  try {
    const fd = await req.formData();
    const file = fd.get('image');
    if (!(file instanceof File)) return NextResponse.json({ error: '이미지를 골라 주세요.' }, { status: 400 });
    if (file.size > CONTENT_IMAGE_MAX_BYTES) return NextResponse.json({ error: '이미지가 너무 커요 (4MB 이하).' }, { status: 400 });
    await addContentImage(String(fd.get('id') || ''), Buffer.from(await file.arrayBuffer()));
    return NextResponse.json({ ok: true });
  } catch (e) {
    if (e instanceof ContentPostError) return NextResponse.json({ error: e.message }, { status: 400 });
    return NextResponse.json({ error: e instanceof Error ? e.message : 'error' }, { status: 500 });
  }
}
