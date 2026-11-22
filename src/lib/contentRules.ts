// 홍보 콘텐츠(관리자 > 홍보 콘텐츠)의 채널·상태·글자 수 규칙. 서버와 화면이 함께 쓴다(서버 전용 코드를 넣지 않는다).
// 지금은 인스타그램 하나. 블로그·유튜브를 붙일 때는 CONTENT_CHANNELS 와 CHANNEL_RULES 에 한 줄씩 더하면 된다.

export const CONTENT_CHANNELS = {
  instagram: '인스타그램',
} as const;
export type ContentChannel = keyof typeof CONTENT_CHANNELS;
export const isContentChannel = (s: string): s is ContentChannel => Object.prototype.hasOwnProperty.call(CONTENT_CHANNELS, s);

export const CONTENT_STATUS = {
  draft: '초안',
  approved: '승인함',
  posted: '올림 완료',
} as const;
export type ContentStatus = keyof typeof CONTENT_STATUS;
export const isContentStatus = (s: string): s is ContentStatus => Object.prototype.hasOwnProperty.call(CONTENT_STATUS, s);

export type ContentImage = { id: string; url: string };

export type ContentPost = {
  id: string;
  channel: ContentChannel;
  series: string;      // 시리즈 이름(예: 소개팅 법정). 없으면 빈 칸
  title: string;
  body: string;        // 캡션(본문)
  hashtags: string;    // '#a #b' 한 줄
  imageNote: string;   // 카드 구성(장별 문구·그림 메모)
  plannedDate: string; // YYYY-MM-DD, 비어 있을 수 있음
  status: ContentStatus;
  postUrl: string;
  images: ContentImage[];
  createdAt: number | null;
  postedAt: number | null;
};

export type ContentInput = Pick<ContentPost, 'channel' | 'series' | 'title' | 'body' | 'hashtags' | 'imageNote' | 'plannedDate'>;

export const CONTENT_LIMITS = { series: 40, title: 100, body: 5000, hashtags: 600, imageNote: 4000, postUrl: 500 };
// 시리즈 설명서: 시리즈마다 장 구성·말투·캡션 방식을 적어 두고, AI 초안을 만들 때 골라 쓴다
export type ContentSeries = { id: string; name: string; guide: string; order: number };
export const SERIES_LIMITS = { name: 40, guide: 8000, max: 30 };

export const MAX_CONTENT_IMAGES = 20; // 인스타 캐러셀 최대 20장
export const CONTENT_IMAGE_MAX_BYTES = 4 * 1024 * 1024; // Vercel 요청 크기 한도(4.5MB) 안쪽

// 채널별 규칙. 인스타: 캡션 2,200자(해시태그 포함), 해시태그 5개.
export type ChannelRule = { textMax: number; hashtagMax: number | null; textLabel: string };
export const CHANNEL_RULES: Record<ContentChannel, ChannelRule> = {
  instagram: { textMax: 2200, hashtagMax: 5, textLabel: '캡션' },
};

// 해시태그: 띄어쓰기·쉼표로 나뉜 말을 #붙인 한 줄로 맞춘다 (같은 것은 한 번만)
export function normalizeHashtags(raw: string) {
  const tags = String(raw ?? '')
    .split(/[\s,]+/)
    .map((t) => t.replace(/^#+/, '').trim())
    .filter(Boolean)
    .map((t) => `#${t}`);
  return [...new Set(tags)].join(' ').slice(0, CONTENT_LIMITS.hashtags);
}

// 채널에 붙여 넣을 글 (본문 + 해시태그)
export function postText(p: Pick<ContentPost, 'body' | 'hashtags'>) {
  return [p.body.trim(), p.hashtags.trim()].filter(Boolean).join('\n\n');
}

export function contentCounts(p: Pick<ContentPost, 'body' | 'hashtags'>) {
  const text = postText(p);
  const tags = new Set([...p.hashtags.split(/\s+/).filter(Boolean), ...(text.match(/#[^\s#]+/g) ?? [])]).size;
  return { length: [...text].length, tags };
}

const n = (x: number) => x.toLocaleString('ko-KR');

// 올리기 전에 알려 줄 것 (막지는 않는다. 고칠지는 운영자가 정한다)
export function channelWarnings(p: Pick<ContentPost, 'channel' | 'body' | 'hashtags'>) {
  const rule = CHANNEL_RULES[p.channel];
  const name = CONTENT_CHANNELS[p.channel];
  const { length, tags } = contentCounts(p);
  const warnings: string[] = [];
  if (length > rule.textMax) warnings.push(`${name} ${rule.textLabel}은 ${n(rule.textMax)}자까지예요 (지금 ${n(length)}자).`);
  if (rule.hashtagMax !== null && tags > rule.hashtagMax) warnings.push(`${name} 해시태그는 ${rule.hashtagMax}개까지예요 (지금 ${tags}개). 넘으면 게시되지 않을 수 있어요.`);
  return warnings;
}
