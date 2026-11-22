'use client';

import { useCallback, useEffect, useState, type CSSProperties } from 'react';
import { ArrowLeft, ArrowRight, Check, ChevronDown, ChevronUp, Copy, Download, ExternalLink, ImagePlus, Loader2, Megaphone, RefreshCw, Sparkles, Trash2, Undo2, X } from 'lucide-react';
import { adminFetch } from '@/lib/adminFetch';
import {
  CHANNEL_RULES, CONTENT_CHANNELS, CONTENT_LIMITS, CONTENT_STATUS, MAX_CONTENT_IMAGES, SERIES_LIMITS, channelWarnings, contentCounts, normalizeHashtags, postText,
  type ContentChannel, type ContentImage, type ContentInput, type ContentPost, type ContentSeries, type ContentStatus,
} from '@/lib/contentRules';

// 관리자 > 홍보 콘텐츠: 키링크 홍보 글(카드뉴스 등)을 초안 → 승인 → 올림 완료까지 한곳에서 관리한다.
// 1단계: 글·이미지 관리와 복사해서 올리기. 인스타 자동 게시는 2단계(아직 없음 → 여기서는 어떤 경우에도 인스타에 올라가지 않는다).

const CHANNEL_LINKS: Record<ContentChannel, string> = { instagram: 'https://www.instagram.com/keylink_official/' };
const CHANNELS = Object.keys(CONTENT_CHANNELS) as ContentChannel[];
const EMPTY: ContentInput = { channel: 'instagram', series: '', title: '', body: '', hashtags: '', imageNote: '', plannedDate: '' };
const MAX_EDGE = 1600; // 긴 변 1600px JPEG 로 줄여 올린다 (인스타 4:5 는 1280×1600)

const box: CSSProperties = { border: '1px solid #e8ecf3', borderRadius: 14, background: '#fff' };
const input: CSSProperties = { width: '100%', boxSizing: 'border-box', padding: '10px 12px', borderRadius: 10, border: '1px solid #e2e6ee', fontSize: 14, fontFamily: 'inherit', background: '#fff' };
const labelStyle: CSSProperties = { display: 'block', fontSize: 13, fontWeight: 700, color: '#33415a', marginBottom: 6 };
const hint: CSSProperties = { fontSize: 12, color: '#8a98ab', lineHeight: 1.6, wordBreak: 'keep-all' };
const btn = (bg: string, fg = '#fff', off = false): CSSProperties => ({ display: 'inline-flex', alignItems: 'center', gap: 6, padding: '8px 14px', borderRadius: 10, border: bg === '#fff' ? '1px solid #e2e6ee' : 'none', background: bg, color: fg, fontWeight: 700, fontSize: 13, cursor: off ? 'default' : 'pointer', whiteSpace: 'nowrap', opacity: off ? 0.5 : 1 });
const iconBtn = (off = false, fg = '#33415a'): CSSProperties => ({ border: '1px solid #e2e6ee', background: '#fff', color: fg, borderRadius: 8, padding: 6, cursor: off ? 'default' : 'pointer', opacity: off ? 0.35 : 1, display: 'grid', placeItems: 'center' });

