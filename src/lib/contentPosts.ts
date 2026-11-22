import crypto from 'crypto';
import { FieldValue, type DocumentSnapshot } from 'firebase-admin/firestore';
import { adminDb, adminStorage } from '@/lib/firebaseAdmin';
import {
  CONTENT_IMAGE_MAX_BYTES, CONTENT_LIMITS, MAX_CONTENT_IMAGES, isContentChannel, isContentStatus, normalizeHashtags,
  type ContentChannel, type ContentImage, type ContentInput, type ContentPost, type ContentStatus,
} from '@/lib/contentRules';

// 키링크 홍보 콘텐츠 (관리자 > 홍보 콘텐츠). 흐름: 초안(직접 쓰거나 AI 초안) → 승인 → 채널에 올림 → 올림 완료 + 게시 주소.
// 저장: contentPosts/{id} = { channel, series, title, body, hashtags, imageNote, plannedDate, status, postUrl, images[{id,path,url}], createdBy, createdAt, updatedAt, postedAt }
// 서버(Admin SDK)만 읽고 쓴다. firestore.rules 에 이 컬렉션 규칙이 없어서 클라이언트 접근은 기본 차단된다.
// 이미지는 Firebase Storage content_posts/{글 번호}/ 에 서버가 직접 올린다(배경음악과 같은 방식).
//   주소는 다운로드 토큰이 붙은 공개 주소라 로그인 없이 열린다 → 2단계 인스타 자동 게시가 그대로 가져갈 수 있다.
//   그래서 홍보용으로 공개돼도 되는 그림만 올린다.

const BUCKET = process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET || 'keylink-web-2caf2.appspot.com';
const bucket = () => adminStorage.bucket(BUCKET);
const col = () => adminDb.collection('contentPosts');

export class ContentPostError extends Error {}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const ms = (v: unknown) => (v as { toMillis?: () => number } | undefined)?.toMillis?.() ?? null;
type StoredImage = ContentImage & { path: string };

export function cleanContentInput(input: Partial<Record<keyof ContentInput, unknown>>): ContentInput {
  const s = (v: unknown, max: number) => String(v ?? '').replace(/\r\n/g, '\n').trim().slice(0, max);
  const channel = String(input.channel ?? '');
  if (!isContentChannel(channel)) throw new ContentPostError('채널을 골라 주세요.');
  const series = s(input.series, CONTENT_LIMITS.series);
  const title = s(input.title, CONTENT_LIMITS.title);
  const body = s(input.body, CONTENT_LIMITS.body);
  const imageNote = s(input.imageNote, CONTENT_LIMITS.imageNote);
  // 미리 넣는 카드뉴스는 캡션이 비어 있을 수 있다. 제목·본문·카드 구성 중 하나는 있어야 한다.
  if (!title && !body && !imageNote) throw new ContentPostError('제목이나 본문을 적어 주세요.');
  const plannedDate = s(input.plannedDate, 10);
  return { channel, series, title, body, hashtags: normalizeHashtags(String(input.hashtags ?? '')), imageNote, plannedDate: DATE_RE.test(plannedDate) ? plannedDate : '' };
}

const storedImages = (v: unknown): StoredImage[] =>
  Array.isArray(v) ? v.filter((x) => x && typeof x.id === 'string' && typeof x.url === 'string' && typeof x.path === 'string').map((x) => ({ id: x.id, url: x.url, path: x.path })) : [];

const toPost = (d: DocumentSnapshot): ContentPost => {
  const v = d.data() ?? {};
  return {
    id: d.id,
    channel: isContentChannel(String(v.channel)) ? (v.channel as ContentChannel) : 'instagram',
    series: String(v.series ?? ''),
    title: String(v.title ?? ''),
    body: String(v.body ?? ''),
    hashtags: String(v.hashtags ?? ''),
    imageNote: String(v.imageNote ?? ''),
    plannedDate: String(v.plannedDate ?? ''),
    status: isContentStatus(String(v.status)) ? (v.status as ContentStatus) : 'draft',
    postUrl: String(v.postUrl ?? ''),
    images: storedImages(v.images).map(({ id, url }) => ({ id, url })), // 저장 경로(path)는 화면에 주지 않는다
    createdAt: ms(v.createdAt),
    postedAt: ms(v.postedAt),
  };
};

export async function createContentPost(input: Partial<Record<keyof ContentInput, unknown>>, by: string | null, extra: Record<string, unknown> = {}) {
  const data = cleanContentInput(input);
  const ref = col().doc();
  await ref.set({ ...data, ...extra, status: 'draft', postUrl: '', images: [], createdBy: by, createdAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp(), postedAt: null });
  return ref.id;
}

async function mustExist(id: string) {
  const ref = col().doc(String(id || '_'));
  const snap = await ref.get();
  if (!snap.exists) throw new ContentPostError('글을 찾을 수 없어요.');
  return { ref, snap };
}

export async function updateContentPost(id: string, input: Partial<Record<keyof ContentInput, unknown>>) {
  const data = cleanContentInput(input);
  const { ref } = await mustExist(id);
  await ref.update({ ...data, updatedAt: FieldValue.serverTimestamp() });
}

