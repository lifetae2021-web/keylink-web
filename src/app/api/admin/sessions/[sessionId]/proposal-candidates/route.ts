import { NextResponse } from 'next/server';
import { adminDb } from '@/lib/firebaseAdmin';
import { requireAdmin } from '@/lib/requireAdmin';
import { isTestParticipant } from '@/lib/sessionParticipants';

/**
 * [관리자] 기수별 제안 명단
 * 이 기수에 지금 들어와 있는 사람들의 출생연도 구성과, 과거에 신청·참가한 적이 있어 참여를 제안해 볼 수 있는 사람 목록을 내려 준다.
 * 전화번호가 들어 있으므로 관리자만 부를 수 있다.
 */

type Gender = 'male' | 'female';

const ACTIVE = new Set(['applied', 'selected', 'confirmed']);
// 참가로 세는 것은 '확정(입금)'된 신청서뿐이다. 선발만 되고 확정하지 않은 사람은 오지 않은 사람이다.
// 확정됐어도 출석 기록이 노쇼·불참이면 참가가 아니다. (출석 기록이 비어 있는 옛 기수의 확정자는 참가로 본다)
const ABSENT = new Set(['no-show', 'excused']);

const digits = (v: unknown) => String(v ?? '').replace(/\D/g, '');

const toDate = (v: unknown): Date | null => {
  if (!v) return null;
  if (typeof (v as { toDate?: unknown }).toDate === 'function') return (v as { toDate: () => Date }).toDate();
  const d = new Date(v as string);
  return isNaN(d.getTime()) ? null : d;
};

const fullYear = (yy: number) => (yy <= 30 ? 2000 + yy : 1900 + yy);

/** 생년월일('94-05-30', '940530', '1994-05-30')에서 출생연도. 없으면 신청 당시 나이로 추정한다. */
function birthYear(app: FirebaseFirestore.DocumentData, user: FirebaseFirestore.DocumentData): { year: number | null; estimated: boolean } {
  for (const raw of [app.birthDate, user.birthDate]) {
    const s = String(raw ?? '').trim();
    const four = s.match(/^(19|20)\d{2}/);
    if (four) return { year: Number(four[0]), estimated: false };
    const two = s.match(/^(\d{2})(-|\d{4}$)/);
    if (two) return { year: fullYear(Number(two[1])), estimated: false };
  }
  const age = parseInt(String(app.age ?? ''), 10);
  if (age > 15 && age < 70) {
    const base = toDate(app.appliedAt)?.getFullYear() ?? new Date().getFullYear();
    return { year: base - age, estimated: true };
  }
  return { year: null, estimated: false };
}

/** 키(cm). '178', '178cm', 178.5 모두 받는다. 사람 키로 볼 수 없는 값은 버린다. */
const heightCm = (v: unknown): number | null => {
  const n = parseFloat(String(v ?? '').replace(/[^\d.]/g, ''));
  return n >= 130 && n <= 220 ? Math.round(n) : null;
};

const median = (arr: number[]) => {
  const a = [...arr].sort((x, y) => x - y);
  return a.length % 2 ? a[(a.length - 1) / 2] : Math.round((a[a.length / 2 - 1] + a[a.length / 2]) / 2);
};

/** '90~96년생' → [1990, 1996] */
function parseTargetRange(text: unknown): [number, number] | null {
  const m = String(text ?? '').match(/(\d{2})\s*[~\-]\s*(\d{2})/);
  return m ? [fullYear(Number(m[1])), fullYear(Number(m[2]))] : null;
}

