import { NextResponse } from 'next/server';
import { requireAdmin } from '@/lib/requireAdmin';
import { ContentSeriesError, createContentSeries, deleteContentSeries, seedDefaultSeries, updateContentSeries } from '@/lib/contentSeries';

// 관리자: 홍보 콘텐츠 시리즈 설명서 넣기 · 고치기 · 지우기 (목록은 /api/admin/content 가 함께 준다)
const fail = (e: unknown) =>
  e instanceof ContentSeriesError ? NextResponse.json({ error: e.message }, { status: 400 }) : NextResponse.json({ error: e instanceof Error ? e.message : 'error' }, { status: 500 });

// { name, guide } 새 시리즈 · { seedDefaults: true } 기본 시리즈 넣기(시리즈가 하나도 없을 때만)
export async function POST(req: Request) {
  const gate = await requireAdmin(req);
  if (gate instanceof NextResponse) return gate;
  try {
    const b = await req.json().catch(() => ({}));
    if (b.seedDefaults === true) return NextResponse.json({ ok: true, added: await seedDefaultSeries() });
    return NextResponse.json({ ok: true, id: await createContentSeries(b) });
  } catch (e) { return fail(e); }
}

// { id, name, guide }
export async function PATCH(req: Request) {
  const gate = await requireAdmin(req);
  if (gate instanceof NextResponse) return gate;
  try {
    const b = await req.json().catch(() => ({}));
    await updateContentSeries(String(b.id || ''), b);
    return NextResponse.json({ ok: true });
  } catch (e) { return fail(e); }
}

export async function DELETE(req: Request) {
  const gate = await requireAdmin(req);
  if (gate instanceof NextResponse) return gate;
  try {
    await deleteContentSeries(new URL(req.url).searchParams.get('id') || '');
    return NextResponse.json({ ok: true });
  } catch (e) { return fail(e); }
}
