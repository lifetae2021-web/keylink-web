import Anthropic from '@anthropic-ai/sdk';
import { CONTENT_CHANNELS, CONTENT_LIMITS, normalizeHashtags, type ContentChannel } from '@/lib/contentRules';

// 홍보 콘텐츠 AI 초안 (관리자 > 홍보 콘텐츠). 주제와 메모를 주면 제목·캡션·해시태그·카드 구성 네 칸을 채운다.
// 키링크 서버의 Anthropic 키로 부른다(비용 발생). 모델은 CONTENT_MODEL 환경 변수로 바꿀 수 있다.
// 2026-11-22 대표 결정: 가장 좋은 모델(Claude Fable 5.2)로.
const MODEL = process.env.CONTENT_MODEL || 'claude-fable-5-2';
// 100만 토큰당 달러 (입력, 출력). 표에 없는 모델이면 비용은 0으로 표시한다.
const PRICE: Record<string, [number, number]> = { 'claude-fable-5-2': [8, 40], 'claude-opus-5-5': [4, 20], 'claude-sonnet-5-5': [2, 10], 'claude-haiku-5-5': [0.1, 0.5] };

// 글 쓰는 지침. 대표 확인을 받은 뒤에 채운다(비어 있으면 AI 초안 기능이 꺼진다).
const SYSTEM_PROMPT = '';

const CHANNEL_GUIDE: Record<ContentChannel, string> = {
  instagram: '',
};

export const contentAiReady = () => !!process.env.ANTHROPIC_API_KEY && !!SYSTEM_PROMPT;

const pick = (text: string, tag: string) => text.match(new RegExp(`<${tag}>([\\s\\S]*?)</${tag}>`))?.[1]?.trim() ?? '';

// 답에서 네 칸을 꺼낸다. 형식을 안 지켰으면 전체를 본문으로 쓴다.
export function parseContentDraft(text: string) {
  const body = pick(text, 'body');
  return {
    title: pick(text, 'title').slice(0, CONTENT_LIMITS.title),
    body: (body || text.trim()).slice(0, CONTENT_LIMITS.body),
    hashtags: normalizeHashtags(pick(text, 'hashtags')),
    imageNote: pick(text, 'image').slice(0, CONTENT_LIMITS.imageNote),
  };
}

export class ContentDraftError extends Error {}

export async function draftContentPost(input: { channel: ContentChannel; topic: string; notes?: string; series?: { name: string; guide: string } | null; recentTitles?: string[] }) {
  if (!contentAiReady()) throw new ContentDraftError('AI 초안 기능이 아직 꺼져 있어요.');
  const topic = input.topic.trim().slice(0, 300);
  if (!topic) throw new ContentDraftError('주제를 적어 주세요.');
  const notes = input.notes?.trim().slice(0, 1500);
  const series = input.series;
  const recent = input.recentTitles?.length ? `\n[이 시리즈에서 이미 다룬 것 — 겹치지 않게]\n- ${input.recentTitles.join('\n- ')}` : '';
  const prompt = `[채널] ${CONTENT_CHANNELS[input.channel]}\n[채널별 쓰는 법] ${CHANNEL_GUIDE[input.channel]}`
    + (series ? `\n[시리즈] ${series.name}\n[시리즈 설명서 — 이 시리즈의 장 구성·말투·규칙을 그대로 따른다]\n${series.guide}${recent}` : '')
    + `\n[주제] ${topic}${notes ? `\n[운영자 메모]\n${notes}` : ''}`;

  const client = new Anthropic();
  const response = await client.beta.messages.create({
    model: MODEL,
    max_tokens: 8000,
    system: SYSTEM_PROMPT,
    messages: [{ role: 'user', content: prompt }],
    output_config: { effort: 'high' },
    // 안전 분류기가 거절하면 서버가 다른 모델로 다시 시도(Haiku는 지원 안 함)
    ...(MODEL.startsWith('claude-haiku') ? {} : { betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' as const }),
  });
  if (response.stop_reason === 'refusal') throw new ContentDraftError('AI가 이 주제로는 글을 쓰지 못했어요. 주제를 바꿔 보세요.');
  let text = '';
  for (const block of response.content) if (block.type === 'text') text += block.text;
  if (!text.trim()) throw new ContentDraftError('AI가 빈 답을 보냈어요. 다시 해 보세요.');
  const [pin, pout] = PRICE[response.model] ?? PRICE[MODEL] ?? [0, 0];
  const costUsd = (response.usage.input_tokens * pin + response.usage.output_tokens * pout) / 1_000_000;
  return { ...parseContentDraft(text), costUsd, model: response.model };
}
