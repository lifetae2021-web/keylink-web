'use client';

import { X, User, ShieldCheck, Phone, Camera, MapPin, Briefcase, Users2, Wine, Cigarette, Info, Coffee, Heart, HeartOff, Calendar, Ruler, Weight, ExternalLink, History, AlertCircle, CheckCircle, ChevronLeft, ChevronRight, ClipboardList, KeyRound, Copy, MessageSquare, Mail, Upload } from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import { format } from 'date-fns';
import { db, auth, storage } from '@/lib/firebase';
import { getIdToken } from 'firebase/auth';
import { doc, updateDoc, collection, query, where, getDocs } from 'firebase/firestore';
import { ref, uploadString, getDownloadURL } from 'firebase/storage';
import toast from 'react-hot-toast';
import { useState, useEffect, useRef } from 'react';
import AdminNotesSection from './AdminNotesSection';
import AdminPointsSection from './AdminPointsSection';
import MagnifierImage from '@/components/ui/MagnifierImage';
import { createPortal } from 'react-dom';

interface UserProfileModalProps {
  user: any;
  isOpen: boolean;
  onClose: () => void;
  onUserUpdate?: (updatedUser: any) => void;
  openProof?: boolean;
}

// 유저 정보 수정 알림에 표시할 변경 항목 이름
const LOG_FIELD_LABELS: Record<string, string> = {
  name: '이름',
  gender: '성별',
  birthDate: '생년월일',
  phone: '연락처',
  workplace: '회사명/직무',
  employmentProof: '재직 서류',
  photos: '사진',
  verification_revoked: '인증 상태',
  profile: '프로필 저장',
  instaId: '인스타그램',
  height: '키',
  weight: '몸무게',
  residence: '거주지',
  smoking: '흡연',
  drinking: '음주',
  religion: '종교',
  drink: '선호 음료',
  idealType: '이상형',
  nonIdealType: '비선호 유형',
  etc: '기타',
  avoidList: '지인 회피',
  avoidAcquaintance: '지인 회피(기존)',
};

// ── 전화번호 액션 팝업
const PhoneActionBadge = ({ phone }: { phone: string }) => {
  const [isOpen, setIsOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const popupRef = useRef<HTMLDivElement>(null);
  const [coords, setCoords] = useState({ top: 0, left: 0 });

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        containerRef.current && !containerRef.current.contains(target) &&
        (!popupRef.current || !popupRef.current.contains(target))
      ) {
        setIsOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const handleToggle = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (!isOpen) {
      if (containerRef.current) {
        const rect = containerRef.current.getBoundingClientRect();
        const popupHeight = 120;
        const spaceBelow = window.innerHeight - rect.bottom;

        let top = rect.bottom + 4;
        if (spaceBelow < popupHeight && rect.top > popupHeight) {
          top = rect.top - popupHeight - 4;
        }
        setCoords({ top, left: rect.left });
      }
      setIsOpen(true);
    } else {
      setIsOpen(false);
    }
  };

  const handleCopy = () => {
    if (!phone) return;
    navigator.clipboard.writeText(phone);
    toast.success("번호가 복사되었습니다.");
    setIsOpen(false);
  };

  return (
    <div className="relative inline-block" ref={containerRef}>
      <button 
        onClick={handleToggle}
        className="flex items-center gap-1 text-slate-800 hover:text-blue-600 transition-colors"
      >
        {phone || "-"}
      </button>
      {isOpen && phone && typeof document !== 'undefined' && createPortal(
        <div 
          ref={popupRef}
          style={{ position: 'fixed', top: coords.top, left: coords.left }}
          className="bg-white border border-slate-200 rounded-lg shadow-lg z-[99999] flex flex-col py-1 min-w-[120px] animate-in fade-in zoom-in-95 duration-100"
        >
          <a href={`tel:${phone}`} onClick={() => setIsOpen(false)} className="flex items-center gap-2 px-3 py-2 text-sm text-slate-700 hover:bg-slate-50 transition-colors">
            <Phone size={14} className="text-blue-500" /> 통화 연결
          </a>
          <a href={`sms:${phone}`} onClick={() => setIsOpen(false)} className="flex items-center gap-2 px-3 py-2 text-sm text-slate-700 hover:bg-slate-50 transition-colors">
            <MessageSquare size={14} className="text-emerald-500" /> 문자 전송
          </a>
          <button onClick={handleCopy} className="flex items-center gap-2 px-3 py-2 text-sm text-slate-700 hover:bg-slate-50 transition-colors text-left w-full">
            <Copy size={14} className="text-slate-500" /> 번호 복사
          </button>
        </div>,
        document.body
      )}
    </div>
  );
};

// ── 상세 정보 행 (마이페이지 스타일)
// compact: 2칸 배치용 — 칸이 좁으면(@container 576px 미만) 아이콘을 빼고 값을 한 줄로(넘치면 … + 마우스 올리면 전체)
const DetailRow = ({ label, value, icon: Icon, valueNode, compact }: { label: string; value?: string | number | null; icon: any; valueNode?: React.ReactNode; compact?: boolean }) => {
  const isEmpty = !value && !valueNode || value === '미입력';
  return (
    <div className={`flex items-center border-b border-slate-50 last:border-0 group min-w-0 ${compact ? 'py-3 @xl:py-4' : 'py-4'}`}>
      <div className={`w-10 h-10 rounded-xl bg-slate-50 items-center justify-center flex-shrink-0 group-hover:bg-[#FF7E7E]/10 transition-colors ${compact ? 'hidden @xl:flex' : 'flex'}`}>
        <Icon size={18} className="text-slate-400 group-hover:text-[#FF7E7E] transition-colors" />
      </div>
      <div className={`flex-1 min-w-0 ${compact ? '@xl:ml-4' : 'ml-4'}`}>
        <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest whitespace-nowrap">{label}</p>
        <div
          title={compact && !isEmpty && typeof value !== 'object' ? String(value ?? '') : undefined}
          className={`text-[0.92rem] font-bold mt-0.5 ${compact ? 'whitespace-nowrap overflow-hidden text-ellipsis' : ''} ${isEmpty ? 'text-slate-300 italic font-normal' : 'text-slate-800'}`}>
          {isEmpty ? '미입력' : (valueNode || value)}
        </div>
      </div>
    </div>
  );
};

// ── 긴 텍스트 박스
const TextBox = ({ label, value, icon: Icon, color }: { label: string; value?: string; icon: any; color: string }) => {
  const isEmpty = !value || value === '미입력';
  return (
    <div className="space-y-3">
      <div className="flex items-center gap-2">
        <Icon size={14} style={{ color }} />
        <span className="text-[11px] font-black uppercase tracking-widest" style={{ color }}>{label}</span>
      </div>
      <div className={`p-4 rounded-2xl text-[0.88rem] leading-relaxed font-semibold border ${isEmpty ? 'bg-slate-50 border-slate-100 text-slate-300 italic' : 'bg-white border-slate-200 text-slate-700 shadow-sm'}`}>
        {isEmpty ? '작성된 내용이 없습니다.' : value}
      </div>
    </div>
  );
};

