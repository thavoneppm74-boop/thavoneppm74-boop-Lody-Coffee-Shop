import React, { useEffect, useMemo, useState } from 'react';
import QRCode from 'qrcode';
import {
  AlertTriangle,
  BarChart3,
  Check,
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  Globe,
  Monitor,
  QrCode,
  Save,
  Share2,
  ShieldCheck,
  ShoppingBag,
  Store,
  Tv,
  UtensilsCrossed,
  Wifi,
} from 'lucide-react';
import { useCafe } from '../context/CafeContext';
import { tr } from '../constants/i18n';
import { DraggableModal } from './DraggableModal';
import {
  getSavedPublicShareOrigin,
  isAiStudioPreOrigin,
  isDevPreviewOrigin,
  isLoopbackHostname,
  isPublicShareableOrigin,
  normalizeOriginInput,
  probeOriginReachable,
  resolveShareOrigin,
  saveLocalPublicShareOrigin,
  useLocalLanInfo,
  useVerifiedPublicOrigin,
} from '../utils/shareLinks';

export type ShareTab =
  | 'owner_staff'
  | 'storefront'
  | 'customer_display'
  | 'tables_display'
  | 'kds';
type NetworkMode = 'lan' | 'online';

interface Props {
  open: boolean;
  onClose: () => void;
  initialTab?: ShareTab;
}

