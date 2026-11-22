import { FieldValue } from 'firebase-admin/firestore';
import { adminDb } from '@/lib/firebaseAdmin';
import { SERIES_LIMITS, type ContentSeries } from '@/lib/contentRules';

// 홍보 콘텐츠 시리즈 설명서 (관리자 > 홍보 콘텐츠). 시리즈마다 장 구성·말투·규칙을 적어 두고 AI 초안을 만들 때 골라 쓴다.
// 저장: contentSeries/{id} = { name, guide, order, createdAt, updatedAt }. 서버(Admin SDK)만 읽고 쓴다(firestore.rules 에 규칙 없음 = 클라이언트 차단).
// 화면에서 고칠 수 있다. 아래 DEFAULT_SERIES 는 시리즈가 하나도 없을 때 한 번 넣는 시작값이다.

const col = () => adminDb.collection('contentSeries');
export class ContentSeriesError extends Error {}

const clean = (input: { name?: unknown; guide?: unknown }) => {
  const name = String(input.name ?? '').trim().slice(0, SERIES_LIMITS.name);
  const guide = String(input.guide ?? '').replace(/\r\n/g, '\n').trim().slice(0, SERIES_LIMITS.guide);
  if (!name) throw new ContentSeriesError('시리즈 이름을 적어 주세요.');
  if (!guide) throw new ContentSeriesError('설명서 내용을 적어 주세요.');
  return { name, guide };
};

export async function listContentSeries(): Promise<ContentSeries[]> {
  const snap = await col().get();
  return snap.docs
    .map((d) => ({ id: d.id, name: String(d.get('name') ?? ''), guide: String(d.get('guide') ?? ''), order: Number(d.get('order') ?? 0) }))
    .sort((a, b) => a.order - b.order);
}

export async function getContentSeries(id: string) {
  const d = await col().doc(String(id || '_')).get();
  return d.exists ? { name: String(d.get('name') ?? ''), guide: String(d.get('guide') ?? '') } : null;
}

export async function createContentSeries(input: { name?: unknown; guide?: unknown }) {
  const data = clean(input);
  const all = await listContentSeries();
  if (all.length >= SERIES_LIMITS.max) throw new ContentSeriesError(`시리즈는 ${SERIES_LIMITS.max}개까지예요.`);
  if (all.some((s) => s.name === data.name)) throw new ContentSeriesError('같은 이름의 시리즈가 이미 있어요.');
  const ref = await col().add({ ...data, order: (all.at(-1)?.order ?? 0) + 1, createdAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp() });
  return ref.id;
}

export async function updateContentSeries(id: string, input: { name?: unknown; guide?: unknown }) {
  const data = clean(input);
  const ref = col().doc(String(id || '_'));
  if (!(await ref.get()).exists) throw new ContentSeriesError('시리즈를 찾을 수 없어요.');
  await ref.update({ ...data, updatedAt: FieldValue.serverTimestamp() });
}

// 시리즈만 지운다. 이미 쓴 글에 적힌 시리즈 이름은 그대로 남는다.
export async function deleteContentSeries(id: string) {
  if (!id) throw new ContentSeriesError('시리즈를 찾을 수 없어요.');
  await col().doc(id).delete();
}

export async function seedDefaultSeries() {
  if ((await col().limit(1).get()).size) throw new ContentSeriesError('이미 시리즈가 있어요.');
  const batch = adminDb.batch();
  DEFAULT_SERIES.forEach((s, i) => batch.set(col().doc(), { ...s, order: i + 1, createdAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp() }));
  await batch.commit();
  return DEFAULT_SERIES.length;
}