export default function UserProfileModal({ user: initialUser, isOpen, onClose, onUserUpdate, openProof }: UserProfileModalProps) {
  const [user, setUser] = useState(initialUser);
  const [isUpdating, setIsUpdating] = useState(false);
  const [isResettingPw, setIsResettingPw] = useState(false);
  const [tempPassword, setTempPassword] = useState<string | null>(null);
  const [photoIndex, setPhotoIndex] = useState(0);
  const [privateAppPhotos, setPrivateAppPhotos] = useState<string[]>([]);
  const [showProofPopup, setShowProofPopup] = useState(false);
  const [imgError, setImgError] = useState(false); // v11.3.1: 이미지 로드 실패 처리
  const [brokenPhotos, setBrokenPhotos] = useState<Record<number, boolean>>({});
  // v11.1.0: 참가 이력 출석 관리
  const [userApps, setUserApps] = useState<any[]>([]);
  const [appsLoading, setAppsLoading] = useState(false);
  const [sessionsMap, setSessionsMap] = useState<Record<string, any>>({});
  const [summariesMap, setSummariesMap] = useState<Record<string, any>>({});
  // 재직증명서 업로드 (관리자)
  const [isUploadingProof, setIsUploadingProof] = useState(false);
  const proofInputRef = useRef<HTMLInputElement>(null);

  // 목록의 "서류첨부" 뱃지에서 열면 재직 서류 팝업을 바로 표시
  useEffect(() => {
    setShowProofPopup(isOpen && !!openProof);
  }, [isOpen, openProof]);

  // v11.2.0: user 로컬 상태 변화를 감지하여 부모 userMap도 실시간 갱신
  // 콜백 함수를 Ref로 관리하여 dependency 목록에서 제외함으로써 무한 렌더링 루프를 원천 방지합니다.
  const onUserUpdateRef = useRef(onUserUpdate);
  useEffect(() => {
    onUserUpdateRef.current = onUserUpdate;
  }, [onUserUpdate]);

  useEffect(() => {
    if (user && onUserUpdateRef.current) {
      onUserUpdateRef.current(user);
    }
  }, [user]);

  // Sync state with props when modal opens or user changes
  useEffect(() => {
    if (!initialUser || !isOpen) return;

    // v8.15.1: 프로필 모달 오픈 시 최신 데이터 실시간 조회 (캐시 문제 해결)
    const userId = initialUser.id || initialUser.uid;
    if (!userId) {
      setUser(initialUser);
      return;
    }

    const fetchLatest = async () => {
      try {
        const { getDoc, doc } = await import('firebase/firestore');
        const snap = await getDoc(doc(db, 'users', userId));
        if (snap.exists()) {
          setUser({ id: snap.id, ...snap.data() });
        } else {
          setUser(initialUser);
        }
      } catch (e) {
        console.error("Error fetching latest user data:", e);
        setUser(initialUser);
      }
    };

    // v11.1.0: 참가 이력 불러오기
    const fetchUserApps = async () => {
      setAppsLoading(true);
      try {
        const { collection: col, query: q, where: wh, getDocs: gd, orderBy } = await import('firebase/firestore');
        const snap = await gd(q(col(db, 'applications'), wh('userId', '==', userId)));
        const apps = snap.docs
          .map(d => ({ id: d.id, ...d.data() } as any))
          .filter((a: any) => a.status === 'confirmed' || !!a.attendanceStatus)
          .sort((a: any, b: any) => {
            const ta = a.appliedAt?.toDate?.() || new Date(0);
            const tb = b.appliedAt?.toDate?.() || new Date(0);
            return tb.getTime() - ta.getTime();
          });
        setUserApps(apps);
      } catch (e) {
        console.error('Error fetching user applications:', e);
      } finally {
        setAppsLoading(false);
      }
    };

    const fetchSessions = async () => {
      try {
        const { collection: col, getDocs: gd } = await import('firebase/firestore');
        const [snap, summariesSnap] = await Promise.all([
          gd(col(db, 'sessions')),
          gd(col(db, 'matchingSummaries'))
        ]);
        const mapping: Record<string, any> = {};
        snap.docs.forEach(d => {
          mapping[d.id] = d.data();
        });
        setSessionsMap(mapping);
        
        const sumMap: Record<string, any> = {};
        summariesSnap.docs.forEach(d => {
          sumMap[d.id] = d.data();
        });
        setSummariesMap(sumMap);
      } catch (e) {
        console.error('Error fetching sessions:', e);
      }
    };

    fetchLatest();
    fetchUserApps();
    fetchSessions();
    setPhotoIndex(0);
    setPrivateAppPhotos([]);
    setBrokenPhotos({});  // v11.3.2: 모달 열릴 때마다 broken 상태 초기화
  }, [initialUser, isOpen]);

  // v8.15.9: users 콬렉션에 사진이 없으면 applications, private_applications에서 보완
  useEffect(() => {
    if (!isOpen || !initialUser) return;
    const uid = initialUser.uid || initialUser.id;
    if (!uid) return;
    const existingPhotos = [
      ...(Array.isArray(initialUser.photos) ? initialUser.photos : []),
      ...(Array.isArray(initialUser.profilePhotos) ? initialUser.profilePhotos : []),
      ...(Array.isArray(initialUser.facePhotos) ? initialUser.facePhotos : []),
    ].filter(u => u && u !== 'null' && u !== 'undefined');
    if (existingPhotos.length === 0) {
      // applications 컬렉션도 함께 조회
      const q1 = query(collection(db, 'applications'), where('userId', '==', uid));
      const q2 = query(collection(db, 'private_applications'), where('userId', '==', uid));
      Promise.all([getDocs(q1), getDocs(q2)]).then(([snap1, snap2]) => {
        const allPhotos: string[] = [];
        [...snap1.docs, ...snap2.docs].forEach(doc => {
          const appData = doc.data();
          const appPhotos = Array.isArray(appData.photos)
            ? appData.photos.filter((u: any) => u && u !== 'null' && u !== 'undefined')
            : [];
          allPhotos.push(...appPhotos);
        });
        // 중복 제거
        const unique = Array.from(new Set(allPhotos));
        if (unique.length > 0) setPrivateAppPhotos(unique);
      });
    }
  }, [isOpen, initialUser]);

  // 모달 열릴 때 모든 사진 preload
  useEffect(() => {
    if (isOpen && initialUser) {
      const imgs: string[] = [
        ...(Array.isArray(initialUser.photos) ? initialUser.photos : []),
        ...(!Array.isArray(initialUser.photos) && (initialUser.photoUrl || initialUser.photoURL) ? [initialUser.photoUrl || initialUser.photoURL] : []),
      ].filter(Boolean);
      imgs.forEach((src) => { const img = new Image(); img.src = src; });
    }
  }, [isOpen, initialUser]);

  if (!user) return null;

  const handleToggleVerify = async () => {
    if (isUpdating) return;
    setIsUpdating(true);
    try {
      const newStatus = !user.isVerified;
      const userRef = doc(db, 'users', user.uid || user.id);
      const updateData: any = {
        isVerified: newStatus,
        status: newStatus ? 'verified' : 'rejected'
      };

      await updateDoc(userRef, updateData);
      setUser((prev: any) => ({ ...prev, ...updateData }));
      toast.success(newStatus ? '재직 인증 및 승인이 완료되었습니다.' : '반려 처리되었습니다.');
    } catch (error) {
      console.error(error);
      toast.error('상태 변경에 실패했습니다.');
    } finally {
      setIsUpdating(false);
    }
  };

  // 관리자 재직증명서 업로드 핸들러
  const handleAdminProofUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const uid = user.uid || user.id;
    if (!uid) { toast.error('회원 UID를 찾을 수 없습니다.'); return; }
    setIsUploadingProof(true);
    try {
      const reader = new FileReader();
      reader.onload = async (ev) => {
        const dataUrl = ev.target?.result as string;
        const fileExt = file.name.split('.').pop() || 'jpg';
        const storageRef = ref(storage, `verification_proofs/${uid}/${Date.now()}.${fileExt}`);
        await uploadString(storageRef, dataUrl, 'data_url');
        const downloadUrl = await getDownloadURL(storageRef);
        const userRef = doc(db, 'users', uid);
        await updateDoc(userRef, { employmentProof: downloadUrl });
        setUser((prev: any) => ({ ...prev, employmentProof: downloadUrl }));
        toast.success('재직증명서가 성공적으로 업로드되었습니다.');
        setIsUploadingProof(false);
      };
      reader.readAsDataURL(file);
    } catch (error) {
      console.error(error);
      toast.error('업로드에 실패했습니다.');
      setIsUploadingProof(false);
    }
    // 같은 파일 재업로드 허용
    e.target.value = '';
  };

  const handleResetPassword = async () => {
    const targetUid = user.uid || user.id;
    if (!targetUid) {
      toast.error('회원 UID를 찾을 수 없습니다.');
      return;
    }
    if (!window.confirm(`[${user.name}] 님의 비밀번호를 임시 비밀번호로 초기화하시겠습니까?\n초기화 후 임시 비밀번호를 회원에게 직접 전달해야 합니다.`)) return;

    setIsResettingPw(true);
    try {
      const currentUser = auth.currentUser;
      if (!currentUser) throw new Error('관리자 로그인이 필요합니다.');
      const idToken = await getIdToken(currentUser);

      const res = await fetch('/api/admin/users/reset-password', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${idToken}`,
        },
        body: JSON.stringify({ uid: targetUid }),
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.error || '오류가 발생했습니다.');

      setTempPassword(data.tempPassword);
      toast.success('임시 비밀번호가 생성되었습니다.');
    } catch (error: any) {
      console.error(error);
      toast.error(error.message || '비밀번호 초기화에 실패했습니다.');
    } finally {
      setIsResettingPw(false);
    }
  };

  const handleApproveWorkplace = async (latestWorkplace?: string) => {
    if (isUpdating) return;
    setIsUpdating(true);
    try {
      const userRef = doc(db, 'users', user.uid || user.id);
      // 회사명/직무가 실제로 바뀐 기록이 있을 때만 직업을 갱신하고, 아니면 승인 처리만 한다
      const updateData: any = latestWorkplace
        ? { admin_job: latestWorkplace, job: latestWorkplace, isJobReviewed: true }
        : { isJobReviewed: true };

      await updateDoc(userRef, updateData);
      setUser((prev: any) => ({ ...prev, ...updateData }));
      toast.success(latestWorkplace ? '유저가 입력한 직업이 마스터 정보로 반영되고 승인되었습니다.' : '변경 내용을 확인하고 승인했습니다.');
    } catch (error) {
      console.error(error);
      toast.error('직업 마스터 반영에 실패했습니다.');
    } finally {
      setIsUpdating(false);
    }
  };

  const age = user.birthDate
    ? new Date().getFullYear() - parseInt(user.birthDate.split('-')[0]) + 1
    : null;

  // 알림창에는 실제로 바뀐 항목만 표시 (값 변경 없이 저장만 한 'profile' 기록은 제외)
  const changeLogs: any[] = (user?.user_logs || []).filter((l: any) => l.field !== 'profile');

  const photos: string[] = [
    ...(Array.isArray(user.photos) ? user.photos : []),
    ...(Array.isArray(user.profilePhotos) ? user.profilePhotos : []),
    ...(Array.isArray(user.facePhotos) ? user.facePhotos : []),
    ...(Array.isArray(user.bodyPhotos) ? user.bodyPhotos : []),
    ...(Array.isArray(user.fullBodyPhotos) ? user.fullBodyPhotos : []),
    // v11.3.3: photos 배열 유무와 관계없이 항상 단일 URL도 포함 (중복은 Set으로 제거)
    ...(user.photoUrl ? [user.photoUrl] : []),
    ...(user.photoURL ? [user.photoURL] : []),
    ...privateAppPhotos,
  ]
    .filter(url => Boolean(url) && url !== 'null' && url !== 'undefined' && typeof url === 'string' && url.trim() !== '')
    .filter((url, idx, arr) => arr.indexOf(url) === idx); // 중복 제거
  
  // v11.3.5: 채현준 회원 사진 강제 오버라이드 (HEIC 오류 임시 조치)
  if (user?.name === '채현준') {
    photos[0] = '/temp_chae.jpg';
  }
  
  const currentPhoto = photos[photoIndex] || null;
  console.log('[DEBUG] User name:', user?.name, 'Photos:', photos, 'Current:', currentPhoto);

  return (
    <AnimatePresence>
      {isOpen && (
        <div className="fixed inset-0 z-[10000] flex items-center justify-center p-4">
          {/* Overlay */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
            className="absolute inset-0 bg-slate-900/60 backdrop-blur-sm"
          />

          {/* Modal */}
          <motion.div
            initial={{ opacity: 0, scale: 0.98, y: 20 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.98, y: 20 }}
            className="relative w-full max-w-xl max-h-[90vh] overflow-hidden bg-white border border-slate-200 rounded-[2.5rem] shadow-2xl flex flex-col"
          >
            {/* Header Area */}
            <div className="absolute top-6 right-6 z-30">
              <button
                onClick={onClose}
                className="p-2.5 rounded-full bg-white/80 backdrop-blur-md text-slate-400 hover:text-slate-800 transition-all border border-slate-200 shadow-sm"
              >
                <X size={20} />
              </button>
            </div>

            <div className="overflow-y-auto kl-scrollbar pb-12">

              {/* Profile Image & Name Section */}
              <div className="relative h-96 bg-slate-100 border-b border-slate-100 overflow-hidden">
                {currentPhoto && !brokenPhotos[photoIndex] ? (
                  <MagnifierImage
                    key={currentPhoto}
                    src={currentPhoto}
                    alt={user.name}
                    onError={() => setBrokenPhotos(prev => ({ ...prev, [photoIndex]: true }))}
                  />
                ) : (
                  <div className="w-full h-full flex flex-col items-center justify-center bg-slate-50 p-6 text-center break-all">
                    <User size={40} strokeWidth={1} className="text-slate-300 mb-2" />
                    <p className="text-xs text-rose-500 font-bold mb-1">
                      PC 브라우저에서 지원하지 않는 포맷(예: HEIC)이거나 로드 실패
                    </p>
                    <a 
                      href={currentPhoto || '#'} 
                      target="_blank" 
                      rel="noopener noreferrer"
                      className="text-[10px] text-blue-500 hover:text-blue-700 underline font-mono select-all bg-white p-2 rounded border border-slate-200 mt-2"
                    >
                      {currentPhoto ? '새 탭에서 원본 사진 열기' : 'URL 없음'}
                    </a>
                  </div>
                )}

                {/* 슬라이더 화살표 */}
                {photos.length > 1 && (
                  <>
                    <button
                      onClick={() => setPhotoIndex((i) => (i - 1 + photos.length) % photos.length)}
                      className="absolute left-3 top-1/2 -translate-y-1/2 z-20 p-1.5 rounded-full bg-white/70 backdrop-blur-sm text-slate-700 hover:bg-white transition-all shadow"
                    >
                      <ChevronLeft size={18} />
                    </button>
                    <button
                      onClick={() => setPhotoIndex((i) => (i + 1) % photos.length)}
                      className="absolute right-3 top-1/2 -translate-y-1/2 z-20 p-1.5 rounded-full bg-white/70 backdrop-blur-sm text-slate-700 hover:bg-white transition-all shadow"
                    >
                      <ChevronRight size={18} />
                    </button>
                    {/* 페이지 dot */}
                    <div className="absolute top-3 left-1/2 -translate-x-1/2 z-20 flex gap-1.5">
                      {photos.map((_, i) => (
                        <button
                          key={i}
                          onClick={() => setPhotoIndex(i)}
                          className={`w-1.5 h-1.5 rounded-full transition-all ${i === photoIndex ? 'bg-white scale-125' : 'bg-white/50'}`}
                        />
                      ))}
                    </div>
                  </>
                )}

              </div>

              {/* 이름 / 기본 정보 */}
              <div className="px-8 pt-6 pb-2 border-b border-slate-100">
                <div className="flex items-center gap-3 mb-2">
                  <h3 className="text-3xl font-black text-slate-900 tracking-tight">{user.name || '이름 없음'}</h3>
                  <button
                    type="button"
                    onClick={() => document.getElementById('admin-points-section')?.scrollIntoView({ behavior: 'smooth', block: 'start' })}
                    className="inline-flex items-center gap-1 bg-orange-50 border border-orange-100 text-orange-500 rounded-full px-2.5 py-0.5 text-xs font-black hover:bg-orange-100 transition-colors"
                    title="포인트 내역 보기"
                  >
                    🪙 {(user.points || 0).toLocaleString()}P
                  </button>
                  {user.isVerified && (
                    <span className="inline-flex items-center gap-1 bg-emerald-500 text-white rounded-full px-2.5 py-0.5 text-[10px] font-bold shadow-sm">
                      <ShieldCheck size={11} fill="white" /> 인증 완료
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-2 text-sm font-bold mb-2">
                  <span className={user.gender === 'male' ? 'text-blue-600 bg-blue-50 px-2 py-0.5 rounded-md' : 'text-rose-600 bg-rose-50 px-2 py-0.5 rounded-md'}>
                    {user.gender === 'male' ? '남성' : '여성'}
                  </span>
                  <span className="text-slate-400">/</span>
                  <span className="text-slate-700">{user.birthDate ? `${user.birthDate.includes('-') ? user.birthDate.split('-')[0].slice(-2) : (user.birthDate.length === 8 ? user.birthDate.slice(2, 4) : user.birthDate.slice(0, 2))}년생` : '??'}</span>
                </div>
              </div>

              {/* Detail Content */}
              <div className="px-8 pt-8 space-y-10">

                {/* v8.8.8: Audit Logs & Master Data Reflection */}
                {(!user.isJobReviewed && changeLogs.length > 0) && (
                  <div className="bg-rose-50 border border-rose-200 rounded-3xl p-5 mb-6">
                    <div className="flex items-center gap-2 mb-3">
                      <AlertCircle size={18} className="text-rose-500" />
                      <h4 className="text-[0.95rem] font-black text-rose-600 tracking-tight">유저 정보 수정 알림</h4>
                    </div>
                    <p className="text-xs text-rose-500/80 font-bold mb-4">
                      유저가 본인의 프로필 정보를 수정했습니다. 아래 변경 내용을 확인해 주세요. '회사명/직무'가 바뀌었다면 라인업 화면에 공개할 마스터 직업에 편입시켜 주세요.
                    </p>
                    <div className="space-y-2 mb-4 max-h-80 overflow-y-auto pr-1">
                      {[...changeLogs].sort((a: any, b: any) => String(b.changedAt || '').localeCompare(String(a.changedAt || ''))).slice(0, 15).map((log: any, idx: number) => (
                        <div key={idx} className="bg-white rounded-xl p-3 shadow-sm border border-rose-100">
                          <div className="flex items-center justify-between gap-2 mb-1.5">
                            <span className="text-[10px] font-bold text-slate-400">{log.changedAt ? new Date(log.changedAt).toLocaleString() : '최근'}</span>
                            <span className="shrink-0 text-[10px] font-black text-rose-500 bg-rose-50 px-2 py-0.5 rounded-full whitespace-nowrap">
                              {LOG_FIELD_LABELS[log.field] || log.field || '변경'}
                            </span>
                          </div>
                          <p className="text-[0.82rem] font-bold leading-snug break-words">
                            <span className="line-through text-slate-400">{log.oldValue || '비어있음'}</span>
                            <span className="text-rose-300 mx-1.5">→</span>
                            <span className="text-rose-600">{log.newValue || '비어있음'}</span>
                          </p>
                        </div>
                      ))}
                    </div>

                    <button
                      onClick={() => handleApproveWorkplace(
                        [...changeLogs].reverse().find((l: any) => l.field === 'workplace' && l.newValue && l.newValue !== '미입력')?.newValue
                      )}
                      disabled={isUpdating}
                      className="w-full flex items-center justify-center gap-2 py-3 px-4 rounded-xl bg-rose-500 hover:bg-rose-600 text-white font-black text-[0.85rem] leading-tight transition-all shadow-md shadow-rose-200"
                    >
                      <CheckCircle size={16} className="shrink-0" />
                      <span className="text-center break-keep">
                        {changeLogs.some((l: any) => l.field === 'workplace') ? '변경 내용 마스터 데이터에 반영 및 승인' : '변경 내용 확인 완료 및 승인'}
                      </span>
                    </button>
                  </div>
                )}

                {/* 1. 핵심 연락 정보 */}
                <div className="bg-slate-50/50 border border-slate-100 rounded-[2rem] p-6 space-y-1">
                  <DetailRow label="연락처" value={user.phone} valueNode={user.phone ? <PhoneActionBadge phone={user.phone} /> : undefined} icon={Phone} />
                  <DetailRow 
                    label="카카오 이메일" 
                    value={user.kakaoEmail} 
                    valueNode={!user.kakaoEmail ? <span className="text-slate-400 italic text-xs">미수집 (재로그인 시 수집됨)</span> : undefined} 
                    icon={Mail} 
                  />
                  <DetailRow label="인스타그램" value={user.instaId} icon={Camera} />
                  <DetailRow label="거주지" value={user.residence || user.location} icon={MapPin} />

                {/* 비밀번호 재설정 */}
                  <div className="flex items-center justify-between py-4 border-t border-slate-100 mt-1">
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-10 h-10 rounded-xl bg-slate-50 flex items-center justify-center shrink-0">
                        <KeyRound size={18} className="text-slate-400" />
                      </div>
                      <div className="min-w-0">
                        <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest whitespace-nowrap">비밀번호 초기화</p>
                        <p className="text-[0.75rem] font-bold text-slate-400 mt-0.5 whitespace-nowrap">임시 비밀번호 발급</p>
                      </div>
                    </div>
                    <button
                      onClick={handleResetPassword}
                      disabled={isResettingPw}
                      className="flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-black whitespace-nowrap shrink-0 transition-all bg-amber-50 text-amber-600 hover:bg-amber-100 border border-amber-200 disabled:opacity-40 disabled:cursor-not-allowed"
                    >
                      <KeyRound size={13} />
                      {isResettingPw ? '처리 중...' : '초기화'}
                    </button>
                  </div>

                  {/* 임시 비밀번호 표시 */}
                  {tempPassword && (
                    <div className="mt-1 p-4 rounded-2xl bg-amber-50 border border-amber-200">
                      <p className="text-[10px] font-black text-amber-600 uppercase tracking-widest mb-2">🔑 임시 비밀번호 (회원에게 전달하세요)</p>
                      <div className="flex items-center gap-2">
                        <code className="flex-1 text-lg font-black text-amber-800 tracking-widest bg-white px-4 py-2 rounded-xl border border-amber-200">{tempPassword}</code>
                        <button
                          onClick={() => { navigator.clipboard.writeText(tempPassword); toast.success('복사되었습니다.'); }}
                          className="px-3 py-2 rounded-xl bg-amber-500 text-white text-xs font-black hover:bg-amber-600 transition-all shrink-0"
                        >복사</button>
                      </div>
                      <p className="text-[0.7rem] text-amber-500 font-bold mt-2">⚠️ 이 화면을 닫으면 다시 확인할 수 없습니다.</p>
                    </div>
                  )}
                </div>

                {/* 2. 신체 및 직업 정보 */}
                <div className="space-y-4">
                  <div className="flex items-center gap-2 mb-2">
                    <div className="w-1 h-3 bg-[#FF7E7E] rounded-full" />
                    <span className="text-[11px] font-black text-slate-400 uppercase tracking-widest">Physical & Career</span>
                  </div>
                  <div className="@container">
                    <div className="grid grid-cols-2 gap-x-5 @xl:gap-x-8">
                      <DetailRow compact label="키" value={user.height ? `${user.height}cm` : null} icon={Ruler} />
                      <DetailRow compact label="몸무게" value={user.weight ? `${user.weight}kg` : null} icon={Weight} />
                    </div>
                  </div>
                  <DetailRow label="회사명/직무" value={user.workplace || user.jobRole || user.job} icon={Briefcase} />
                  <DetailRow label="출생" value={user.birthDate ? `${user.birthDate.includes('-') ? user.birthDate.split('-')[0].slice(-2) : (user.birthDate.length === 8 ? user.birthDate.slice(2, 4) : user.birthDate.slice(0, 2))}년생` : null} icon={Calendar} />

                  {/* v7.8.0 재직 증명 확인 섹션 */}
                  <div className="py-4 border-b border-slate-50">
                    <div className="flex items-center justify-between gap-3">
                      <div className="flex items-center min-w-0">
                        <div className="w-10 h-10 shrink-0 rounded-xl bg-blue-50 flex items-center justify-center">
                          <ShieldCheck size={18} className="text-blue-500" />
                        </div>
                        <div className="ml-4">
                          <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest whitespace-nowrap">재직 인증 서류</p>
                          {(user.employmentProof || user.verificationUrl) ? (
                            <button
                              onClick={() => setShowProofPopup(true)}
                              className="text-[0.85rem] font-black text-blue-600 hover:underline flex items-center gap-1 cursor-pointer whitespace-nowrap"
                            >
                              서류 확인하기 <ExternalLink size={12} />
                            </button>
                          ) : (
                            <p className="text-[0.85rem] font-bold text-slate-300 italic">미업로드</p>
                          )}
                        </div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        {/* 관리자 직접 업로드 버튼 (좁은 화면에서 줄바꿈되지 않도록 아이콘만 표시) */}
                        <input
                          ref={proofInputRef}
                          type="file"
                          accept="image/*,.pdf"
                          style={{ display: 'none' }}
                          onChange={handleAdminProofUpload}
                        />
                        <button
                          onClick={() => proofInputRef.current?.click()}
                          disabled={isUploadingProof}
                          className="w-9 h-9 shrink-0 rounded-xl text-xs font-black transition-all bg-blue-50 text-blue-500 hover:bg-blue-100 flex items-center justify-center"
                          title={isUploadingProof ? '업로드 중...' : '재직 서류 직접 업로드'}
                          aria-label="재직 서류 직접 업로드"
                        >
                          {isUploadingProof ? <span className="animate-spin">⏳</span> : <Upload size={14} />}
                        </button>
                        <button
                          onClick={handleToggleVerify}
                          disabled={isUpdating}
                          className={`px-4 py-2 rounded-xl text-xs font-black whitespace-nowrap shrink-0 transition-all ${user.isVerified
                              ? 'bg-rose-50 text-rose-500 hover:bg-rose-100'
                              : 'bg-emerald-500 text-white hover:bg-emerald-600 shadow-md shadow-emerald-200'
                            }`}
                        >
                          {isUpdating ? '처리 중...' : user.isVerified ? '반려' : '인증 승인'}
                        </button>
                      </div>
                    </div>
                  </div>

                  {/* 지인 회피 */}
                  {user.avoidList && user.avoidList.length > 0 ? (
                    <div className="flex items-start py-4 border-b border-slate-50 group">
                      <div className="w-10 h-10 rounded-xl bg-slate-50 flex items-center justify-center flex-shrink-0 group-hover:bg-[#FF7E7E]/10 transition-colors">
                        <Users2 size={18} className="text-slate-400 group-hover:text-[#FF7E7E] transition-colors" />
                      </div>
                      <div className="ml-4 flex-1">
                        <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest mb-1">지인 회피</p>
                        <div className="space-y-0.5">
                          {user.avoidList.map((entry: any, i: number) => (
                            <p key={i} className="text-[0.88rem] font-bold text-slate-800">
                              {[entry.name, entry.birthYear ? `${entry.birthYear}년생` : '', entry.workplace].filter(Boolean).join(' · ')}
                            </p>
                          ))}
                        </div>
                      </div>
                    </div>
                  ) : (
                    <DetailRow label="지인 회피" value={user.avoidAcquaintance} icon={Users2} />
                  )}
                </div>

                {/* 3. 라이프스타일 및 취향 */}
                <div className="space-y-4">
                  <div className="flex items-center gap-2 mb-2">
                    <div className="w-1 h-3 bg-indigo-400 rounded-full" />
                    <span className="text-[11px] font-black text-slate-400 uppercase tracking-widest">Lifestyle</span>
                  </div>
                  <div className="@container">
                    <div className="grid grid-cols-2 gap-x-5 @xl:gap-x-8">
                      <DetailRow compact label="음주 빈도" value={user.drinking} icon={Wine} />
                      <DetailRow compact label="흡연 여부" value={user.smoking} icon={Cigarette} />
                      <DetailRow compact label="종교" value={user.religion} icon={Info} />
                      <DetailRow compact label="희망 음료" value={Array.isArray(user.drink) ? user.drink.join(', ') : user.drink} icon={Coffee} />
                    </div>
                  </div>
                </div>

                {/* 4. 이상형 및 자기소개 (하이라이트) */}
                <div className="space-y-8 pt-4">
                  <TextBox label="이상형 (Ideal Type)" value={user.idealType} icon={Heart} color="#FF6F61" />
                  <TextBox label="비선호형 (Non-Ideal)" value={user.nonIdealType} icon={HeartOff} color="#64748B" />
                  <TextBox label="기타 특이사항" value={user.etc || user.about} icon={Info} color="#A78BFA" />
                </div>


                {/* 6. 활동 지표 */}
                <div className="flex gap-3 pt-4">
                  <div className="flex-1 p-3 rounded-3xl bg-slate-50 border border-slate-100 text-center">
                    <p className="text-[9px] font-black text-slate-400 uppercase tracking-widest mb-1">🔥 방문</p>
                    <p className="text-xl font-black text-slate-700">{user.visitCount || 0}</p>
                  </div>
                  <div className="flex-1 p-3 rounded-3xl bg-blue-50 border border-blue-100 text-center">
                    <p className="text-[9px] font-black text-blue-400 uppercase tracking-widest mb-1">참여</p>
                    <p className="text-xl font-black text-blue-700">{user.participationCount || 0}</p>
                  </div>
                  <div className="flex-1 p-3 rounded-3xl bg-rose-50 border border-rose-100 text-center">
                    <p className="text-[9px] font-black text-rose-400 uppercase tracking-widest mb-1">매칭</p>
                    <p className="text-xl font-black text-rose-700">{user.matchCount || 0}</p>
                  </div>
                  {/* 노쇼 카드 - hover 시 +/- 수동 조정 */}
                  <div className="flex-1 p-3 rounded-3xl bg-rose-100 border border-rose-200 text-center relative group cursor-default">
                    <p className="text-[9px] font-black text-rose-500 uppercase tracking-widest mb-1">🚨 노쇼</p>
                    <p className="text-xl font-black text-rose-700">{user.noShowCount || 0}</p>
                    <div className="absolute inset-x-0 bottom-1 flex justify-center gap-1.5 opacity-0 group-hover:opacity-100 transition-opacity">
                      <button
                        onClick={async () => {
                          const uid = user.uid || user.id;
                          if (!uid) return;
                          const { increment } = await import('firebase/firestore');
                          await updateDoc(doc(db, 'users', uid), { noShowCount: increment(-1) });
                          setUser((prev: any) => ({ ...prev, noShowCount: Math.max(0, (prev.noShowCount || 0) - 1) }));
                          toast.success('노쇼 횟수 -1');
                        }}
                        className="w-5 h-5 rounded-full bg-white border border-rose-300 text-rose-600 text-xs font-black flex items-center justify-center shadow-sm hover:bg-rose-50"
                      >−</button>
                      <button
                        onClick={async () => {
                          const uid = user.uid || user.id;
                          if (!uid) return;
                          const { increment } = await import('firebase/firestore');
                          await updateDoc(doc(db, 'users', uid), { noShowCount: increment(1) });
                          setUser((prev: any) => ({ ...prev, noShowCount: (prev.noShowCount || 0) + 1 }));
                          toast.success('노쇼 횟수 +1');
                        }}
                        className="w-5 h-5 rounded-full bg-white border border-rose-300 text-rose-600 text-xs font-black flex items-center justify-center shadow-sm hover:bg-rose-50"
                      >+</button>
                    </div>
                  </div>
                  {/* 지각 카드 - hover 시 +/- 수동 조정 */}
                  <div className="flex-1 p-3 rounded-3xl bg-amber-50 border border-amber-200 text-center relative group cursor-default">
                    <p className="text-[9px] font-black text-amber-600 uppercase tracking-widest mb-1">⏳ 지각</p>
                    <p className="text-xl font-black text-amber-700">{user.tardyCount || 0}</p>
                    <div className="absolute inset-x-0 bottom-1 flex justify-center gap-1.5 opacity-0 group-hover:opacity-100 transition-opacity">
                      <button
                        onClick={async () => {
                          const uid = user.uid || user.id;
                          if (!uid) return;
                          const { increment } = await import('firebase/firestore');
                          await updateDoc(doc(db, 'users', uid), { tardyCount: increment(-1) });
                          setUser((prev: any) => ({ ...prev, tardyCount: Math.max(0, (prev.tardyCount || 0) - 1) }));
                          toast.success('지각 횟수 -1');
                        }}
                        className="w-5 h-5 rounded-full bg-white border border-amber-300 text-amber-700 text-xs font-black flex items-center justify-center shadow-sm hover:bg-amber-50"
                      >−</button>
                      <button
                        onClick={async () => {
                          const uid = user.uid || user.id;
                          if (!uid) return;
                          const { increment } = await import('firebase/firestore');
                          await updateDoc(doc(db, 'users', uid), { tardyCount: increment(1) });
                          setUser((prev: any) => ({ ...prev, tardyCount: (prev.tardyCount || 0) + 1 }));
                          toast.success('지각 횟수 +1');
                        }}
                        className="w-5 h-5 rounded-full bg-white border border-amber-300 text-amber-700 text-xs font-black flex items-center justify-center shadow-sm hover:bg-amber-50"
                      >+</button>
                    </div>
                  </div>
                </div>

                {/* 포인트 잔액 + 내역 */}
                <AdminPointsSection userId={user.uid || user.id} />

                {/* 관리자 전용 메모 */}
                <AdminNotesSection userId={user.uid || user.id} />

                {/* 7. 참가 이력 및 출석 관리 (v11.1.0) */}
                <div className="pt-6 pb-2">
                  <div className="flex items-center gap-2 mb-3">
                    <div className="w-1 h-3 bg-violet-400 rounded-full" />
                    <span className="text-[11px] font-black text-slate-400 uppercase tracking-widest">Attendance History</span>
                  </div>

                  {appsLoading ? (
                    <div className="flex items-center justify-center py-6">
                      <div className="w-5 h-5 border-2 border-violet-300 border-t-transparent rounded-full animate-spin" />
                    </div>
                  ) : userApps.length === 0 ? (
                    <p className="text-xs text-slate-300 italic text-center py-4">참가 이력이 없습니다.</p>
                  ) : (
                    <div className="space-y-2">
                      {userApps.map((app: any) => {
                        const status = app.attendanceStatus as 'present' | 'late' | 'no-show' | 'excused' | null;
                        const sessionInfo = sessionsMap[app.sessionId];
                        const eventDate = sessionInfo?.eventDate?.toDate?.() || (sessionInfo?.eventDate ? new Date(sessionInfo.eventDate) : null);
                        const appliedDate = app.appliedAt?.toDate?.() || (app.appliedAt ? new Date(app.appliedAt) : null);
                        const displayDate = eventDate || appliedDate;

                        const handleToggleStatus = async (newStatus: 'present' | 'late' | 'no-show' | 'excused' | null) => {
                          const uid = user.uid || user.id;
                          if (!uid) return;
                          try {
                            const { doc: docRef, writeBatch, increment } = await import('firebase/firestore');
                            const batch = writeBatch(db);
                            const prev = app.attendanceStatus;

                            // applications 업데이트
                            const nextStatus = prev === newStatus ? null : newStatus;
                            batch.update(docRef(db, 'applications', app.id), {
                              attendanceStatus: nextStatus,
                              attended: nextStatus === 'present' || nextStatus === 'late',
                              updatedAt: new Date(),
                            });

                            // users 카운트 조정
                            const userRef = docRef(db, 'users', uid);
                            const isParticipating = (s: string | null) => s === 'present' || s === 'late';
                            const wasParticipating = isParticipating(prev);
                            const willParticipate = isParticipating(nextStatus);

                            let updateData: any = {};
                            let userStateUpdate: any = {};

                            if (willParticipate && !wasParticipating) {
                              updateData.participationCount = increment(1);
                              userStateUpdate.participationCount = (user.participationCount || 0) + 1;
                            } else if (!willParticipate && wasParticipating) {
                              updateData.participationCount = increment(-1);
                              userStateUpdate.participationCount = Math.max(0, (user.participationCount || 0) - 1);
                            }

                            if (newStatus === 'no-show' && prev !== 'no-show') {
                              updateData.noShowCount = increment(1);
                              userStateUpdate.noShowCount = (user.noShowCount || 0) + 1;
                            } else if (newStatus !== 'no-show' && prev === 'no-show') {
                              updateData.noShowCount = increment(-1);
                              userStateUpdate.noShowCount = Math.max(0, (user.noShowCount || 0) - 1);
                            }
                            
                            if (newStatus === 'late' && prev !== 'late') {
                              updateData.tardyCount = increment(1);
                              userStateUpdate.tardyCount = (user.tardyCount || 0) + 1;
                            } else if (newStatus !== 'late' && prev === 'late') {
                              updateData.tardyCount = increment(-1);
                              userStateUpdate.tardyCount = Math.max(0, (user.tardyCount || 0) - 1);
                            }

                            if (Object.keys(updateData).length > 0) {
                              batch.update(userRef, updateData);
                            }

                            await batch.commit();

                            if (Object.keys(userStateUpdate).length > 0) {
                              setUser((u: any) => ({ ...u, ...userStateUpdate }));
                            }

                            // 로컬 상태 업데이트
                            setUserApps(prevApps => prevApps.map(a =>
                              a.id === app.id ? { ...a, attendanceStatus: nextStatus, attended: nextStatus === 'present' || nextStatus === 'late' } : a
                            ));
                            toast.success(nextStatus ? `${nextStatus === 'present' ? '출석' : nextStatus === 'late' ? '지각' : nextStatus === 'no-show' ? '노쇼' : '불참'} 처리됨` : '출석 상태 초기화');
                          } catch (e) {
                            console.error('Failed to update status', e);
                            toast.error('변경에 실패했습니다.');
                          }
                        };

                        return (
                          <div
                            key={app.id}
                            className={`flex flex-col gap-2.5 p-4 rounded-2xl border transition-all ${
                              status === 'present' ? 'bg-emerald-50 border-emerald-200' :
                              status === 'late'    ? 'bg-amber-50 border-amber-200' :
                              status === 'no-show' ? 'bg-rose-50 border-rose-200' :
                              status === 'excused' ? 'bg-slate-100 border-slate-300' :
                              'bg-slate-50 border-slate-100'
                            }`}
                          >
                            {/* 상단: 기수명 + 뱃지 + 날짜 */}
                            <div className="flex items-start justify-between gap-2 min-w-0">
                              <div className="flex-1 min-w-0">
                                <div className="flex items-center flex-wrap gap-1.5 mb-1">
                                  <p className="text-[0.82rem] font-black text-slate-800 leading-tight">
                                    {(() => {
                                      const sessionInfo = sessionsMap[app.sessionId];
                                      if (!sessionInfo) return app.sessionId || '기수 미상';
                                      const title = sessionInfo.title || `${sessionInfo.region === 'busan' ? '부산' : '창원'} ${sessionInfo.episodeNumber ? sessionInfo.episodeNumber + '기' : ''}`;
                                      return title.replace('로테이션 소개팅 ', '').replace('로테이션 소개팅', '');
                                    })()}
                                  </p>
                                  {summariesMap[app.sessionId] !== undefined && (
                                    <span className="px-1.5 py-0.5 rounded-md bg-rose-100 text-rose-600 text-[0.6rem] font-black shrink-0">
                                      ❤️ {summariesMap[app.sessionId].voteCountMap?.[user.uid || user.id] || 0}표
                                    </span>
                                  )}
                                  {/* 지인과 동반 참석으로 신청한 기수에는 신청서에 적힌 동반 참여자를 같이 보여 준다 */}
                                  {(app.groupPartnerName || app.femaleOption === 'group') && (
                                    <span className="px-1.5 py-0.5 rounded-md bg-violet-100 text-violet-700 text-[0.6rem] font-black shrink-0 whitespace-nowrap">
                                      동반 {app.groupPartnerName || '이름 미입력'}{(() => {
                                        // 출생연도는 '94', '1994', '92년생'처럼 제각각 적혀 있어 끝 두 자리만 쓴다
                                        const yr = String(app.groupPartnerBirthYear ?? '').replace(/\D/g, '').slice(-2);
                                        return app.groupPartnerName && yr.length === 2 ? ` (${yr}년생)` : '';
                                      })()}
                                    </span>
                                  )}
                                  {app.status !== 'confirmed' && app.status !== 'selected' && (
                                    <span className="px-1.5 py-0.5 rounded-md bg-slate-100 text-slate-500 text-[0.6rem] font-black shrink-0 border border-slate-200">
                                      선발취소
                                    </span>
                                  )}
                                </div>
                                {displayDate && (
                                  <p className="text-[0.68rem] text-slate-400 font-semibold leading-tight">
                                    {eventDate ? '소개팅: ' : '신청: '}
                                    {displayDate.toLocaleDateString('ko-KR', { year: '2-digit', month: 'short', day: 'numeric' })}
                                  </p>
                                )}
                              </div>

                              {/* 현재 출석 상태 뱃지 */}
                              {status && (
                                <span className={`shrink-0 px-2 py-1 rounded-lg text-[0.65rem] font-black ${
                                  status === 'present' ? 'bg-emerald-500 text-white' :
                                  status === 'late'    ? 'bg-amber-500 text-white' :
                                  status === 'no-show' ? 'bg-rose-500 text-white' :
                                  'bg-slate-400 text-white'
                                }`}>
                                  {status === 'present' ? '출석' : status === 'late' ? '지각' : status === 'no-show' ? '노쇼' : '불참'}
                                </span>
                              )}
                            </div>

                            {/* 하단: 출석 토글 버튼 4개 (균등 배분) */}
                            <div className="grid grid-cols-4 gap-1.5">
                              <button
                                onClick={() => handleToggleStatus('present')}
                                className={`py-1.5 rounded-xl text-[0.68rem] font-black border transition-all ${
                                  status === 'present' ? 'bg-emerald-500 text-white border-emerald-500 shadow-sm' : 'bg-white text-slate-500 border-slate-200 hover:border-emerald-300 hover:text-emerald-600'
                                }`}
                              >출석</button>
                              <button
                                onClick={() => handleToggleStatus('late')}
                                className={`py-1.5 rounded-xl text-[0.68rem] font-black border transition-all ${
                                  status === 'late' ? 'bg-amber-500 text-white border-amber-500 shadow-sm' : 'bg-white text-slate-500 border-slate-200 hover:border-amber-300 hover:text-amber-600'
                                }`}
                              >지각</button>
                              <button
                                onClick={() => handleToggleStatus('no-show')}
                                className={`py-1.5 rounded-xl text-[0.68rem] font-black border transition-all ${
                                  status === 'no-show' ? 'bg-rose-500 text-white border-rose-500 shadow-sm' : 'bg-white text-slate-500 border-slate-200 hover:border-rose-300 hover:text-rose-600'
                                }`}
                              >노쇼</button>
                              <button
                                onClick={() => handleToggleStatus('excused')}
                                className={`py-1.5 rounded-xl text-[0.68rem] font-black border transition-all ${
                                  status === 'excused' ? 'bg-slate-500 text-white border-slate-500 shadow-sm' : 'bg-white text-slate-500 border-slate-200 hover:border-slate-300 hover:text-slate-600'
                                }`}
                              >불참</button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

              </div>
            </div>
          </motion.div>

          {/* ── 재직 증명 서류 팝업 모달 ── */}
          <AnimatePresence>
            {showProofPopup && (user.employmentProof || user.verificationUrl) && (
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                className="fixed inset-0 z-[20000] flex items-center justify-center p-4 bg-slate-900/80 backdrop-blur-md"
                onClick={() => {
                  setShowProofPopup(false);
                  setTimeout(() => setImgError(false), 300); // 팝업 닫힐 때 에러 상태 초기화
                }}
              >
                <motion.div
                  initial={{ opacity: 0, scale: 0.95 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.95 }}
                  className="relative w-full max-w-4xl max-h-[90vh] bg-white rounded-3xl p-3 shadow-2xl flex flex-col items-center overflow-hidden"
                  onClick={(e) => e.stopPropagation()}
                >
                  <button
                    onClick={() => {
                      setShowProofPopup(false);
                      setTimeout(() => setImgError(false), 300);
                    }}
                    className="absolute top-4 right-4 z-10 w-10 h-10 rounded-full bg-slate-100 hover:bg-slate-200 flex items-center justify-center text-slate-600 transition-colors shadow-sm"
                  >
                    <X size={20} />
                  </button>
                  <div className="w-full h-full overflow-auto flex items-center justify-center max-h-[75vh] p-4">
                    {(() => {
                      const docUrl = user.employmentProof || user.verificationUrl;
                      const isPdf = typeof docUrl === 'string' && (docUrl.startsWith('data:application/pdf') || docUrl.toLowerCase().includes('.pdf'));
                      
                      if (isPdf) {
                        return (
                          <iframe
                            src={docUrl}
                            className="w-full h-[70vh] rounded-2xl shadow-sm border-none bg-slate-50"
                            title="재직 인증 서류 (PDF)"
                          />
                        );
                      }
                      
                      if (imgError) {
                        return (
                          <div className="w-full h-[300px] bg-slate-50 rounded-2xl border border-slate-200 border-dashed flex flex-col items-center justify-center gap-3 p-6 text-center">
                            <div className="w-12 h-12 bg-white rounded-full flex items-center justify-center shadow-sm text-slate-400">
                              <ExternalLink size={24} />
                            </div>
                            <div>
                              <p className="text-[0.95rem] font-bold text-slate-700">미리보기를 지원하지 않는 파일 형식입니다</p>
                              <p className="text-xs font-semibold text-slate-400 mt-1">
                                하단의 <span className="text-blue-500 font-bold">'원본 파일 보기'</span>를 클릭하여 확인해 주세요.
                              </p>
                            </div>
                          </div>
                        );
                      }

                      return (
                        <img
                          src={docUrl}
                          alt="재직 인증 서류"
                          onError={() => setImgError(true)}
                          className="max-w-full max-h-[70vh] object-contain rounded-2xl shadow-sm bg-slate-50"
                        />
                      );
                    })()}
                  </div>
                  <div className="w-full text-center py-4 bg-slate-50 border-t border-slate-100 rounded-b-2xl flex items-center justify-center gap-3">
                    <span className="text-xs font-black text-slate-500 uppercase tracking-widest">
                      {user.name} 님의 재직 인증 서류
                    </span>
                    <a
                      href={user.employmentProof || user.verificationUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="text-xs font-black text-blue-600 hover:underline flex items-center gap-1.5"
                    >
                      원본 파일 보기 <ExternalLink size={12} />
                    </a>
                  </div>
                </motion.div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      )}
    </AnimatePresence>
  );
}