// 상태 바꾸기. 올림 완료로 바꿀 때 게시 주소를 함께 남길 수 있다 (http 로 시작하는 것만).
export async function setContentStatus(id: string, status: string, postUrl = '') {
  if (!isContentStatus(status)) throw new ContentPostError('상태가 올바르지 않아요.');
  const { ref } = await mustExist(id);
  const url = String(postUrl ?? '').trim().slice(0, CONTENT_LIMITS.postUrl);
  const patch: Record<string, unknown> = { status, updatedAt: FieldValue.serverTimestamp() };
  if (status === 'posted') {
    patch.postedAt = FieldValue.serverTimestamp();
    if (url) {
      if (!/^https?:\/\//.test(url)) throw new ContentPostError('게시 주소는 http 로 시작해야 해요.');
      patch.postUrl = url;
    }
  } else {
    patch.postedAt = null;
  }
  await ref.update(patch);
}

const deleteFiles = (paths: string[]) => Promise.all(paths.map((p) => bucket().file(p).delete().catch(() => {})));

export async function deleteContentPost(id: string) {
  const { ref, snap } = await mustExist(id);
  await ref.delete();
  await deleteFiles(storedImages(snap.get('images')).map((i) => i.path));
}

// ── 이미지 ──
// 화면에서 긴 변 1600px JPEG 로 줄여 한 장씩 보낸다. 인스타가 받는 형식이 JPEG 라 JPEG 만 받는다.
const isJpeg = (b: Buffer) => b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff;

export async function addContentImage(id: string, buf: Buffer) {
  if (!isJpeg(buf)) throw new ContentPostError('JPG 이미지만 올릴 수 있어요.');
  if (buf.length > CONTENT_IMAGE_MAX_BYTES) throw new ContentPostError('이미지가 너무 커요 (4MB 이하).');
  const { ref, snap } = await mustExist(id);
  if (storedImages(snap.get('images')).length >= MAX_CONTENT_IMAGES) throw new ContentPostError(`이미지는 ${MAX_CONTENT_IMAGES}장까지예요.`);
  const imageId = `${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
  const path = `content_posts/${ref.id}/${imageId}.jpg`;
  const token = crypto.randomUUID();
  await bucket().file(path).save(buf, { contentType: 'image/jpeg', resumable: false, metadata: { cacheControl: 'public, max-age=31536000', metadata: { firebaseStorageDownloadTokens: token } } });
  const url = `https://firebasestorage.googleapis.com/v0/b/${BUCKET}/o/${encodeURIComponent(path)}?alt=media&token=${token}`;
  try {
    // 여러 장을 연달아 올려도 빠지지 않게 트랜잭션으로 뒤에 붙인다
    await adminDb.runTransaction(async (tx) => {
      const cur = await tx.get(ref);
      if (!cur.exists) throw new ContentPostError('글을 찾을 수 없어요.');
      const images = storedImages(cur.get('images'));
      if (images.length >= MAX_CONTENT_IMAGES) throw new ContentPostError(`이미지는 ${MAX_CONTENT_IMAGES}장까지예요.`);
      tx.update(ref, { images: [...images, { id: imageId, path, url }], updatedAt: FieldValue.serverTimestamp() });
    });
  } catch (e) {
    await deleteFiles([path]);
    throw e;
  }
}

// 순서 바꾸기·빼기: 지금 가진 이미지 안에서만. 뺀 이미지는 저장소에서도 지운다.
export async function setContentImages(id: string, nextIds: unknown) {
  const { ref } = await mustExist(id);
  const order = Array.isArray(nextIds) ? [...new Set(nextIds.map(String))] : [];
  const removed = await adminDb.runTransaction(async (tx) => {
    const images = storedImages((await tx.get(ref)).get('images'));
    const keep = order.map((i) => images.find((x) => x.id === i)).filter((x): x is StoredImage => !!x);
    tx.update(ref, { images: keep, updatedAt: FieldValue.serverTimestamp() });
    return images.filter((x) => !keep.includes(x));
  });
  await deleteFiles(removed.map((i) => i.path));
}

// 올릴 날짜가 빠른 순 → 날짜 없는 것은 최근에 만든 순
const byPlan = (a: ContentPost, b: ContentPost) => {
  if (a.plannedDate && b.plannedDate && a.plannedDate !== b.plannedDate) return a.plannedDate < b.plannedDate ? -1 : 1;
  if (a.plannedDate !== b.plannedDate) return a.plannedDate ? -1 : 1;
  return (b.createdAt ?? Infinity) - (a.createdAt ?? Infinity);
};

export async function listContentPosts(limit = 300) {
  const posts = (await col().orderBy('createdAt', 'desc').limit(limit).get()).docs.map(toPost);
  return {
    draft: posts.filter((p) => p.status === 'draft').sort(byPlan),
    approved: posts.filter((p) => p.status === 'approved').sort(byPlan),
    posted: posts.filter((p) => p.status === 'posted').sort((a, b) => (b.postedAt ?? 0) - (a.postedAt ?? 0)),
  };
}

// 같은 시리즈에서 최근에 쓴 제목 (AI 초안이 주제를 겹치지 않게 넘긴다)
export async function recentSeriesTitles(series: string, limit = 15) {
  if (!series) return [];
  const posts = (await col().orderBy('createdAt', 'desc').limit(150).get()).docs.map(toPost);
  return posts.filter((p) => p.series === series).map((p) => (p.title || p.body.split('\n')[0]).slice(0, 60)).filter(Boolean).slice(0, limit);
}
