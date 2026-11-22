import { NextResponse } from 'next/server';
import Anthropic from '@anthropic-ai/sdk';
import { requireAdmin } from '@/lib/requireAdmin';
import { ContentPostError, createContentPost } from '@/lib/contentPosts';
import { ContentDraftError, draftContentPost } from '@/lib/contentWriter';
import { isContentChannel } from '@/lib/contentRules';
import { getContentSeries } from '@/lib/contentSeries';
import { recentSeriesTitles } from '@/lib/contentPosts';

// 관리자: AI 초안 만들기 { channel, topic, notes?, plannedDate?, seriesId? } → 초안으로 저장하고 글 번호와 이번 비용을 돌려준다.
export const maxDuration = 120;

export async function POST(req: Request) {
  const gate = await requireAdmin(req);
  if (gate instanceof NextResponse) return gate;
  try {
    const b = await req.json().catch(() => ({}));
    const channel = String(b.channel || '');
    if (!isContentChannel(channel)) return NextResponse.json({ error: '채널을 골라 주세요.' }, { status: 400 });
    const series = b.seriesId ? await getContentSeries(String(b.seriesId)) : null;
    if (b.seriesId && !series) return NextResponse.json({ error: '시리즈를 찾을 수 없어요.' }, { status: 400 });
    const recentTitles = series ? await recentSeriesTitles(series.name) : [];
    const { costUsd, model, ...draft } = await draftContentPost({ channel, topic: String(b.topic || ''), notes: String(b.notes || ''), series, recentTitles });
    const id = await createContentPost({ channel, series: series?.name ?? '', ...draft, plannedDate: b.plannedDate }, gate.uid, { aiDraft: true, aiCostUsd: costUsd, aiModel: model });
    return NextResponse.json({ ok: true, id, costUsd });
  } catch (e) {
    if (e instanceof ContentDraftError || e instanceof ContentPostError) return NextResponse.json({ error: e.message }, { status: 400 });
    if (e instanceof Anthropic.RateLimitError) return NextResponse.json({ error: 'AI가 지금 바빠요. 잠시 뒤 다시 해 주세요.' }, { status: 503 });
    if (e instanceof Anthropic.APIError) return NextResponse.json({ error: `AI 오류 (${e.status ?? ''})` }, { status: 502 });
    return NextResponse.json({ error: e instanceof Error ? e.message : 'error' }, { status: 500 });
  }
}