export async function GET(req: Request, { params }: { params: Promise<{ sessionId: string }> }) {
  const admin = await requireAdmin(req);
  if (admin instanceof NextResponse) return admin;
  const { sessionId } = await params;

  const [sessionSnap, sessionsSnap, appsSnap, usersSnap] = await Promise.all([
    adminDb.doc(`sessions/${sessionId}`).get(),
    // 신청서·회원 문서는 사진 주소·자기소개 등으로 크다(전체 약 2MB). 계산에 쓰는 항목만 읽어 응답 시간을 줄인다.
    adminDb.collection('sessions').select('eventDate', 'isTest', 'episodeNumber', 'region').get(),
    adminDb.collection('applications')
      .select('userId', 'sessionId', 'gender', 'status', 'phone', 'birthDate', 'age', 'appliedAt', 'name', 'isDarkTemplar', 'isDummy', 'height', 'attendanceStatus', 'groupPartnerName')
      .get(),
    adminDb.collection('users').select('isDummy', 'phone', 'birthDate', 'name', 'height').get(),
  ]);
  if (!sessionSnap.exists) return NextResponse.json({ error: '기수를 찾을 수 없습니다.' }, { status: 404 });
  const session = sessionSnap.data() || {};

  const sessions = new Map(sessionsSnap.docs.map(d => [d.id, d.data()]));
  const users = new Map(usersSnap.docs.map(d => [d.id, d.data()]));
  const now = Date.now();

  interface Person {
    key: string; appId: string; userId: string; name: string; gender: Gender; phone: string;
    year: number | null; yearEstimated: boolean; height: number | null;
    applyCount: number; attendCount: number; noShowCount: number; partners: { name: string; userId: string; phone: string }[];
    lastEpisode: number | null; lastRegion: string; lastAt: number;
    inThisSession: boolean; upcoming: number[];
  }
  const people = new Map<string, Person>();

  // 동반 참여자는 신청서에 이름만 적혀 있다. 같은 기수에 같은 이름으로 신청한 사람을 찾아 프로필을 열 수 있게 이어 준다.
  const nameKey = (v: unknown) => String(v ?? '').replace(/\s/g, '');
  const bySessionName = new Map<string, { userId: string; phone: string }>();
  for (const d of appsSnap.docs) {
    const a = d.data();
    if (!a.name || !a.userId) continue;
    const k = `${a.sessionId}|${nameKey(a.name)}`;
    if (!bySessionName.has(k)) bySessionName.set(k, { userId: a.userId, phone: digits(a.phone) });
  }
  const current: Record<Gender, number[]> = { male: [], female: [] };
  const currentCount: Record<Gender, number> = { male: 0, female: 0 };
  // 신청만 한 사람과 선발·확정된 사람을 나눠 센다 (자리를 채웠다고 볼 수 있는 건 확정)
  const currentByStatus: Record<Gender, { confirmed: number; selected: number; applied: number }> = {
    male: { confirmed: 0, selected: 0, applied: 0 },
    female: { confirmed: 0, selected: 0, applied: 0 },
  };

  for (const d of appsSnap.docs) {
    const app = d.data();
    const gender = app.gender as Gender;
    if (gender !== 'male' && gender !== 'female') continue;
    const user = users.get(app.userId) || {};
    if (isTestParticipant(d.id, app) || d.id.startsWith('dummy') || String(app.userId || '').startsWith('dummy') || user.isDummy === true || app.isDummy === true) continue;
    const s = sessions.get(app.sessionId);
    if (!s || s.isTest) continue;

    const phone = digits(app.phone) || digits(user.phone);
    const key = phone || app.userId || d.id;
    const by = birthYear(app, user);
    const active = ACTIVE.has(app.status);
    const eventAt = toDate(s.eventDate)?.getTime() ?? 0;

    if (app.sessionId === sessionId && active) {
      currentCount[gender]++;
      currentByStatus[gender][app.status as 'confirmed' | 'selected' | 'applied']++;
      if (by.year) current[gender].push(by.year);
    }

    let p = people.get(key);
    if (!p) {
      p = {
        key, appId: d.id, userId: app.userId || '', name: app.name || user.name || '', gender, phone,
        year: by.year, yearEstimated: by.estimated, height: heightCm(user.height),
        applyCount: 0, attendCount: 0, noShowCount: 0, partners: [], lastEpisode: null, lastRegion: '', lastAt: 0,
        inThisSession: false, upcoming: [],
      };
      people.set(key, p);
    }
    // 출생연도는 생년월일이 적힌 신청서를 우선한다
    if (by.year && (!p.year || (p.yearEstimated && !by.estimated))) { p.year = by.year; p.yearEstimated = by.estimated; }
    if (app.sessionId === sessionId && active) p.inThisSession = true;
    if (app.status === 'cancelled') continue;
    p.applyCount++;
    if (app.status === 'confirmed' && eventAt && eventAt < now) {
      if (app.attendanceStatus === 'no-show') p.noShowCount++;
      if (!ABSENT.has(app.attendanceStatus)) p.attendCount++;
    }
    // 지인과 동반 참석으로 신청하며 적은 동반 참여자 이름
    const partner = String(app.groupPartnerName || '').trim();
    if (partner && !p.partners.some(x => x.name === partner)) {
      const hit = bySessionName.get(`${app.sessionId}|${nameKey(partner)}`);
      p.partners.push({ name: partner, userId: hit?.userId || '', phone: hit?.phone || '' });
    }
    if (app.sessionId !== sessionId && active && eventAt > now && s.episodeNumber) p.upcoming.push(s.episodeNumber);
    if (p.height == null) p.height = heightCm(app.height);
    if (eventAt >= p.lastAt) {
      p.lastAt = eventAt;
      p.lastEpisode = s.episodeNumber ?? null;
      p.lastRegion = s.region || '';
      p.appId = d.id;
      p.name = app.name || p.name;
      // 키는 가장 최근 신청서에 적힌 값을 쓴다
      p.height = heightCm(app.height) ?? p.height;
      if (app.userId) p.userId = app.userId;
    }
  }

  // 추천 범위: 여성에게 제안할 때는 지금 남성 가운데 나이와 같거나 3살 아래까지, 남성에게 제안할 때는 여성 가운데 나이와 같거나 3살 위까지.
  // 상대 성별이 아직 없으면 기수에 적힌 대상 나이대를 쓴다.
  const recommend = (g: Gender): { from: number; to: number; basis: 'opposite' | 'target' } | null => {
    const opp = current[g === 'female' ? 'male' : 'female'];
    if (opp.length) {
      const m = median(opp);
      return g === 'female' ? { from: m, to: m + 3, basis: 'opposite' } : { from: m - 3, to: m, basis: 'opposite' };
    }
    const t = parseTargetRange(g === 'female' ? session.targetFemaleAge : session.targetMaleAge);
    return t ? { from: Math.min(t[0], t[1]), to: Math.max(t[0], t[1]), basis: 'target' } : null;
  };

  const candidates = Array.from(people.values())
    .filter(p => !p.inThisSession && p.applyCount > 0 && p.phone.length >= 10)
    .sort((a, b) => b.lastAt - a.lastAt)
    .map(p => ({
      appId: p.appId, userId: p.userId, name: p.name, gender: p.gender, phone: p.phone,
      year: p.year, yearEstimated: p.yearEstimated, height: p.height,
      applyCount: p.applyCount, attendCount: p.attendCount, noShowCount: p.noShowCount, partners: p.partners,
      lastEpisode: p.lastEpisode, lastRegion: p.lastRegion, lastAt: p.lastAt || null,
      upcoming: Array.from(new Set(p.upcoming)).sort((a, b) => a - b),
    }));

  return NextResponse.json({
    current: {
      male: { count: currentCount.male, ...currentByStatus.male, max: session.maxMale ?? null, years: current.male.sort((a, b) => a - b) },
      female: { count: currentCount.female, ...currentByStatus.female, max: session.maxFemale ?? null, years: current.female.sort((a, b) => a - b) },
    },
    recommended: { male: recommend('male'), female: recommend('female') },
    candidates,
  });
}
