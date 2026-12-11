import React, { useEffect, useState } from 'react';
import { ArrowLeft, Check, Copy, ExternalLink, LogIn, RefreshCw, ShieldAlert } from 'lucide-react';
import { useCafe } from '../context/CafeContext';
import { BrandLogo } from './BrandLogo';
import { HERO_CAFE_IMAGE } from '../utils/starterSeed';
import { tr } from '../constants/i18n';
import { firebaseConfig } from '../lib/firebase';

interface Props {
  onBackStorefront: () => void;
  kdsNotice?: boolean;
}

export const AuthGate: React.FC<Props> = ({ onBackStorefront, kdsNotice = false }) => {
  const {
    firebaseUser,
    authReady,
    authBusy,
    accessDeniedMessage,
    loginWithGoogle,
    loginWithGoogleRedirect,
    cancelAuthBusy,
    logout,
    language,
    setLanguage,
    settings,
  } = useCafe();
  const [copiedHost, setCopiedHost] = useState(false);
  const [slowAuth, setSlowAuth] = useState(false);

  useEffect(() => {
    if (!authBusy) {
      setSlowAuth(false);
      return;
    }
    const id = window.setTimeout(() => setSlowAuth(true), 6000);
    return () => window.clearTimeout(id);
  }, [authBusy]);

  const currentHost = typeof window !== 'undefined' ? window.location.hostname : '';
  const currentPort = typeof window !== 'undefined' ? window.location.port : '';
  const isStandalone = typeof window !== 'undefined' && window.self === window.top;
  const isLanHttp =
    typeof window !== 'undefined' &&
    window.location.protocol === 'http:' &&
    /^\d{1,3}(\.\d{1,3}){3}$/.test(currentHost) &&
    currentHost !== '127.0.0.1';
  const isUnauthorizedDomainError = Boolean(
    accessDeniedMessage && accessDeniedMessage.includes('auth/unauthorized-domain')
  );
  const firebaseAuthSettingsUrl = `https://console.firebase.google.com/project/${firebaseConfig.projectId}/authentication/settings`;

  const storeTagline =
    language === 'lo'
      ? settings?.taglineLo || settings?.tagline || 'ລະບົບຈັດການຮ້ານສຳລັບພະນັກງານ'
      : settings?.tagline || settings?.taglineLo || 'Staff & Management Portal';

  const storeName =
    language === 'lo'
      ? settings?.businessNameLo || settings?.businessName || 'Sabaidee Lody & Café Shop'
      : settings?.businessName || settings?.businessNameLo || 'Sabaidee Lody & Café Shop';

  return (
    <div className="min-h-screen bg-[#FAF7F2] flex flex-col lg:flex-row">
      <div className="hidden lg:block lg:w-1/2 relative overflow-hidden bg-[#14532D]">
        <img
          src={HERO_CAFE_IMAGE}
          alt="SabaiBistro & Café Interior"
          className="w-full h-full object-cover opacity-85"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-[#1A241E]/85 via-[#1A241E]/35 to-transparent flex flex-col justify-end p-12 text-white">
          <p className="text-xs uppercase tracking-widest text-amber-300 font-semibold mb-2">
            Restaurant &amp; Café Operating System
          </p>
          <h2 className="text-3xl font-bold leading-tight mb-3">
            {tr(
              language,
              'ຂາຍງ່າຍ · ສູດອາຫານເຂົ້າໃຈທັນທີ · ດູແລສະມາຊິກຄົບວົງຈອນ',
              'Effortless POS · Visual Staff Recipes · Built-in Member Loyalty'
            )}
          </h2>
          <p className="text-sm text-white/80 max-w-md">
            {tr(
              language,
              'ອອກແບບມາໃຫ້ພະນັກງານໃໝ່ຮຽນຮູ້ພາຍໃນ 5 ນາທີ ດ້ວຍຄູ່ມືສູດແບບເປັນຂັ້ນຕອນ ແລະ ລະບົບສະສົມຄະແນນສະມາຊິກ.',
              'Designed for new staff to master recipes in minutes with step-by-step prep cards and seamless loyalty rewards.'
            )}
          </p>
        </div>
      </div>

      <div className="flex-1 flex flex-col justify-between p-6 sm:p-12">
        <div className="flex items-center justify-between">
          <button
            type="button"
            onClick={onBackStorefront}
            className="inline-flex items-center gap-2 text-sm font-medium text-[#4B554E] hover:text-[#1A241E] transition"
          >
            <ArrowLeft className="w-4 h-4" />
            {tr(language, 'ກັບໄປໜ້າຮ້ານອອນລາຍ', 'Back to Online Storefront')}
          </button>

          <div className="inline-flex rounded-lg border border-[#E5DFD3] bg-white p-0.5 text-xs font-semibold">
            <button
              type="button"
              onClick={() => setLanguage('lo')}
              className={`px-2.5 py-1 rounded-md transition ${
                language === 'lo' ? 'bg-[#14532D] text-white' : 'text-[#5C665E]'
              }`}
            >
              ລາວ
            </button>
            <button
              type="button"
              onClick={() => setLanguage('en')}
              className={`px-2.5 py-1 rounded-md transition ${
                language === 'en' ? 'bg-[#14532D] text-white' : 'text-[#5C665E]'
              }`}
            >
              EN
            </button>
          </div>
        </div>

        <div className="max-w-md w-full mx-auto my-12 bg-white border border-[#E5DFD3] rounded-2xl p-8 shadow-sm">
          <BrandLogo
            size="lg"
            subtitle={storeTagline}
          />

          <div className="mt-7">
            <h1 className="text-xl font-bold text-[#1A241E]">
              {kdsNotice
                ? tr(language, 'ເຊື່ອມຕໍ່ຈໍຄົວ / ບາ (KDS)', 'Connect KDS Station Screen')
                : tr(language, 'ເຂົ້າສູ່ລະບົບພະນັກງານ', 'Sign in to Staff Workspace')}
            </h1>
            <p className="text-sm text-[#5C665E] mt-1.5 leading-relaxed">
              {kdsNotice
                ? tr(
                    language,
                    'ກະລຸນາເຂົ້າລະບົບດ້ວຍບັນຊີພະນັກງານ 1 ຄັ້ງຢູ່ອຸປະກອນນີ້ (ເມື່ອເຂົ້າແລ້ວຈະສະແດງຈໍ KDS ເຕັມຈໍອັດຕະໂນມັດ). ຈໍລູກຄ້າ & ຈໍໂຕະວ່າງສາມາດເປີດໄດ້ໂດຍບໍ່ຕ້ອງລັອກອິນ.',
                    'Sign in once with an authorized staff account to pair this kitchen/bar screen. Customer Display and Lobby Table Monitor do not require login.'
                  )
                : tr(
                    language,
                    'ໃຊ້ບັນຊີ Google ທີ່ໄດ້ຮັບອະນຸຍາດຈາກເຈົ້າຂອງຮ້ານເພື່ອເຂົ້າ POS, ຈໍຄົວ, ຄູ່ມືສູດ ແລະ ສະມາຊິກ.',
                    'Sign in with your authorized Google account to access POS, KDS, Visual Recipes, and Members.'
                  )}
            </p>
          </div>

          {accessDeniedMessage && (
            <div className="mt-5 p-4 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-sm flex gap-3">
              <ShieldAlert className="w-5 h-5 shrink-0 text-amber-700 mt-0.5" />
              <div className="space-y-2 min-w-0 flex-1">
                <p className="whitespace-pre-line break-words leading-relaxed">
                  {accessDeniedMessage}
                </p>
                {isUnauthorizedDomainError && currentHost && (
                  <div className="space-y-2 pt-1">
                    <p className="text-xs leading-relaxed text-amber-800">
                      {tr(
                        language,
                        'ໂດເມນນີ້ຍັງບໍ່ທັນໄດ້ເພີ່ມໃນ Firebase Auth: ກົດຄັດລອກໂດເມນດ້ານລຸ່ມ → ກົດ "ເປີດຕັ້ງຄ່າ Firebase" → ເຂົ້າແຖບ Authorized domains → Add domain → ວາງຊື່ໂດເມນແລ້ວ Save.',
                        'This domain is not yet allowlisted in Firebase Auth: copy the domain below → click "Open Firebase Auth Settings" → go to Authorized domains → Add domain → paste and Save.'
                      )}
                    </p>
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          void navigator.clipboard?.writeText(currentHost).then(() => {
                            setCopiedHost(true);
                            setTimeout(() => setCopiedHost(false), 2000);
                          });
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white border border-amber-300 text-xs font-bold text-amber-900 hover:bg-amber-100 cursor-pointer"
                      >
                        {copiedHost ? (
                          <Check className="w-3.5 h-3.5 text-emerald-700" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )}
                        <span className="font-mono-num">{currentHost}</span>
                      </button>
                      <a
                        href={firebaseAuthSettingsUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#14532D] text-white text-xs font-bold hover:bg-[#114224]"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                        {tr(language, 'ເປີດຕັ້ງຄ່າ Firebase', 'Open Firebase Auth Settings')}
                      </a>
                    </div>
                  </div>
                )}
                {firebaseUser && (
                  <button
                    type="button"
                    onClick={logout}
                    className="text-xs font-semibold underline text-amber-800 cursor-pointer"
                  >
                    {tr(language, 'ປ່ຽນບັນຊີ Google ອື່ນ', 'Switch Google Account')}
                  </button>
                )}
              </div>
            </div>
          )}

          <div className="mt-6 space-y-2.5">
            <button
              type="button"
              disabled={!authReady || authBusy}
              onClick={loginWithGoogle}
              className="w-full inline-flex items-center justify-center gap-2.5 px-5 py-3.5 rounded-xl bg-[#14532D] text-white text-sm font-semibold hover:bg-[#114224] disabled:opacity-60 transition cursor-pointer"
            >
              <LogIn className="w-4 h-4" />
              {authBusy || !authReady
                ? tr(language, 'ກຳລັງເປີດໜ້າຕ່າງ Google...', 'Opening Google sign-in...')
                : tr(language, 'ເຂົ້າສູ່ລະບົບດ້ວຍ Google', 'Continue with Google')}
            </button>

            {isStandalone && (
              <button
                type="button"
                disabled={!authReady}
                onClick={loginWithGoogleRedirect}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl border border-[#E5DFD3] bg-[#FAF7F2] text-xs font-semibold text-[#1A241E] hover:bg-[#EFE9DD] disabled:opacity-60 transition cursor-pointer"
              >
                <ExternalLink className="w-3.5 h-3.5 text-[#14532D]" />
                {tr(
                  language,
                  'ເຂົ້າລະບົບແບບບໍ່ໃຊ້ Pop-up (ປ່ຽນໜ້າໂດຍກົງ)',
                  'Sign in without Pop-up (Full-page Redirect)'
                )}
              </button>
            )}

            {slowAuth && (
              <div className="p-3 rounded-xl bg-[#FAF7F2] border border-[#E5DFD3] text-xs text-[#4B554E] flex items-center justify-between gap-2">
                <span>
                  {tr(
                    language,
                    'ຖ້າໜ້າຕ່າງ Google ບໍ່ເດັ້ງຂຶ້ນ ກົດລອງໃໝ່ ຫຼື ເລືອກແບບບໍ່ໃຊ້ Pop-up.',
                    'If no popup appeared, retry or use full-page redirect.'
                  )}
                </span>
                <button
                  type="button"
                  onClick={cancelAuthBusy}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white border border-[#E5DFD3] text-[11px] font-bold text-[#14532D] hover:bg-[#EFE9DD] shrink-0 cursor-pointer"
                >
                  <RefreshCw className="w-3 h-3" />
                  {tr(language, 'ລອງໃໝ່', 'Reset')}
                </button>
              </div>
            )}

            {isLanHttp && (
              <p className="text-[11px] text-[#6B756D] leading-relaxed bg-[#FAF7F2] border border-[#E5DFD3] rounded-xl px-3 py-2">
                {tr(
                  language,
                  `ກຳລັງເປີດຜ່ານ http://${currentHost}${currentPort ? `:${currentPort}` : ''} — ຖ້າບຣາວເຊີບລັອກ Google Login ເທິງ IP ທຳມະດາ ໃຫ້ເປີດຜ່ານ http://localhost:${currentPort || '3000'} ຢູ່ເຄື່ອງຄອມຫຼັກ ຫຼື ໃຊ້ລິ້ງ HTTPS ອອນລາຍ.`,
                  `Running on plain HTTP LAN IP (${currentHost}). Some browsers restrict Google Login on non-HTTPS IPs — use http://localhost:${currentPort || '3000'} on the host PC or an HTTPS URL.`
                )}
              </p>
            )}
          </div>
        </div>

        <p className="text-center text-xs text-[#6B756D]">
          {storeName} · {storeTagline}
        </p>
      </div>
    </div>
  );
};