// 2026-11-22 대표가 챗지피티 카드뉴스 프로젝트에서 뽑아 온 시리즈별 제작 기록을 옮긴 것.
// 기록에 '정한 적 없음'이던 칸(그림 프롬프트 원문, 고정 해시태그 등)은 지어내지 않고 뺐다. 정해지면 화면에서 덧붙이면 된다.
export const DEFAULT_SERIES: { name: string; guide: string }[] = [
  {
    name: '소개팅 법정',
    guide: `[한 줄 설명] 소개팅에서 의견이 갈리는 상황을 법정 사건으로 만들어, 검사와 변호사의 주장을 듣고 독자가 직접 판결하게 하는 콘텐츠.
[캐릭터] 판사 고양이는 이 시리즈의 고정 캐릭터(외형을 매번 같게, 다른 시리즈에는 쓰지 않는다). 검사와 변호사는 회차마다 동물과 캐릭터를 바꿀 수 있다.
[장 구성 — 6장]
1장 사건 HOOK: "소개팅 법정", EP 번호, 사건번호(#002 형식), 사건 한 문장, "유죄인가, 무죄인가?"
2장 사건 개요: 피고인이 무엇을 했는지와 양쪽 사정. 증거물(대사 인용)을 붙일 수 있다.
3장 검사 주장: 잘못이라고 보는 쪽의 논리. 끝에 "검사 측 : 유죄 주장".
4장 변호사 주장: 반대쪽 논리. 끝에 "변호인 측 : 무죄 주장".
5장 쟁점: 배심원(독자)에게 양쪽을 나란히 보여 주고 판단을 묻는다.
6장 판결·참여 유도: 독자의 판결을 댓글로 묻고 키링크로 잇는다.
(이 순서는 지금까지 만든 회차의 모양이며, 꼭 고정으로 정한 것은 아니다.)
[말투] 법정·재판 말투("~했습니다", "~해야 합니까?"). 검사와 변호사의 주장이 뚜렷이 갈려야 하고 어느 한쪽이 정답처럼 보이지 않게 한다.
[주제 고르는 기준] 소개팅에서 잘잘못이 갈리는 상황, 밈으로 번질 만한 논쟁거리.
[이미 다룬 것] EP.01 소개팅에 20분 지각 / EP.02 첫 만남부터 전 애인 이야기를 했습니다.
[캡션] 내용 요약보다, 독자가 자기 판결과 경험을 댓글·DM으로 남기게 하는 데 초점.
[그림] 법정 공간(나무 책상, 법봉, 서류), 정장을 입은 동물 캐릭터, 주장 글은 종이 쪽지 위에, 핵심 낱말은 분홍 형광펜 강조.`,
  },
  {
    name: '소개팅 번역기',
    guide: `[한 줄 설명] 소개팅에서 흔히 듣는 말을 다른 뜻으로 '번역'해 보는 공감·유머 콘텐츠. 독자는 자기가 했거나 들었던 말을 떠올리며 번역 결과를 넘겨 본다.
[캐릭터] 고정 캐릭터 없음. 자연스러운 한국인 남녀의 소개팅 장면과 가짜 AI 번역기 화면.
[장 구성 — 6장]
1장 HOOK: 번역할 원문(소개팅 대사) 한 문장.
2장 번역 시작: "번역 중" 연출.
3장 1차 번역: 숨은 뜻을 재치 있게.
4장 2차 번역: 또 다른 속뜻.
5장 최종 해석: 번역의 한계나 반전.
6장 CTA: 독자에게 자기 해석을 묻는다.
[말투] 공감과 유머. 진지한 설명보다 재치 있는 번역. 상대의 진짜 속마음을 사실처럼 단정하지 않는다. 번역기처럼 보이는 표현을 쓴다.
[주제 고르는 기준] 소개팅에서 흔히 쓰는 말 가운데 진짜 뜻이 궁금해지는 표현.
[이미 다룬 것] EP.01 "오늘 즐거웠어요!"
[예시 — EP.01]
1장 "오늘 즐거웠어요!" / 2장 번역 중 / 3장 "오늘 대화는 괜찮았어요." / 4장 "다시 만나고 싶은지는 아직 모르겠어요." / 5장 "번역 불가" "진짜 뜻은 본인만 알기 때문" / 6장 "여러분이라면 어떻게 번역하시겠어요?"
[그림] 흰색+검정 바탕에 키링크 포인트 색, 굵은 고딕 글씨, 번역기 화면이 한눈에 번역기로 보여야 한다.`,
  },
  {
    name: '소개팅 밸런스',
    guide: `[한 줄 설명] 소개팅·연애에서 고르기 어려운 두 가지를 내놓는 참여형 콘텐츠. 독자가 고민하고 댓글로 자기 선택을 남기게 하는 것이 목적.
[캐릭터] 고정 캐릭터 없음. 다른 시리즈의 캐릭터(판사 고양이 등)를 가져오지 않는다.
[장 구성 — 6장] 장별 고정 역할은 아직 정하지 않았다. 공통 흐름(HOOK → 상황 → 전개 → 전환 → 정리 → 참여 유도)에 맞추되, 두 선택지를 초반에 분명히 보여 준다.
[말투] 선택의 고민이 분명히 전해져야 하고 두 선택지의 차이가 한눈에 보여야 한다. 정답을 강요하지 않는다.
[주제 고르는 기준] 소개팅, 연애, 첫인상, 대화, 관계에서 실제로 고민할 만한 선택 상황.`,
  },
  {
    name: '오늘의 소개팅',
    guide: `[한 줄 설명] 소개팅에서 있을 법한 한 편의 에피소드를 짧은 이야기로 전하는 스토리형 콘텐츠. 두 사람의 행동, 오해, 마음의 변화, 마지막 반전을 따라 넘기게 한다.
[캐릭터] 소개팅에 나온 남녀. 고정 캐릭터 없음. 웹툰처럼 한 장면씩 이어지고, 한 회차 안에서는 인물 생김새를 같게 유지한다.
[장 구성 — 6장]
1장 HOOK: 인물의 대사나 상황으로 시작.
2장 사건의 시작: 첫 만남과 대화.
3장 전개: 두 사람의 속마음과 오해.
4장 반전: 처음 생각한 것과 실제의 차이.
5장 메시지: 이 에피소드가 남기는 한마디.
6장 마무리: 이야기를 맺고 키링크로 잇는다 (@keylink_official).
[말투] 실제 소개팅에서 나올 법한 자연스러운 대화. 설명보다 장면과 대사로 보여 준다. 속마음 묘사는 공감을 끌되 길게 설명하지 않는다. 짧은 문장과 대사 중심.
[주제 고르는 기준] 소개팅에서 생기는 오해, 긴장, 호감, 침묵, 마음의 변화.
[이미 다룬 것] EP.01 둘 다 관심 있었는데, 아무도 먼저 말을 안 했다. (핵심: 호감이 있어도 표현하지 않으면 없는 것처럼 보일 수 있다) / 정해 둔 다른 이야기 방향: "첫 3분 동안 둘 다 망했다고 생각했다. 마지막 3분은 너무 짧았다."
[예시 — EP.01]
1장 "저한테 관심 없는 줄 알았어요." "그런데 상대도 똑같이 생각하고 있었습니다." / 2장 "혹시 이런 데 처음 오셨어요?" "네 ㅎㅎ" "잠깐의 정적." / 3장 서로 먼저 말을 걸어 주길 기다리는 두 사람 / 4장 "둘 다 상대가 먼저 말을 걸어주길 기다리고 있었다." / 5장 "소개팅에서 조용하다고 관심이 없는 건 아닐지도 모릅니다." / 6장 키링크로 잇는 마무리
[하지 말 것] 상대 사진을 보고 판단하는 장면 (키링크는 소개팅 전에 상대 사진을 공유하지 않는다).`,
  },
  {
    name: '소개팅 현장일지',
    guide: `(처음 이름은 '소개팅 관찰일지')
[한 줄 설명] 소개팅을 직접 운영하는 사람이 현장에서 볼 수 있는 순간과 사람들의 심리를 다루는 콘텐츠. 연애 조언이 아니라 있을 법한 상황과 그 안의 마음을 보여 준다.
[캐릭터] 소개팅에 나온 남녀. 고정 캐릭터 없음. 웹툰처럼 한 장면씩 이어진다.
[장 구성 — 6장]
1장 HOOK: 호기심을 끄는 장면과 핵심 대사, EP 번호.
2장 상황 제시: 소개팅에서 벌어지는 상황.
3장 전개: 두 사람의 마음과 상황을 구체적으로.
4장 반전·관점 변화: 처음 생각과 실제 의미의 차이.
5장 인사이트: 그 상황에 대한 해석.
6장 마무리: 이야기를 맺고 키링크로 잇는다.
[말투] 직접 겪은 사람이 말하듯 자연스럽게. 감정을 부풀리지 않고 상황에서 공감을 끌어낸다. 짧은 문장.
[주제 고르는 기준] 소개팅에서 실제로 있을 법한 상황과 사람들의 심리.
[이미 다룬 것] EP.01 첫인상과 대화 뒤 인상의 변화 (핵심: 직접 마주 앉아 대화하는 시간).
[하지 말 것] 참가자 대화를 몰래 엿듣는 듯한 표현·연출. 참가자 사진을 보여 주거나 사진으로 첫인상을 판단하는 내용.
[그림] 밝은 분위기, 웹툰 한 컷을 넘기는 느낌.`,
  },
  {
    name: '운영자만 아는 이야기',
    guide: `[한 줄 설명] 소개팅을 직접 운영하는 사람만 알 수 있는 경험과 생각을 전하는 콘텐츠. 흔한 연애 정보와 달리 운영자의 눈으로 소개팅을 풀이한다.
[캐릭터] 운영자(지켜보는 사람이자 경험으로 말하는 사람). 고정 생김새는 정하지 않았다. 판사 고양이는 쓰지 않는다.
[장 구성 — 6장]
1장 HOOK: 운영자만 아는 이야기라는 호기심.
2장 상황·경험: 관련 상황.
3장 구체적인 이야기.
4장 운영자의 해석: 흔한 생각과 다른 관점.
5장 핵심 메시지.
6장 브랜드 연결: 앞의 이야기에서 키링크의 운영 방식·존재 이유로 자연스럽게 잇는다. 한 줄로 줄일 필요 없이 2~3줄도 된다.
[말투] 운영자가 직접 말하는 말투. 기업 광고처럼 쓰지 않는다. 콘텐츠가 먼저, 키링크는 마지막에.
[주제 고르는 기준] 운영 과정, 매칭, 대화에 관해 운영해 본 사람만 아는 것.
[꼭 지킬 것] 이 시리즈는 실제 운영 경험이 재료다. 운영자 메모에 적힌 경험·사실만 쓰고, 메모에 없는 일화나 숫자를 지어내지 않는다. 메모가 부족하면 지어내지 말고 카드 구성 맨 위에 "운영 경험 메모가 더 필요합니다"라고 적는다.`,
  },
  {
    name: '소개팅 이상한 질문 연구소',
    guide: `(줄여서 '소개팅 연구소')
[한 줄 설명] 소개팅에서 사람들이 궁금해하거나 뜻밖에 답하기 어려운 질문을 실험과 공감의 모양으로 풀어내는 콘텐츠. 질문의 이유와 결과가 궁금해 넘기게 한다.
[캐릭터] 한 회차 안에서는 같은 캐릭터를 끝까지 유지한다. 이름과 생김새는 정하지 않았다. 판사 고양이와는 별개.
[장 구성 — 6장]
1장 HOOK: 이상하거나 궁금한 질문.
2장 질문의 상황: 그 질문이 나오는 맥락.
3장 분석·전개.
4장 관점 전환: 예상과 다른 이유나 해석.
5장 결론: 기억할 한마디.
6장 마무리: 독자 참여와 키링크 연결.
[말투] 공감과 호기심. 질문으로 독자가 생각하게 만든다.
[주제 고르는 기준] 소개팅의 질문과 대화에 관한 것.
[이미 다룬 것] EP.02 질문을 잘하는데도 대화가 재미없는 이유.
[하지 말 것] 실험·조사 결과처럼 보이는 숫자를 지어내지 않는다 ("연구 결과 73%" 같은 표현 금지). 연구소는 말놀이일 뿐이다.
[그림] 흰 배경, 손글씨풍 검정 글씨, 파스텔 블루와 핑크.`,
  },
];