const api = async (url: string, init: RequestInit = {}) => {
  const r = await adminFetch(url, init);
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || `요청 실패 (${r.status})`);
  return j;
};
const json = (method: string, body: unknown): RequestInit => ({ method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
const errText = (e: unknown) => (e instanceof Error ? e.message : '오류가 났어요');
const fmt = (ms: number | null) => { if (!ms) return ''; const d = new Date(ms); return `${d.getMonth() + 1}/${d.getDate()} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };
const inputOf = (p: ContentPost): ContentInput => ({ channel: p.channel, series: p.series, title: p.title, body: p.body, hashtags: p.hashtags, imageNote: p.imageNote, plannedDate: p.plannedDate });

async function shrink(file: File): Promise<Blob> {
  const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
  const scale = Math.min(1, MAX_EDGE / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('canvas');
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('toBlob'))), 'image/jpeg', 0.9));
}

function CopyButton({ value, label }: { value: string; label: string }) {
  const [done, setDone] = useState(false);
  return (
    <button type="button" disabled={!value} style={btn('#fff', '#33415a', !value)}
      onClick={async () => { await navigator.clipboard.writeText(value); setDone(true); setTimeout(() => setDone(false), 1500); }}>
      {done ? <Check size={14} /> : <Copy size={14} />} {done ? '복사했어요' : label}
    </button>
  );
}

// 글 내용 입력 칸 (새 글·고치기 공용). 글자 수와 해시태그 수를 바로 보여 준다.
function Fields({ v, set, series }: { v: ContentInput; set: (p: Partial<ContentInput>) => void; series: ContentSeries[] }) {
  const names = series.map((x) => x.name);
  const rule = CHANNEL_RULES[v.channel];
  const { length, tags } = contentCounts(v);
  const warnings = channelWarnings(v);
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      {CHANNELS.length > 1 && (
        <label><span style={labelStyle}>채널</span>
          <select value={v.channel} onChange={(e) => set({ channel: e.target.value as ContentChannel })} style={{ ...input, width: 'auto' }}>
            {CHANNELS.map((c) => <option key={c} value={c}>{CONTENT_CHANNELS[c]}</option>)}
          </select>
        </label>
      )}
      {(names.length > 0 || v.series) && (
        <label><span style={labelStyle}>시리즈</span>
          <select value={v.series} onChange={(e) => set({ series: e.target.value })} style={{ ...input, width: 'auto', maxWidth: '100%' }}>
            <option value="">시리즈 없음</option>
            {v.series && !names.includes(v.series) && <option value={v.series}>{v.series}</option>}
            {names.map((n) => <option key={n} value={n}>{n}</option>)}
          </select>
        </label>
      )}
      <label><span style={labelStyle}>제목</span>
        <input value={v.title} onChange={(e) => set({ title: e.target.value })} maxLength={CONTENT_LIMITS.title} placeholder="카드뉴스 제목이나 한 줄 요약" style={input} />
      </label>
      <label><span style={labelStyle}>{rule.textLabel} (본문)</span>
        <textarea value={v.body} onChange={(e) => set({ body: e.target.value })} maxLength={CONTENT_LIMITS.body} rows={8} style={{ ...input, resize: 'vertical', lineHeight: 1.6 }} />
      </label>
      <label><span style={labelStyle}>해시태그</span>
        <input value={v.hashtags} onChange={(e) => set({ hashtags: e.target.value })} onBlur={(e) => set({ hashtags: normalizeHashtags(e.target.value) })}
          maxLength={CONTENT_LIMITS.hashtags} placeholder="#부산소개팅 #키링크" style={input} />
      </label>
      <div style={{ ...hint, color: warnings.length ? '#c0392b' : '#8a98ab', fontWeight: warnings.length ? 700 : 400 }}>
        {rule.textLabel} {length.toLocaleString('ko-KR')} / {rule.textMax.toLocaleString('ko-KR')}자
        {rule.hashtagMax !== null && ` · 해시태그 ${tags} / ${rule.hashtagMax}개`}
        {warnings.map((w) => <div key={w}>⚠️ {w}</div>)}
      </div>
      <label><span style={labelStyle}>카드 구성 (장별 문구·그림 메모)</span>
        <textarea value={v.imageNote} onChange={(e) => set({ imageNote: e.target.value })} maxLength={CONTENT_LIMITS.imageNote} rows={5}
          placeholder={'1장: (표지) 문구 "..."\n2장: ...'} style={{ ...input, resize: 'vertical', lineHeight: 1.6 }} />
      </label>
      <label><span style={labelStyle}>올릴 예정일 (선택)</span>
        <input type="date" value={v.plannedDate} onChange={(e) => set({ plannedDate: e.target.value })} style={{ ...input, width: 'auto' }} />
      </label>
    </div>
  );
}

// 글에 붙인 이미지(카드뉴스): 올리기·순서 바꾸기·빼기·내려받기
function Images({ post, reload, fail }: { post: ContentPost; reload: () => Promise<void>; fail: (m: string) => void }) {
  const [busy, setBusy] = useState('');
  const [dragging, setDragging] = useState(false);
  const images = post.images;
  const fileName = `keylink-${post.plannedDate || post.id}`;

  const upload = async (files: File[]) => {
    const list = files.filter((f) => f.type.startsWith('image/'));
    if (!list.length) return;
    if (images.length + list.length > MAX_CONTENT_IMAGES) return fail(`이미지는 ${MAX_CONTENT_IMAGES}장까지예요 (지금 ${images.length}장).`);
    for (const [i, f] of list.entries()) {
      setBusy(`올리는 중 ${i + 1}/${list.length}`);
      let blob: Blob;
      try { blob = await shrink(f); } catch { fail(`${f.name} 파일을 열 수 없어요. JPG·PNG로 올려 주세요.`); break; }
      const fd = new FormData();
      fd.append('id', post.id);
      fd.append('image', new File([blob], 'image.jpg', { type: 'image/jpeg' }));
      try { await api('/api/admin/content/image', { method: 'POST', body: fd }); } catch (e) { fail(errText(e)); break; }
    }
    await reload();
    setBusy('');
  };
  const save = async (next: ContentImage[]) => {
    setBusy('저장 중');
    try { await api('/api/admin/content', json('PATCH', { id: post.id, images: next.map((x) => x.id) })); } catch (e) { fail(errText(e)); }
    await reload();
    setBusy('');
  };
  const move = (i: number, d: -1 | 1) => { const next = [...images]; [next[i], next[i + d]] = [next[i + d], next[i]]; void save(next); };
  const download = async (img: ContentImage, i: number) => {
    // 저장소 주소를 바로 받으면 새 탭으로 열리기만 해서, 같은 사이트의 이미지 중계 주소로 받아 파일로 저장한다
    const blob = await fetch('/api/proxy-image?url=' + encodeURIComponent(img.url)).then((r) => r.blob());
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `${fileName}-${i + 1}.jpg`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  };
  const downloadAll = async () => {
    for (const [i, img] of images.entries()) { await download(img, i); await new Promise((r) => setTimeout(r, 400)); } // 여러 파일 내려받기가 막히지 않게
  };

  return (
    <div onDragOver={(e) => { e.preventDefault(); setDragging(true); }} onDragLeave={() => setDragging(false)}
      onDrop={(e) => { e.preventDefault(); setDragging(false); void upload([...e.dataTransfer.files]); }}
      style={{ ...box, padding: 12, background: '#fbfcfe', outline: dragging ? '2px dashed #3b6fd8' : 'none' }}>
      <div style={{ fontSize: 13, fontWeight: 700, marginBottom: 10 }}>이미지 <span style={{ color: '#8a98ab', fontWeight: 400 }}>{images.length} / {MAX_CONTENT_IMAGES}장</span></div>
      {images.length > 0 && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(110px, 1fr))', gap: 10, marginBottom: 12 }}>
          {images.map((img, i) => (
            <div key={img.id}>
              <a href={img.url} target="_blank" rel="noreferrer" title="크게 보기" style={{ position: 'relative', display: 'block' }}>
                {/* eslint-disable-next-line @next/next/no-img-element -- 원본 비율 그대로, 저장소 주소 */}
                <img src={img.url} alt={`${i + 1}장`} style={{ display: 'block', width: '100%', borderRadius: 8, border: '1px solid #e8ecf3' }} />
                <span style={{ position: 'absolute', left: 6, bottom: 6, background: 'rgba(0,0,0,.6)', color: '#fff', borderRadius: 999, padding: '1px 8px', fontSize: 12, fontWeight: 700 }}>{i + 1}</span>
              </a>
              <div style={{ display: 'flex', gap: 4, marginTop: 6 }}>
                <button type="button" title="앞으로" disabled={i === 0 || !!busy} onClick={() => move(i, -1)} style={iconBtn(i === 0 || !!busy)}><ArrowLeft size={14} /></button>
                <button type="button" title="뒤로" disabled={i === images.length - 1 || !!busy} onClick={() => move(i, 1)} style={iconBtn(i === images.length - 1 || !!busy)}><ArrowRight size={14} /></button>
                <button type="button" title="내려받기" onClick={() => void download(img, i)} style={iconBtn()}><Download size={14} /></button>
                <button type="button" title="빼기" disabled={!!busy} style={{ ...iconBtn(!!busy, '#c0392b'), marginLeft: 'auto' }}
                  onClick={() => { if (confirm(`${i + 1}장을 뺄까요? 되돌릴 수 없어요.`)) void save(images.filter((x) => x.id !== img.id)); }}><X size={14} /></button>
              </div>
            </div>
          ))}
        </div>
      )}
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
        <label style={{ ...btn('#fff', '#3b6fd8', !!busy), pointerEvents: busy ? 'none' : 'auto' }}>
          {busy ? <Loader2 size={14} className="animate-spin" /> : <ImagePlus size={14} />} {busy || '이미지 올리기'}
          <input type="file" accept="image/*" multiple hidden onChange={(e) => { void upload([...(e.target.files ?? [])]); e.target.value = ''; }} />
        </label>
        {images.length > 0 && <button type="button" onClick={() => void downloadAll()} style={btn('#1f2a3d')}><Download size={14} /> {images.length}장 모두 내려받기</button>}
      </div>
      <div style={{ ...hint, marginTop: 8 }}>여러 장을 한 번에 고르거나 끌어다 놓을 수 있어요. 놓인 순서가 게시 순서예요. 올린 이미지는 주소를 아는 누구나 볼 수 있으니 공개해도 되는 그림만 올려 주세요.</div>
    </div>
  );
}

function PostCard({ post, series, open, toggle, reload, say, fail }: { post: ContentPost; series: ContentSeries[]; open: boolean; toggle: () => void; reload: () => Promise<void>; say: (m: string) => void; fail: (m: string) => void }) {
  const [v, setV] = useState<ContentInput>(inputOf(post));
  const [postUrl, setPostUrl] = useState('');
  const [busy, setBusy] = useState(false);
  const saved = inputOf(post);
  const dirty = (Object.keys(saved) as (keyof ContentInput)[]).some((k) => v[k] !== saved[k]);

  const run = async (fn: () => Promise<void>, done: string) => {
    setBusy(true);
    try { await fn(); await reload(); say(done); } catch (e) { fail(errText(e)); } finally { setBusy(false); }
  };
  const save = () => run(() => api('/api/admin/content', json('PATCH', { id: post.id, fields: v })), '저장했어요');
  // 고치던 내용이 있으면 함께 저장하고 상태를 바꾼다
  const setStatus = (status: ContentStatus, done: string) =>
    run(() => api('/api/admin/content', json('PATCH', { id: post.id, status, postUrl, ...(dirty ? { fields: v } : {}) })), done);
  const remove = () => { if (confirm('이 글과 이미지를 지울까요? 되돌릴 수 없어요.')) void run(() => api('/api/admin/content?id=' + encodeURIComponent(post.id), { method: 'DELETE' }), '지웠어요'); };

  const sub = post.status === 'posted' && post.postedAt ? `올림 ${fmt(post.postedAt)}` : post.plannedDate ? `올릴 예정일 ${post.plannedDate}` : '올릴 예정일 없음';
  return (
    <div style={{ ...box, overflow: 'hidden' }}>
      <button type="button" onClick={toggle} style={{ display: 'flex', width: '100%', gap: 10, alignItems: 'center', padding: '12px 14px', border: 'none', background: open ? '#f6f8fc' : '#fff', cursor: 'pointer', textAlign: 'left' }}>
        <span style={{ flex: '0 0 auto', fontSize: 11, fontWeight: 700, color: '#c13584', background: '#fdeef6', borderRadius: 999, padding: '2px 8px', whiteSpace: 'nowrap' }}>{CONTENT_CHANNELS[post.channel]}</span>
        <span style={{ flex: 1, minWidth: 0 }}>
          <span style={{ display: 'block', fontWeight: 700, fontSize: 14, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{post.title || post.body.split('\n')[0] || '(제목 없음)'}</span>
          <span style={{ display: 'block', fontSize: 12, color: '#8a98ab', marginTop: 2 }}>{post.series && <b style={{ color: '#3b6fd8', fontWeight: 700 }}>{post.series} · </b>}{sub} · 이미지 {post.images.length}장</span>
        </span>
        {open ? <ChevronUp size={16} color="#8a98ab" /> : <ChevronDown size={16} color="#8a98ab" />}
      </button>

      {open && (
        <div style={{ padding: 14, borderTop: '1px solid #f0f3f8', display: 'flex', flexDirection: 'column', gap: 14 }}>
          <Fields v={v} set={(p) => setV((x) => ({ ...x, ...p }))} series={series} />
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
            <button type="button" disabled={!dirty || busy} onClick={save} style={btn('#3b6fd8', '#fff', !dirty || busy)}>{busy ? '저장 중…' : dirty ? '저장' : '저장됨'}</button>
            {v.title && <CopyButton value={v.title} label="제목 복사" />}
            <CopyButton value={postText(v)} label="본문+해시태그 복사" />
            <a href={CHANNEL_LINKS[post.channel]} target="_blank" rel="noreferrer" style={{ ...btn('#fff', '#33415a'), textDecoration: 'none' }}><ExternalLink size={14} /> {CONTENT_CHANNELS[post.channel]} 열기</a>
          </div>

          <Images post={post} reload={reload} fail={fail} />

          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', borderTop: '1px solid #f0f3f8', paddingTop: 14 }}>
            {post.status === 'draft' && <button type="button" disabled={busy} onClick={() => setStatus('approved', '승인했어요')} style={btn('#2e9e5b', '#fff', busy)}><Check size={14} /> 승인</button>}
            {post.status !== 'posted' && (
              <>
                <input value={postUrl} onChange={(e) => setPostUrl(e.target.value)} type="url" maxLength={CONTENT_LIMITS.postUrl} placeholder="올린 게시물 주소 (선택)" style={{ ...input, flex: '1 1 200px', width: 'auto', minWidth: 0, padding: '8px 12px' }} />
                <button type="button" disabled={busy} onClick={() => setStatus('posted', '올림 완료로 옮겼어요')} style={btn('#1f2a3d', '#fff', busy)}>올림 완료</button>
              </>
            )}
            {post.status !== 'draft' && <button type="button" disabled={busy} onClick={() => setStatus('draft', '초안으로 되돌렸어요')} style={btn('#fff', '#33415a', busy)}><Undo2 size={14} /> 초안으로 되돌리기</button>}
            {post.postUrl && <a href={post.postUrl} target="_blank" rel="noreferrer" style={{ fontSize: 13, color: '#3b6fd8', fontWeight: 700 }}>올린 글 보기</a>}
            <button type="button" disabled={busy} onClick={remove} style={{ ...btn('#fff', '#c0392b', busy), marginLeft: 'auto' }}><Trash2 size={14} /> 지우기</button>
          </div>
        </div>
      )}
    </div>
  );
}

// 시리즈 설명서: 시리즈마다 장 구성·말투·규칙을 적어 둔다. AI 초안을 만들 때 고른 시리즈의 설명서가 그대로 쓰인다.
function SeriesEditor({ item, reload, say, fail, onDone }: { item: ContentSeries | null; reload: () => Promise<void>; say: (m: string) => void; fail: (m: string) => void; onDone?: () => void }) {
  const [name, setName] = useState(item?.name ?? '');
  const [guide, setGuide] = useState(item?.guide ?? '');
  const [busy, setBusy] = useState(false);
  const dirty = name !== (item?.name ?? '') || guide !== (item?.guide ?? '');
  const run = async (fn: () => Promise<unknown>, done: string) => {
    setBusy(true);
    try { await fn(); await reload(); say(done); onDone?.(); } catch (e) { fail(errText(e)); } finally { setBusy(false); }
  };
  const save = () => run(() => api('/api/admin/content/series', json(item ? 'PATCH' : 'POST', { id: item?.id, name, guide })), item ? '설명서를 저장했어요' : '시리즈를 넣었어요');
  const remove = () => { if (item && confirm(`"${item.name}" 시리즈 설명서를 지울까요? 이미 쓴 글은 그대로 남아요.`)) void run(() => api('/api/admin/content/series?id=' + encodeURIComponent(item.id), { method: 'DELETE' }), '시리즈를 지웠어요'); };
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      <input value={name} onChange={(e) => setName(e.target.value)} maxLength={SERIES_LIMITS.name} placeholder="시리즈 이름 (예: 소개팅 법정)" style={input} />
      <textarea value={guide} onChange={(e) => setGuide(e.target.value)} maxLength={SERIES_LIMITS.guide} rows={item ? 14 : 8}
        placeholder={'[한 줄 설명]\n[캐릭터]\n[장 구성]\n[말투]\n[주제 고르는 기준]\n[이미 다룬 것]\n[그림]'} style={{ ...input, resize: 'vertical', lineHeight: 1.6, fontSize: 13 }} />
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
        <button type="button" disabled={!dirty || busy || !name.trim() || !guide.trim()} onClick={save} style={btn('#3b6fd8', '#fff', !dirty || busy || !name.trim() || !guide.trim())}>{busy ? '저장 중…' : item ? (dirty ? '저장' : '저장됨') : '시리즈 넣기'}</button>
        <span style={hint}>{guide.length.toLocaleString('ko-KR')} / {SERIES_LIMITS.guide.toLocaleString('ko-KR')}자</span>
        {item && <button type="button" disabled={busy} onClick={remove} style={{ ...btn('#fff', '#c0392b', busy), marginLeft: 'auto' }}><Trash2 size={14} /> 지우기</button>}
      </div>
    </div>
  );
}

function SeriesManager({ series, reload, say, fail }: { series: ContentSeries[]; reload: () => Promise<void>; say: (m: string) => void; fail: (m: string) => void }) {
  const [open, setOpen] = useState(false);
  const [sel, setSel] = useState<string | null>(null); // 펼친 시리즈 번호, 'new' = 새 시리즈
  const [busy, setBusy] = useState(false);
  const seed = async () => {
    setBusy(true);
    try { const j = await api('/api/admin/content/series', json('POST', { seedDefaults: true })); await reload(); say(`기본 시리즈 ${j.added}개를 넣었어요`); } catch (e) { fail(errText(e)); } finally { setBusy(false); }
  };
  return (
    <div style={{ ...box, marginTop: 10, overflow: 'hidden' }}>
      <button type="button" onClick={() => setOpen((o) => !o)} style={{ display: 'flex', width: '100%', alignItems: 'center', justifyContent: 'space-between', padding: 14, border: 'none', background: '#fff', cursor: 'pointer', fontWeight: 800, fontSize: 14 }}>
        <span>시리즈 설명서 <span style={{ color: '#8a98ab', fontWeight: 400 }}>{series.length}</span></span>
        {open ? <ChevronUp size={16} color="#8a98ab" /> : <ChevronDown size={16} color="#8a98ab" />}
      </button>
      {open && (
        <div style={{ padding: 14, borderTop: '1px solid #f0f3f8', display: 'flex', flexDirection: 'column', gap: 8 }}>
          <div style={hint}>시리즈마다 장 구성·말투·규칙을 적어 두면, AI 초안을 만들 때 고른 시리즈의 설명서대로 글이 나와요. 새 회차를 올리면 &quot;이미 다룬 것&quot;에 한 줄 더해 주세요.</div>
          {series.length === 0 && <div><button type="button" disabled={busy} onClick={seed} style={btn('#1f2a3d', '#fff', busy)}>{busy ? '넣는 중…' : '기본 시리즈 7개 넣기'}</button></div>}
          {series.map((x) => (
            <div key={x.id} style={{ border: '1px solid #e8ecf3', borderRadius: 10, overflow: 'hidden' }}>
              <button type="button" onClick={() => setSel(sel === x.id ? null : x.id)} style={{ display: 'flex', width: '100%', alignItems: 'center', justifyContent: 'space-between', gap: 8, padding: '10px 12px', border: 'none', background: sel === x.id ? '#f6f8fc' : '#fff', cursor: 'pointer', fontWeight: 700, fontSize: 13, textAlign: 'left' }}>
                {x.name} {sel === x.id ? <ChevronUp size={15} color="#8a98ab" /> : <ChevronDown size={15} color="#8a98ab" />}
              </button>
              {sel === x.id && <div style={{ padding: 12, borderTop: '1px solid #f0f3f8' }}><SeriesEditor item={x} reload={reload} say={say} fail={fail} /></div>}
            </div>
          ))}
          {sel === 'new' ? (
            <div style={{ border: '1px solid #e8ecf3', borderRadius: 10, padding: 12 }}><SeriesEditor item={null} reload={reload} say={say} fail={fail} onDone={() => setSel(null)} /></div>
          ) : (
            <div><button type="button" onClick={() => setSel('new')} style={btn('#fff', '#3b6fd8')}>+ 새 시리즈</button></div>
          )}
        </div>
      )}
    </div>
  );
}

export default function AdminContentPage() {
  const [lists, setLists] = useState<Record<ContentStatus, ContentPost[]>>({ draft: [], approved: [], posted: [] });
  const [ai, setAi] = useState(false);
  const [series, setSeries] = useState<ContentSeries[]>([]);
  const [seriesId, setSeriesId] = useState('');
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState('');
  const [notice, setNotice] = useState('');
  const [openId, setOpenId] = useState<string | null>(null);
  const [writing, setWriting] = useState(false);
  const [draft, setDraft] = useState<ContentInput>(EMPTY);
  const [topic, setTopic] = useState('');
  const [notes, setNotes] = useState('');
  const [aiDate, setAiDate] = useState('');
  const [busy, setBusy] = useState('');

  const say = (m: string) => { setErr(''); setNotice(m); setTimeout(() => setNotice(''), 3500); };
  const fail = (m: string) => { setNotice(''); setErr(m); };

  const load = useCallback(async () => {
    try {
      const j = await api('/api/admin/content');
      setLists({ draft: j.draft || [], approved: j.approved || [], posted: j.posted || [] });
      setAi(!!j.ai);
      setSeries(j.series || []);
    } catch (e) { setErr(errText(e)); }
    finally { setLoading(false); }
  }, []);
  useEffect(() => { void load(); }, [load]);

  const create = async () => {
    setBusy('write');
    try {
      const j = await api('/api/admin/content', json('POST', draft));
      setDraft(EMPTY); setWriting(false); await load(); setOpenId(j.id); say('초안으로 저장했어요');
    } catch (e) { fail(errText(e)); } finally { setBusy(''); }
  };
  const makeDraft = async () => {
    setBusy('ai');
    try {
      const j = await api('/api/admin/content/draft', json('POST', { channel: 'instagram', topic, notes, plannedDate: aiDate, seriesId }));
      setTopic(''); setNotes(''); await load(); setOpenId(j.id);
      say(`AI 초안을 만들었어요${typeof j.costUsd === 'number' ? ` (이번 비용 약 $${j.costUsd.toFixed(3)})` : ''}`);
    } catch (e) { fail(errText(e)); } finally { setBusy(''); }
  };

  const section = (status: ContentStatus, sub: string) => {
    const posts = lists[status];
    return (
      <section style={{ marginTop: 26 }}>
        <h2 style={{ fontSize: 15, fontWeight: 800, margin: 0 }}>{CONTENT_STATUS[status]} <span style={{ color: '#8a98ab', fontWeight: 400 }}>{posts.length}</span></h2>
        <div style={{ ...hint, margin: '4px 0 10px' }}>{sub}</div>
        {posts.length === 0 ? (
          <div style={{ border: '1px dashed #dfe5ee', borderRadius: 14, padding: 20, textAlign: 'center', color: '#9fb0c5', fontSize: 13 }}>없어요.</div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {posts.map((p) => <PostCard key={p.id} post={p} series={series} open={openId === p.id} toggle={() => setOpenId(openId === p.id ? null : p.id)} reload={load} say={say} fail={fail} />)}
          </div>
        )}
      </section>
    );
  };

  return (
    <div style={{ padding: 24, maxWidth: 900, margin: '0 auto' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
        <Megaphone size={22} />
        <h1 style={{ fontSize: 20, fontWeight: 800, margin: 0 }}>홍보 콘텐츠</h1>
        <button type="button" onClick={() => { setLoading(true); void load(); }} style={{ ...btn('#fff', '#33415a'), marginLeft: 'auto' }}><RefreshCw size={15} /> 새로고침</button>
      </div>
      <div style={{ ...hint, fontSize: 13, color: '#67768b', marginTop: 8 }}>
        키링크 홍보 글(카드뉴스 등)을 초안 → 승인 → 올림 완료 순서로 관리해요. 지금은 글을 복사하고 이미지를 내려받아 인스타그램에 직접 올린 뒤 &quot;올림 완료&quot;를 눌러요. 이 화면에서 인스타그램에 자동으로 올라가는 일은 없어요.
      </div>
      {err && <div style={{ marginTop: 12, color: '#c0392b', fontWeight: 700, wordBreak: 'keep-all' }}>⚠️ {err}</div>}
      {notice && <div style={{ marginTop: 12, color: '#2e9e5b', fontWeight: 700 }}>{notice}</div>}

      <div style={{ ...box, background: '#fbfcfe', padding: 14, marginTop: 16, display: 'flex', flexDirection: 'column', gap: 10 }}>
        <b style={{ fontSize: 14, display: 'flex', alignItems: 'center', gap: 6 }}><Sparkles size={16} /> AI 초안 만들기</b>
        {ai ? (
          <>
            <div style={hint}>주제와 메모를 주면 제목·캡션·해시태그·카드 구성을 채운 초안을 만들어요. 만들 때마다 키링크 서버의 AI 사용료가 나가요 (한 번에 200~400원쯤).</div>
            {series.length > 0 && (
              <select value={seriesId} onChange={(e) => setSeriesId(e.target.value)} style={{ ...input, width: 'auto', maxWidth: '100%' }}>
                <option value="">시리즈 없이 (일반 홍보 글)</option>
                {series.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
              </select>
            )}
            <input value={topic} onChange={(e) => setTopic(e.target.value)} maxLength={300} placeholder="주제 (예: 첫 만남에 연봉을 물어봤습니다)" style={input} />
            <textarea value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={1500} rows={3} placeholder="메모 (선택): 꼭 넣을 이야기, 말투, 길이 등" style={{ ...input, resize: 'vertical' }} />
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
              <input type="date" value={aiDate} onChange={(e) => setAiDate(e.target.value)} title="올릴 예정일 (선택)" style={{ ...input, width: 'auto' }} />
              <button type="button" disabled={!topic.trim() || !!busy} onClick={makeDraft} style={btn('#3b6fd8', '#fff', !topic.trim() || !!busy)}>
                {busy === 'ai' ? <><Loader2 size={14} className="animate-spin" /> 만드는 중 (1분쯤)…</> : <><Sparkles size={14} /> 초안 만들기</>}
              </button>
            </div>
          </>
        ) : (
          <div style={hint}>아직 꺼져 있어요 (글 쓰는 지침 확인 전이거나 서버에 AI 키가 없어요). 아래 &quot;직접 쓰기&quot;로 넣을 수 있어요.</div>
        )}
      </div>

      <SeriesManager series={series} reload={load} say={say} fail={fail} />

      <div style={{ ...box, marginTop: 10, overflow: 'hidden' }}>
        <button type="button" onClick={() => setWriting((w) => !w)} style={{ display: 'flex', width: '100%', alignItems: 'center', justifyContent: 'space-between', padding: 14, border: 'none', background: '#fff', cursor: 'pointer', fontWeight: 800, fontSize: 14 }}>
          직접 쓰기 {writing ? <ChevronUp size={16} color="#8a98ab" /> : <ChevronDown size={16} color="#8a98ab" />}
        </button>
        {writing && (
          <div style={{ padding: 14, borderTop: '1px solid #f0f3f8', display: 'flex', flexDirection: 'column', gap: 14 }}>
            <Fields v={draft} set={(p) => setDraft((x) => ({ ...x, ...p }))} series={series} />
            <div><button type="button" disabled={!!busy} onClick={create} style={btn('#3b6fd8', '#fff', !!busy)}>{busy === 'write' ? '저장 중…' : '초안으로 저장'}</button></div>
          </div>
        )}
      </div>

      {loading ? (
        <div style={{ padding: 30, textAlign: 'center', color: '#9fb0c5' }}><Loader2 className="animate-spin" style={{ display: 'inline' }} size={18} /> 불러오는 중…</div>
      ) : (
        <>
          {section('draft', '읽고 고친 뒤 승인해요.')}
          {section('approved', '글을 복사하고 이미지를 내려받아 올린 뒤 "올림 완료"를 눌러요.')}
          {section('posted', '올림 완료로 표시한 글이에요.')}
        </>
      )}
    </div>
  );
}
