import React, { useEffect, useState } from 'react';
import { Download, MoreVertical, PlusSquare, Share, Smartphone } from 'lucide-react';
import { tr } from '../constants/i18n';
import { DraggableModal } from './DraggableModal';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

// Keep a module-level ref so events fired before mount aren't lost
let cachedDeferredPrompt: BeforeInstallPromptEvent | null = null;
if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    cachedDeferredPrompt = e as BeforeInstallPromptEvent;
  });
}

interface Props {
  language: 'lo' | 'en';
  variant?: 'storefront' | 'compact';
  className?: string;
}

export const InstallAppButton: React.FC<Props> = ({
  language,
  variant = 'storefront',
  className = '',
}) => {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(
    () => cachedDeferredPrompt
  );
  const [isInstalled, setIsInstalled] = useState(false);
  const [isIOS, setIsIOS] = useState(false);
  const [isSecureOrigin, setIsSecureOrigin] = useState(true);
  const [guideOpen, setGuideOpen] = useState(false);

  useEffect(() => {
    const standalone =
      window.matchMedia('(display-mode: standalone)').matches ||
      (window.navigator as unknown as { standalone?: boolean }).standalone === true;
    setIsInstalled(standalone);

    const ua = window.navigator.userAgent.toLowerCase();
    setIsIOS(/iphone|ipad|ipod/.test(ua) || (ua.includes('mac') && navigator.maxTouchPoints > 1));
    setIsSecureOrigin(window.isSecureContext);

    const onBeforeInstall = (e: Event) => {
      e.preventDefault();
      const ev = e as BeforeInstallPromptEvent;
      cachedDeferredPrompt = ev;
      setDeferredPrompt(ev);
    };
    const onInstalled = () => {
      cachedDeferredPrompt = null;
      setDeferredPrompt(null);
      setIsInstalled(true);
      setGuideOpen(false);
    };

    window.addEventListener('beforeinstallprompt', onBeforeInstall);
    window.addEventListener('appinstalled', onInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', onBeforeInstall);
      window.removeEventListener('appinstalled', onInstalled);
    };
  }, []);

  if (isInstalled) return null;

  const handleClick = async () => {
    const promptEvent = deferredPrompt || cachedDeferredPrompt;
    if (promptEvent) {
      try {
        await promptEvent.prompt();
        const { outcome } = await promptEvent.userChoice;
        if (outcome === 'accepted') {
          cachedDeferredPrompt = null;
          setDeferredPrompt(null);
          setIsInstalled(true);
        }
        return;
      } catch {
        // Fall through to guided modal
      }
    }
    setGuideOpen(true);
  };

  return (
    <>
      <button
        type="button"
        onClick={() => void handleClick()}
        title={tr(
          language,
          'ຕິດຕັ້ງໄອຄອນລົງໜ້າຈໍມືຖື ເພື່ອກົດເຂົ້າສັ່ງໄດ້ເລີຍຄັ້ງຕໍ່ໄປ',
          'Add shop icon to your home screen for quick ordering'
        )}
        className={
          variant === 'storefront'
            ? `inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 sm:py-2 rounded-xl border border-emerald-300 bg-emerald-50 text-[11px] sm:text-xs font-bold text-[#14532D] hover:bg-emerald-100 transition cursor-pointer whitespace-nowrap shrink-0 ${className}`
            : `inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-emerald-300 bg-emerald-50 text-[11px] font-bold text-[#14532D] hover:bg-emerald-100 transition cursor-pointer whitespace-nowrap shrink-0 ${className}`
        }
      >
        <Download className="w-3.5 h-3.5 shrink-0" />
        <span>{tr(language, 'ຕິດຕັ້ງໄອຄອນ', 'Install App')}</span>
      </button>

      <DraggableModal
        open={guideOpen}
        onClose={() => setGuideOpen(false)}
        storageKey="pwa_install_guide"
        title={tr(
          language,
          'ຕິດຕັ້ງໄອຄອນ Sabaidee Lody ລົງໜ້າຈໍມືຖື',
          'Add Sabaidee Lody to Home Screen'
        )}
        maxWidthClass="max-w-sm"
      >
        <div className="space-y-3.5 text-xs text-[#3E4740] leading-relaxed">
          <div className="flex items-center gap-3 p-3 rounded-xl bg-emerald-50/70 border border-emerald-200">
            <img
              src="/icon-192.png"
              alt="Sabaidee Lody & Café Shop"
              className="w-12 h-12 rounded-xl border border-emerald-200 bg-white shrink-0 object-cover"
            />
            <div className="min-w-0">
              <div className="font-bold text-sm text-[#14532D] truncate">
                Sabaidee Lody Menu
              </div>
              <div className="text-[11px] text-[#4B554E]">
                {tr(
                  language,
                  'ບັນທຶກໄອຄອນໄວ້ໜ້າຈໍມືຖື ຄັ້ງຕໍ່ໄປກົດເຂົ້າສັ່ງເມນູໄດ້ທັນທີ ບໍ່ຕ້ອງສະແກນ QR ໃໝ່',
                  'Save icon to your phone so you can open the menu directly next time'
                )}
              </div>
            </div>
          </div>

          {isIOS ? (
            <ol className="space-y-2.5 bg-[#FAF7F2] border border-[#E5DFD3] rounded-xl p-3">
              <li className="flex items-start gap-2">
                <span className="w-5 h-5 rounded-full bg-[#14532D] text-white font-bold text-[11px] inline-flex items-center justify-center shrink-0 mt-0.5">
                  1
                </span>
                <span>
                  {tr(language, 'ເປີດລິ້ງນີ້ໃນ ', 'Open this link in ')}
                  <strong>Safari</strong>
                  {tr(language, ' ແລ້ວກົດປຸ່ມ ', ', then tap the ')}
                  <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-white border border-[#E5DFD3] font-bold text-[#1A241E]">
                    <Share className="w-3 h-3" /> Share
                  </span>
                  {tr(language, ' ດ້ານລຸ່ມ', ' button at the bottom')}
                </span>
              </li>
              <li className="flex items-start gap-2">
                <span className="w-5 h-5 rounded-full bg-[#14532D] text-white font-bold text-[11px] inline-flex items-center justify-center shrink-0 mt-0.5">
                  2
                </span>
                <span>
                  {tr(language, 'ເລື່ອນລົງ ແລ້ວກົດ ', 'Scroll down and tap ')}
                  <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-white border border-[#E5DFD3] font-bold text-[#1A241E]">
                    <PlusSquare className="w-3 h-3" />{' '}
                    {tr(language, 'Add to Home Screen / ເພີ່ມໃສ່ໜ້າຈໍຫຼັກ', 'Add to Home Screen')}
                  </span>
                </span>
              </li>
              <li className="flex items-start gap-2">
                <span className="w-5 h-5 rounded-full bg-[#14532D] text-white font-bold text-[11px] inline-flex items-center justify-center shrink-0 mt-0.5">
                  3
                </span>
                <span>
                  {tr(language, 'ກົດ ', 'Tap ')}
                  <strong>Add / ເພີ່ມ</strong>
                  {tr(language, ' ມຸມຂວາເທິງ — ສຳເລັດ!', ' at top right — done!')}
                </span>
              </li>
            </ol>
          ) : (
            <ol className="space-y-2.5 bg-[#FAF7F2] border border-[#E5DFD3] rounded-xl p-3">
              <li className="flex items-start gap-2">
                <span className="w-5 h-5 rounded-full bg-[#14532D] text-white font-bold text-[11px] inline-flex items-center justify-center shrink-0 mt-0.5">
                  1
                </span>
                <span>
                  {tr(language, 'ກົດປຸ່ມເມນູ ', 'Tap the browser menu ')}
                  <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-white border border-[#E5DFD3] font-bold text-[#1A241E]">
                    <MoreVertical className="w-3 h-3" /> ⋮
                  </span>
                  {tr(language, ' ມຸມຂວາເທິງ (Chrome / Edge)', ' at top right (Chrome / Edge)')}
                </span>
              </li>
              <li className="flex items-start gap-2">
                <span className="w-5 h-5 rounded-full bg-[#14532D] text-white font-bold text-[11px] inline-flex items-center justify-center shrink-0 mt-0.5">
                  2
                </span>
                <span>
                  {tr(language, 'ເລືອກ ', 'Select ')}
                  <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-white border border-[#E5DFD3] font-bold text-[#1A241E]">
                    <Smartphone className="w-3 h-3" />{' '}
                    {tr(language, 'Add to Home screen / ຕິດຕັ້ງແອັບ', 'Add to Home screen / Install app')}
                  </span>
                </span>
              </li>
              <li className="flex items-start gap-2">
                <span className="w-5 h-5 rounded-full bg-[#14532D] text-white font-bold text-[11px] inline-flex items-center justify-center shrink-0 mt-0.5">
                  3
                </span>
                <span>
                  {tr(language, 'ກົດ ', 'Tap ')}
                  <strong>Install / Add</strong>
                  {tr(language, ' — ໄອຄອນຈະປະກົດຢູ່ໜ້າຈໍມືຖືທັນທີ', ' — the icon will appear on your home screen')}
                </span>
              </li>
            </ol>
          )}

          {!isSecureOrigin && !isIOS && (
            <div className="p-2.5 rounded-xl bg-amber-50 border border-amber-200 text-[11px] text-[#78350F]">
              {tr(
                language,
                'ໝາຍເຫດ: ເທິງ Wi-Fi ພາຍໃນ (http://192.168.x.x) ບຣາວເຊີຈະໃຫ້ກົດເພີ່ມຜ່ານເມນູ ⋮ ດ້ານເທິງ (ຖ້າໃຊ້ລິ້ງອອນລາຍ https:// ຈະເດັ້ງປຸ່ມຕິດຕັ້ງອັດຕະໂນມັດ).',
                'Note: On local Wi-Fi (http://192.168.x.x), add the icon via the browser ⋮ menu above (HTTPS online links trigger one-tap install automatically).'
              )}
            </div>
          )}

          <button
            type="button"
            onClick={() => setGuideOpen(false)}
            className="w-full py-2 rounded-xl bg-[#14532D] text-white text-xs font-bold hover:bg-[#114224] cursor-pointer"
          >
            {tr(language, 'ເຂົ້າໃຈແລ້ວ', 'Got it')}
          </button>
        </div>
      </DraggableModal>
    </>
  );
};