export const ShareLinkModal: React.FC<Props> = ({
  open,
  onClose,
  initialTab = 'owner_staff',
}) => {
  const {
    language,
    branches,
    activeBranchId,
    settings,
    userProfile,
    hasPermission,
    saveBusinessSettings,
  } = useCafe();
  const [tab, setTab] = useState<ShareTab>(initialTab);
  const [ownerStartView, setOwnerStartView] = useState<'dashboard' | 'pos'>('dashboard');
  const [branchId, setBranchId] = useState(activeBranchId);
  const [kdsStation, setKdsStation] = useState<'all' | 'kitchen' | 'bar' | 'dessert'>('all');
  const [kdsDisplayOnly, setKdsDisplayOnly] = useState(false);
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [copied, setCopied] = useState(false);

  const { isLocalServer, lanUrls, lanInterfaces } = useLocalLanInfo(open);
  const { verifiedPublicOrigin } = useVerifiedPublicOrigin(settings, open);

  const currentOrigin =
    typeof window !== 'undefined' ? window.location.origin.replace(/\/+$/, '') : '';
  const pairedPreOrigin = isDevPreviewOrigin(currentOrigin)
    ? currentOrigin.replace(/^https:\/\/ais-dev-/i, 'https://ais-pre-')
    : '';
  const isLoopback =
    typeof window !== 'undefined' ? isLoopbackHostname(window.location.hostname) : false;

  const [networkMode, setNetworkMode] = useState<NetworkMode>(() =>
    isLoopback ? 'lan' : 'online'
  );
  const [selectedLanUrl, setSelectedLanUrl] = useState<string>('');
  const [publicUrlDraft, setPublicUrlDraft] = useState<string>('');
  const [draftReachable, setDraftReachable] = useState<boolean | null>(null);
  const [checkingDraft, setCheckingDraft] = useState(false);
  const [savingUrl, setSavingUrl] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);

  const savedPublicOrigin = useMemo(() => getSavedPublicShareOrigin(settings), [settings]);
  const canEditSettings = userProfile?.role === 'owner' || hasPermission('settings', 'edit');

  useEffect(() => {
    if (!open) return;
    setTab(initialTab);
    setBranchId(activeBranchId);
    setCopied(false);
    setSavedNotice(false);
    const initialOnline = verifiedPublicOrigin || savedPublicOrigin || pairedPreOrigin || '';
    setPublicUrlDraft(initialOnline);
  }, [open, initialTab, activeBranchId, verifiedPublicOrigin, savedPublicOrigin, pairedPreOrigin]);

  useEffect(() => {
    if (!open) return;
    if (!isLoopback && lanUrls.length === 0) {
      setNetworkMode('online');
      return;
    }
    if (tab === 'owner_staff') {
      setNetworkMode(
        verifiedPublicOrigin || savedPublicOrigin || !lanUrls.length ? 'online' : 'lan'
      );
    } else if (tab !== 'storefront' && lanUrls.length > 0) {
      setNetworkMode('lan');
    } else if (tab === 'storefront' && isLoopback) {
      setNetworkMode(verifiedPublicOrigin ? 'online' : lanUrls.length > 0 ? 'lan' : 'online');
    }
  }, [open, tab, isLoopback, lanUrls.length, verifiedPublicOrigin, savedPublicOrigin]);

  useEffect(() => {
    if (lanUrls.length > 0 && (!selectedLanUrl || !lanUrls.includes(selectedLanUrl))) {
      setSelectedLanUrl(lanUrls[0]);
    }
  }, [lanUrls, selectedLanUrl]);

  // Live probe of the user-entered or verified online URL so we never silently generate a 404 QR
  useEffect(() => {
    if (!open || networkMode !== 'online') {
      setDraftReachable(null);
      setCheckingDraft(false);
      return;
    }
    const candidate = normalizeOriginInput(publicUrlDraft);
    if (!candidate || !isPublicShareableOrigin(candidate)) {
      setDraftReachable(null);
      setCheckingDraft(false);
      return;
    }
    let active = true;
    setCheckingDraft(true);
    void probeOriginReachable(candidate).then((ok) => {
      if (!active) return;
      setDraftReachable(ok);
      setCheckingDraft(false);
    });
    return () => {
      active = false;
    };
  }, [open, networkMode, publicUrlDraft]);

  const effectiveOrigin = useMemo(() => {
    if (networkMode === 'online') {
      const draftNorm = normalizeOriginInput(publicUrlDraft);
      if (draftNorm && isPublicShareableOrigin(draftNorm)) {
        return draftNorm;
      }
    }
    return resolveShareOrigin({
      mode: networkMode,
      settings,
      lanUrls,
      preferredLanUrl: selectedLanUrl,
      verifiedPublicOrigin,
    });
  }, [networkMode, publicUrlDraft, settings, lanUrls, selectedLanUrl, verifiedPublicOrigin]);

  const targetUrl = useMemo(() => {
    const base = effectiveOrigin.replace(/\/+$/, '');
    const bParam = branchId ? `&branch=${encodeURIComponent(branchId)}` : '';
    if (tab === 'owner_staff') {
      return `${base}/?view=${ownerStartView}${bParam}`;
    }
    if (tab === 'storefront') {
      return `${base}/?order=1${bParam}`;
    }
    if (tab === 'customer_display') {
      return `${base}/?view=customer_display${bParam}`;
    }
    if (tab === 'tables_display') {
      return `${base}/?view=tables_display${bParam}`;
    }
    return `${base}/?view=kds&station=${kdsStation}&kiosk=1${kdsDisplayOnly ? '&displayOnly=1' : ''}${bParam}`;
  }, [effectiveOrigin, tab, ownerStartView, branchId, kdsStation, kdsDisplayOnly]);

  const isTargetLoopback = useMemo(() => {
    try {
      return isLoopbackHostname(new URL(targetUrl).hostname);
    } catch {
      return false;
    }
  }, [targetUrl]);

  const isTargetDevPreview = isDevPreviewOrigin(effectiveOrigin);
  const isDraftValidPublic = isPublicShareableOrigin(normalizeOriginInput(publicUrlDraft));

  useEffect(() => {
    if (!open || !targetUrl) return;
    let active = true;
    QRCode.toDataURL(targetUrl, {
      width: 320,
      margin: 2,
      color: { dark: '#1A241E', light: '#FFFFFF' },
    })
      .then((url) => {
        if (active) setQrDataUrl(url);
      })
      .catch(() => {
        if (active) setQrDataUrl('');
      });
    return () => {
      active = false;
    };
  }, [open, targetUrl]);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(targetUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignore
    }
  };

  const handleNativeShare = async () => {
    const shopTitle =
      (language === 'lo' ? settings.businessNameLo : settings.businessName) || 'Lody Coffee Shop';
    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share({
          title: shopTitle,
          text: tr(
            language,
            `ສັ່ງເມນູອອນລາຍ ແລະ ຈອງໂຕະທີ່ ${shopTitle}`,
            `Order online & book a table at ${shopTitle}`
          ),
          url: targetUrl,
        });
        return;
      } catch {
        // User cancelled or unsupported; fallback to copy
      }
    }
    await handleCopy();
  };

  const handleSavePublicUrl = async () => {
    const normalized = normalizeOriginInput(publicUrlDraft);
    if (normalized && !isPublicShareableOrigin(normalized)) return;
    saveLocalPublicShareOrigin(normalized);
    setPublicUrlDraft(normalized);
    if (canEditSettings) {
      setSavingUrl(true);
      try {
        await saveBusinessSettings({
          printerConfig: {
            ...(settings.printerConfig || {}),
            publicShareUrl: normalized || undefined,
          },
        });
      } catch {
        // localStorage already updated
      } finally {
        setSavingUrl(false);
      }
    }
    setSavedNotice(true);
    setTimeout(() => setSavedNotice(false), 2000);
  };

  const tabs: Array<{ id: ShareTab; icon: React.ReactNode; lo: string; en: string }> = [
    {
      id: 'owner_staff',
      icon: <ShieldCheck className="w-3.5 h-3.5 shrink-0" />,
      lo: 'ເຈົ້າຂອງ / ພະນັກງານ',
      en: 'Owner & Staff',
    },
    {
      id: 'storefront',
      icon: <ShoppingBag className="w-3.5 h-3.5 shrink-0" />,
      lo: 'ສັ່ງອອນລາຍ / ຈອງໂຕະ',
      en: 'Online Menu',
    },
    {
      id: 'customer_display',
      icon: <Monitor className="w-3.5 h-3.5 shrink-0" />,
      lo: 'ໜ້າຈໍລູກຄ້າ',
      en: 'Customer Screen',
    },
    {
      id: 'tables_display',
      icon: <UtensilsCrossed className="w-3.5 h-3.5 shrink-0" />,
      lo: 'ກະດານໂຕະ',
      en: 'Lobby Tables',
    },
    {
      id: 'kds',
      icon: <Tv className="w-3.5 h-3.5 shrink-0" />,
      lo: 'ໜ້າຈໍຄົວ KDS',
      en: 'KDS Kiosk',
    },
  ];

  const showNetworkSwitcher = isLoopback || isLocalServer || lanUrls.length > 0;

  return (
    <DraggableModal
      open={open}
      onClose={onClose}
      storageKey="share_links_modal"
      maxWidthClass="max-w-xl"
      title={tr(language, 'ແຊລິ້ງ & QR ລະບົບຮ້ານ', 'Share Storefront & Screen Links')}
      subtitle={
        (language === 'lo' ? settings.businessNameLo : settings.businessName) || 'Lody Coffee Shop'
      }
    >
      <div className="space-y-3.5 text-xs">
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
          {tabs.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-xl border font-bold transition cursor-pointer ${
                tab === t.id
                  ? 'bg-[#14532D] text-white border-[#14532D]'
                  : 'bg-[#FAF7F2] text-[#5C665E] border-[#E5DFD3] hover:bg-white'
              }`}
            >
              {t.icon}
              <span className="truncate">{tr(language, t.lo, t.en)}</span>
            </button>
          ))}
        </div>

        {showNetworkSwitcher && (
          <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-[#FAF7F2] border border-[#E5DFD3]">
            <button
              type="button"
              onClick={() => setNetworkMode('lan')}
              className={`flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-lg font-bold transition cursor-pointer ${
                networkMode === 'lan'
                  ? 'bg-[#14532D] text-white shadow-sm'
                  : 'text-[#5C665E] hover:text-[#1A241E]'
              }`}
            >
              <Wifi className="w-3.5 h-3.5" />
              <span>{tr(language, 'Wi-Fi ໃນຮ້ານ (ມືຖືໃນຮ້ານ)', 'Shop Wi-Fi (LAN)')}</span>
            </button>
            <button
              type="button"
              onClick={() => setNetworkMode('online')}
              className={`flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-lg font-bold transition cursor-pointer ${
                networkMode === 'online'
                  ? 'bg-[#14532D] text-white shadow-sm'
                  : 'text-[#5C665E] hover:text-[#1A241E]'
              }`}
            >
              <Globe className="w-3.5 h-3.5" />
              <span>{tr(language, 'ລິ້ງອອນລາຍ (ແຈກຍ້າຍທົ່ວໄປ)', 'Online Share (Public)')}</span>
            </button>
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <div>
            <label className="block font-semibold text-[#1A241E] mb-1">
              {tr(language, 'ສາຂາ', 'Branch')}
            </label>
            <select
              value={branchId}
              onChange={(e) => setBranchId(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-[#E5DFD3] bg-[#FAF7F2] font-semibold focus:outline-none focus:border-[#14532D]"
            >
              {branches.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.code} · {language === 'lo' ? b.nameLo : b.name}
                </option>
              ))}
            </select>
          </div>

          {tab === 'owner_staff' && (
            <div>
              <label className="block font-semibold text-[#1A241E] mb-1">
                {tr(language, 'ໜ້າຫຼັກເມື່ອເຂົ້າລະບົບ', 'Landing Screen After Sign-In')}
              </label>
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={() => setOwnerStartView('dashboard')}
                  className={`inline-flex items-center justify-center gap-1 px-2.5 py-2 rounded-xl border font-bold cursor-pointer ${
                    ownerStartView === 'dashboard'
                      ? 'bg-[#14532D] text-white border-[#14532D]'
                      : 'bg-[#FAF7F2] text-[#4B554E] border-[#E5DFD3] hover:bg-white'
                  }`}
                >
                  <BarChart3 className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">{tr(language, 'ຕິດຕາມຮ້ານ', 'Owner Dashboard')}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setOwnerStartView('pos')}
                  className={`inline-flex items-center justify-center gap-1 px-2.5 py-2 rounded-xl border font-bold cursor-pointer ${
                    ownerStartView === 'pos'
                      ? 'bg-[#14532D] text-white border-[#14532D]'
                      : 'bg-[#FAF7F2] text-[#4B554E] border-[#E5DFD3] hover:bg-white'
                  }`}
                >
                  <Store className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">{tr(language, 'ຂາຍ POS', 'POS Portal')}</span>
                </button>
              </div>
            </div>
          )}

          {tab === 'kds' && (
            <div className="space-y-2">
              <div>
                <label className="block font-semibold text-[#1A241E] mb-1">
                  {tr(language, 'ສະຖານີ KDS', 'KDS Station')}
                </label>
                <select
                  value={kdsStation}
                  onChange={(e) =>
                    setKdsStation(e.target.value as 'all' | 'kitchen' | 'bar' | 'dessert')
                  }
                  className="w-full px-3 py-2 rounded-xl border border-[#E5DFD3] bg-[#FAF7F2] font-semibold focus:outline-none focus:border-[#14532D]"
                >
                  <option value="all">{tr(language, 'ທຸກສະຖານີ', 'All Stations')}</option>
                  <option value="bar">{tr(language, 'ບາກາເຟ', 'Coffee Bar')}</option>
                  <option value="kitchen">{tr(language, 'ຄົວອາຫານ', 'Kitchen')}</option>
                  <option value="dessert">{tr(language, 'ຂອງຫວານ', 'Dessert')}</option>
                </select>
              </div>
              <label className="inline-flex items-center gap-2 text-[11px] font-semibold text-[#4B554E] cursor-pointer">
                <input
                  type="checkbox"
                  checked={kdsDisplayOnly}
                  onChange={(e) => setKdsDisplayOnly(e.target.checked)}
                  className="rounded border-[#E5DFD3] accent-[#14532D]"
                />
                {tr(language, 'ໂໝດຈໍ TV ເບິ່ງຢ່າງດຽວ (ບໍ່ຕ້ອງກົດ)', 'TV Display-Only mode')}
              </label>
            </div>
          )}

          {networkMode === 'lan' && lanUrls.length > 1 && (
            <div>
              <label className="block font-semibold text-[#1A241E] mb-1">
                {tr(language, 'ເລືອກ IP Wi-Fi / USB LAN', 'Select Wi-Fi / USB IP')}
              </label>
              <select
                value={selectedLanUrl}
                onChange={(e) => setSelectedLanUrl(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-[#E5DFD3] bg-[#FAF7F2] font-mono-num font-semibold focus:outline-none focus:border-[#14532D]"
              >
                {lanUrls.map((u) => {
                  const info = lanInterfaces.find((x) => x.url === u);
                  return (
                    <option key={u} value={u}>
                      {info
                        ? `${info.usb ? '[USB] ' : ''}${info.name} (${info.address})`
                        : u}
                    </option>
                  );
                })}
              </select>
            </div>
          )}
        </div>

        {networkMode === 'online' && (
          <div className="p-2.5 rounded-xl bg-[#FAF7F2] border border-[#E5DFD3] space-y-1.5">
            <label className="block text-[11px] font-bold text-[#1A241E]">
              {tr(
                language,
                'ລິ້ງເວັບອອນລາຍສຳລັບແຈກຍ້າຍ (Public HTTPS URL)',
                'Public Online Web URL (for 4G/5G & social media)'
              )}
            </label>
            <div className="flex items-center gap-1.5">
              <input
                type="url"
                value={publicUrlDraft}
                onChange={(e) => setPublicUrlDraft(e.target.value)}
                placeholder="https://lody-coffee-shop-ltd.web.app"
                className="flex-1 px-2.5 py-1.5 rounded-lg border border-[#E5DFD3] bg-white font-mono-num text-[11px] text-[#1A241E] focus:outline-none focus:border-[#14532D]"
              />
              <button
                type="button"
                onClick={() => void handleSavePublicUrl()}
                disabled={savingUrl || (publicUrlDraft.trim() !== '' && !isDraftValidPublic)}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#14532D] text-white text-[11px] font-bold hover:bg-[#114224] disabled:opacity-50 cursor-pointer shrink-0"
              >
                {savedNotice ? <Check className="w-3.5 h-3.5" /> : <Save className="w-3.5 h-3.5" />}
                {savedNotice ? tr(language, 'ບັນທຶກແລ້ວ', 'Saved') : tr(language, 'ບັນທຶກ', 'Save')}
              </button>
            </div>

            {isDraftValidPublic && (
              <div className="flex items-center gap-1.5 text-[10.5px]">
                {checkingDraft ? (
                  <span className="text-[#5C665E]">
                    {tr(language, 'ກຳລັງກວດສອບລິ້ງ...', 'Checking link...')}
                  </span>
                ) : draftReachable === true ? (
                  <span className="inline-flex items-center gap-1 font-bold text-emerald-700">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    {tr(
                      language,
                      'ລິ້ງອອນລາຍໃຊ້ງານໄດ້ — ລູກຄ້າສະແກນໄດ້ທັງ Wi-Fi ແລະ 4G/5G',
                      'Public link is live — works on both Wi-Fi and 4G/5G'
                    )}
                  </span>
                ) : draftReachable === false ? (
                  isAiStudioPreOrigin(normalizeOriginInput(publicUrlDraft)) ? (
                    <span className="inline-flex items-center gap-1 font-bold text-emerald-700">
                      <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                      {tr(
                        language,
                        'ລິ້ງແຊ AI Studio (ais-pre) — ເປີດໃຫ້ລູກຄ້າສະແກນ ແລະ ພະນັກງານເຂົ້າອອນລາຍໄດ້ເມື່ອຕັ້ງ Share ເປັນ Public',
                        'AI Studio Share URL (ais-pre) — ready for customer QR & staff when Share is set to Public'
                      )}
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 font-bold text-amber-700">
                      <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                      {tr(
                        language,
                        'ລິ້ງນີ້ຍັງເປີດບໍ່ໄດ້ (404 ຫຼື ຍັງບໍ່ໄດ້ Publish ເທື່ອ)',
                        'This URL is not reachable yet (404 or not published)'
                      )}
                    </span>
                  )
                ) : null}
              </div>
            )}

            {!isDraftValidPublic && (
              <p className="text-[10.5px] text-[#5C665E] leading-relaxed">
                {tr(
                  language,
                  'ເພື່ອໃຫ້ລູກຄ້າສະແກນ QR ຜ່ານເນັດ 4G/5G ແລະ ພະນັກງານເຂົ້າອອນລາຍໄດ້ຟຣີ (ບໍ່ຕ້ອງໃສ່ບັດ/Billing): ດັບເບິນຄລິກ Deploy-Online-Free-Firebase.bat ໃນໂຟລເດີໂປຣແກມ ເພື່ອເປີດ https://lody-coffee-shop-ltd.web.app ຫຼື ກົດ Share/Publish ໃນ AI Studio ແລ້ວວາງລິ້ງ https:// ບ່ອນນີ້ 1 ຄັ້ງ.',
                  'For free 4G/5G customer QR & online staff login (no billing needed): run Deploy-Online-Free-Firebase.bat to publish https://lody-coffee-shop-ltd.web.app, or paste any live https:// URL here once.'
                )}
              </p>
            )}
          </div>
        )}

        <div className="flex flex-col items-center justify-center p-4 rounded-2xl bg-[#FAF7F2] border border-[#E5DFD3]">
          {qrDataUrl ? (
            <img
              src={qrDataUrl}
              alt="QR Code"
              className="w-48 h-48 rounded-xl border border-[#E5DFD3] bg-white p-2 shadow-sm"
            />
          ) : (
            <div className="w-48 h-48 rounded-xl border border-[#E5DFD3] bg-white flex items-center justify-center text-[#8C8476]">
              <QrCode className="w-10 h-10" />
            </div>
          )}
          <p className="mt-2.5 text-[11px] font-semibold text-[#5C665E] text-center max-w-md leading-relaxed">
            {tab === 'owner_staff'
              ? tr(
                  language,
                  'ສຳລັບເຈົ້າຂອງຮ້ານ ແລະ ພະນັກງານ: ສະແກນ QR ຫຼື ບັນທຶກລິ້ງນີ້ໄວ້ໃນມືຖື (ເພີ່ມໃສ່ໜ້າຈໍຫຼັກ) ເພື່ອລັອກອິນຕິດຕາມຍອດຂາຍ, ກຳໄລ, ສາງ ແລະ ຈັດການຮ້ານໄດ້ທຸກທີ່',
                  'For Shop Owner & Staff: scan QR or bookmark/Add to Home Screen on your phone to sign in and track live sales, stock & operations anywhere'
                )
              : tab === 'storefront'
              ? tr(
                  language,
                  'ໃຫ້ລູກຄ້າສະແກນເພື່ອເບິ່ງເມນູ, ສັ່ງອອນລາຍ ຫຼື ຈອງໂຕະ',
                  'Customers scan to browse menu, order online, or reserve tables'
                )
              : tab === 'customer_display'
              ? tr(
                  language,
                  'ເປີດເທິງຈໍແທັບເລັດ/iPad ດ້ານໜ້າເຄົາເຕີ້ສຳລັບລູກຄ້າເບິ່ງຍອດເງິນ',
                  'Open on a counter tablet so customers see live totals and QR'
                )
              : tab === 'tables_display'
              ? tr(
                  language,
                  'ເປີດເທິງຈໍໜ້າຮ້ານເພື່ອສະແດງໂຕະວ່າງແບບ Real-time',
                  'Open on a lobby monitor for real-time table availability'
                )
              : tr(
                  language,
                  'ເປີດເທິງຈໍຄົວ/ບາແບບ Kiosk ພ້ອມສຽງແຈ້ງເຕືອນ',
                  'Open on kitchen/bar screen in Kiosk mode with chime alerts'
                )}
          </p>

          {isTargetLoopback && (
            <div className="mt-2 w-full p-2 rounded-xl bg-amber-50 border border-amber-200 text-[11px] text-[#92400E] text-center">
              {tr(
                language,
                'ຕອນນີ້ເປັນລິ້ງ localhost (ເປີດໃນຄອມໄດ້ ແຕ່ມືຖືສະແກນບໍ່ໄດ້). ກະລຸນາເຊື່ອມຕໍ່ Wi-Fi ຫຼື ໃສ່ລິ້ງ https:// ທີ່ Publish ແລ້ວໃນແຖບ "ລິ້ງອອນລາຍ".',
                'This is localhost (works on this PC only). Connect to Wi-Fi or save a published https:// URL in "Online Share".'
              )}
            </div>
          )}

          {isTargetDevPreview && !isTargetLoopback && (
            <div className="mt-2 w-full p-2 rounded-xl bg-amber-50 border border-amber-200 text-[11px] text-[#92400E] text-center">
              {tr(
                language,
                'ຕອນນີ້ກຳລັງໃຊ້ລິ້ງທົດສອບ AI Studio (ais-dev) — ເປີດເທິງເຄື່ອງນີ້ໄດ້ ແຕ່ມືຖືລູກຄ້າພາຍນອກຕ້ອງ Publish ແອັບກ່ອນ.',
                'This is the private AI Studio dev link — opens on this browser, but customers need the app Published first.'
              )}
            </div>
          )}

          {!isTargetLoopback && networkMode === 'lan' && (
            <div className="mt-2 w-full p-2 rounded-xl bg-emerald-50 border border-emerald-200 text-[10.5px] text-[#14532D] text-center">
              {tr(
                language,
                'ມືຖືຕ້ອງເຊື່ອມຕໍ່ Wi-Fi ຮ້ານ · ຖ້າມືຖືເປີດບໍ່ໄດ້ ໃຫ້ຄລິກ Allow-WiFi-QR-Firewall.bat ໃນໂຟລເດີໂປຣແກຣມ.',
                'Phone must use shop Wi-Fi · If blocked by Windows, run Allow-WiFi-QR-Firewall.bat.'
              )}
            </div>
          )}
        </div>

        <div className="flex items-center gap-2">
          <input
            type="text"
            readOnly
            value={targetUrl}
            className="flex-1 px-3 py-2 rounded-xl border border-[#E5DFD3] bg-[#FAF7F2] font-mono-num text-[11px] text-[#1A241E]"
          />
          <button
            type="button"
            onClick={handleCopy}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#14532D] text-white font-bold hover:bg-[#166534] cursor-pointer shrink-0"
          >
            {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
            {copied ? tr(language, 'ສຳເນົາແລ້ວ', 'Copied') : tr(language, 'ສຳເນົາ', 'Copy')}
          </button>
        </div>

        <div className="grid grid-cols-3 gap-2">
          <button
            type="button"
            onClick={() => void handleNativeShare()}
            className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl border border-emerald-300 bg-emerald-50 text-[#14532D] font-bold hover:bg-emerald-100 cursor-pointer"
          >
            <Share2 className="w-3.5 h-3.5" />
            {tr(language, 'ແຊລິ້ງ', 'Share')}
          </button>
          {qrDataUrl && (
            <a
              href={qrDataUrl}
              download={`lody-coffee-shop-${tab}-${branchId || 'main'}.png`}
              className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl border border-[#E5DFD3] bg-white text-[#1A241E] font-bold hover:bg-[#FAF7F2]"
            >
              <Download className="w-3.5 h-3.5" />
              {tr(language, 'ໂຫຼດ QR', 'Save QR')}
            </a>
          )}
          <a
            href={targetUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl border border-[#E5DFD3] bg-white text-[#1A241E] font-bold hover:bg-[#FAF7F2]"
          >
            <ExternalLink className="w-3.5 h-3.5" />
            {tr(language, 'ເປີດເບິ່ງ', 'Open')}
          </a>
        </div>
      </div>
    </DraggableModal>
  );
};
