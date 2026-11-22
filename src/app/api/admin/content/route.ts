import { NextResponse } from 'next/server';
import { requireAdmin } from '@/lib/requireAdmin';
import { ContentPostError, createContentPost, deleteContentPost, listContentPosts, setContentImages, setContentStatus, updateContentPost } from '@/lib/contentPosts';
import { contentAiReady } from '@/lib/contentWriter';
import { listContentSeries } from '@/lib/contentSeries';

// 관리자: 홍보 콘텐츠 목록 · 쓰기 · 고치기 · 상태 바꾸기 · 이미지 순서/빼기 · 지우기
// 권한: 다른 관리자 API와 같은 requireAdmin(로그인 토큰 + users.role 이 admin/super_admin)
const fail = (e: unknown) =>
  e instanceof ContentPostError ? NextResponse.json({ error: e.message }, { status: 400 }) : NextResponse.json({ error: e instanceof Error ? e.message : 'error' }, { status: 500 });

export async function GET(req: Request) {
  const gate = await requireAdmin(req);
  if (gate instanceof NextResponse) return gate;
  try {
    const [posts, series] = await Promise.all([listContentPosts(), listContentSeries()]);
    return NextResponse.json({ ...posts, series, ai: contentAiReady() });
  } catch (e) { return fail(e); }
}

// 새 글(초안) { channel, title, body, hashtags, imageNote, plannedDate }
export async function POST(req: Request) {
  const gate = await requireAdmin(req);
  if (gate instanceof NextResponse) return gate;
  try {
    const b = await req.json().catch(() => ({}));
    return NextResponse.json({ ok: true, id: await createContentPost(b, gate.uid) });
  } catch (e) { return fail(e); }
}

// { id, fields? } 내용 고치기 · { id, status, postUrl? } 상태 바꾸기 · { id, images: [이미지 번호…] } 순서 바꾸기·빼기
export async function PATCH(req: Request) {
  const gate = await requireAdmin(req);
  if (gate instanceof NextResponse) return gate;
  try {
    const b = await req.json().catch(() => ({}));
    const id = String(b.id || '');
    if (!id) return NextResponse.json({ error: 'missing' }, { status: 400 });
    if (b.fields) await updateContentPost(id, b.fields);
    if (Array.isArray(b.images)) await setContentImages(id, b.images);
    if (typeof b.status === 'string') await setContentStatus(id, b.status, typeof b.postUrl === 'string' ? b.postUrl : '');
    return NextResponse.json({ ok: true });
  } catch (e) { return fail(e); }
}

export async function DELETE(req: Request) {
  const gate = await requireAdmin(req);
  if (gate instanceof NextResponse) return gate;
  try {
    const id = new URL(req.url).searchParams.get('id');
    if (!id) return NextResponse.json({ error: 'missing' }, { status: 400 });
    await deleteContentPost(id);
    return NextResponse.json({ ok: true });
  } catch (e) { return fail(e); }
}
