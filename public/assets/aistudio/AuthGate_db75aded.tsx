import { useState } from 'react';
import { ArrowLeft, Check, Copy, LogOut, ShieldAlert, ShieldCheck } from 'lucide-react';
import { useCafe } from '../context/CafeContext';
import { BrandLogo } from './BrandLogo';
import { PWAInstallButton } from './PWAInstallButton';

export function AuthGate() {
  const { accessStatus, firebaseUser, authError, signInWithGoogle, logout, setAppSurface, settings, lang, setLang } =
    useCafe();
  const [copiedHost, setCopiedHost] = useState(false);

  if (accessStatus === 'loading') {
    return (
      <div className="min-h-screen bg-[#FAF7F2] flex items-center justify-center p-6">
        <div className="bg-white border border-[#E5DFD3] rounded-2xl p-8 max-w-sm w-full text-center shadow-sm">
          <div className="w-10 h-10 rounded-full border-2 border-[#14532D] border-t-transparent animate-spin mx-auto mb-4" />
          <p className="text-sm font-semibold text-[#1A241E]">
            {lang === 'lo' ? 'ກຳລັງກວດສອບສິດການເຂົ້າໃຊ້...' : 'Verifying staff access...'}
          </p>
          <p className="text-xs text-[#526056] mt-1">
            {lang === 'lo' ? settings.businessNameLo || settings.businessName : settings.businessName}
          </p>
        </div>
      </div>
    );
  }

  if (accessStatus === 'uninvited' || accessStatus === 'inactive') {
    return (
      <div className="min-h-screen bg-[#FAF7F2] flex items-center justify-center p-6">
        <div className="bg-white border border-[#E5DFD3] rounded-2xl p-8 max-w-md w-full shadow-sm">
          <div className="w-12 h-12 rounded-xl bg-amber-50 text-amber-700 flex items-center justify-center mb-4">
            <ShieldAlert className="w-6 h-6" />
          </div>
          <h1 className="text-xl font-bold text-[#1A241E]">
            {accessStatus === 'inactive'
              ? lang === 'lo'
                ? 'ບັນຊີຖືກລະງັບການນຳໃຊ້'
                : 'Account Suspended'
              : lang === 'lo'
                ? 'ລໍຖ້າການກຳນົດສິດເຂົ້າໃຊ້'
                : 'Pending Staff Authorization'}
          </h1>
          <p className="text-sm text-[#526056] mt-2 leading-relaxed">
            {accessStatus === 'inactive'
              ? lang === 'lo'
                ? 'ບັນຊີຂອງທ່ານຖືກປິດການນຳໃຊ້ຊົ່ວຄາວໂດຍເຈົ້າຂອງລະບົບ.'
                : 'Your staff account has been deactivated by the business owner.'
              : lang === 'lo'
                ? 'ອີເມວຂອງທ່ານຍັງບໍ່ໄດ້ຮັບການອະນຸຍາດໃນລະບົບ. ກະລຸນາແຈ້ງເຈົ້າຂອງຮ້ານໃຫ້ເພີ່ມອີເມວນີ້ໃນໜ້າ "ຕັ້ງຄ່າ & ຄວາມປອດໄພ" ກ່ອນ.'
                : 'Your email has not been invited yet. Please ask the Owner to invite this email in Settings & Security.'}
          </p>
          <div className="mt-4 px-3.5 py-2.5 rounded-lg bg-[#FAF7F2] border border-[#E5DFD3] text-sm font-mono-num text-[#1A241E]">
            {firebaseUser?.email}
          </div>
          {authError && (
            <div className="mt-3 px-3.5 py-2.5 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700 break-words">
              {authError}
            </div>
          )}
          <div className="mt-6 flex flex-col gap-2">
            <button
              type="button"
              onClick={logout}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg border border-[#E5DFD3] bg-white text-[#1A241E] text-sm font-semibold hover:bg-[#FAF7F2] cursor-pointer"
            >
              <LogOut className="w-4 h-4" />
              {lang === 'lo' ? 'ອອກຈາກລະບົບ / ປ່ຽນບັນຊີ' : 'Sign Out / Switch Account'}
            </button>
            <button
              type="button"
              onClick={() => setAppSurface('online_store')}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold text-[#14532D] hover:bg-emerald-50 cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              {lang === 'lo' ? 'ກັບໄປໜ້າເວັບເພດຂອງຮ້ານ' : 'Back to Restaurant Webpage'}
            </button>
          </div>
        </div>
      </div>
    );
  }

  const currentHostname = typeof window !== 'undefined' ? window.location.hostname : '';

  return (
    <div className="min-h-screen bg-[#FAF7F2] flex items-center justify-center p-6">
      <div className="max-w-md w-full bg-white border border-[#E5DFD3] rounded-2xl p-8 shadow-sm">
        <div className="flex items-center justify-between gap-3 mb-6">
          <div className="flex items-center gap-3">
            <BrandLogo size="lg" />
            <div>
              <h1 className="text-lg font-bold text-[#1A241E]">
                {lang === 'lo' ? settings.businessNameLo || settings.businessName : settings.businessName}
              </h1>
              <p className="text-xs text-[#526056]">
                {lang === 'lo' ? 'ລະບົບບໍລິຫານຮ້ານອາຫານ ແລະ ຮ້ານກາເຟ' : 'Restaurant & Café Management Platform'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setLang(lang === 'lo' ? 'en' : 'lo')}
            className="px-2.5 py-1 rounded-lg border border-[#E5DFD3] text-xs font-semibold text-[#1A241E] hover:bg-[#FAF7F2] cursor-pointer"
          >
            {lang === 'lo' ? 'EN' : 'ລາວ'}
          </button>
        </div>

        <div className="space-y-3 text-sm text-[#526056] mb-6">
          <div className="flex items-start gap-2.5">
            <ShieldCheck className="w-4 h-4 text-[#14532D] shrink-0 mt-0.5" />
            <span>
              {lang === 'lo'
                ? 'ຂາຍໜ້າຮ້ານ POS, ແຜນຜັງໂຕະ, KDS ຄົວ/ບາກາເຟ ແລະ ສັ່ງອອນລາຍ'
                : 'POS Sales, Floor Plan Tables, Kitchen & Bar KDS, and Online Ordering'}
            </span>
          </div>
          <div className="flex items-start gap-2.5">
            <ShieldCheck className="w-4 h-4 text-[#14532D] shrink-0 mt-0.5" />
            <span>
              {lang === 'lo'
                ? 'ສູດອາຫານ, ຫັກສາງອັດຕະໂນມັດ (FEFO/WAC), ຈັດຊື້, ການເງິນ & ເງິນເດືອນ'
                : 'Recipes, Automated FEFO/WAC Stock, Purchasing, Accounting & Payroll'}
            </span>
          </div>
          <div className="flex items-start gap-2.5">
            <ShieldCheck className="w-4 h-4 text-[#14532D] shrink-0 mt-0.5" />
            <span>
              {lang === 'lo'
                ? 'ຮອງຮັບຫຼາຍສາຂາ · ຫຼາຍສະກຸນເງິນ (LAK / THB / USD) · Windows App'
                : 'Multi-Branch · Multi-Currency (LAK / THB / USD) · Windows Installable'}
            </span>
          </div>
        </div>

        {authError && (
          <div className="mb-4 px-3.5 py-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-800 space-y-2">
            <div className="font-semibold break-words">{authError}</div>
            {authError.includes('unauthorized-domain') && (
              <div className="pt-2 border-t border-red-200/80 space-y-1.5 text-[11px] leading-relaxed text-red-900">
                <div className="font-bold">
                  {lang === 'lo'
                    ? 'ວິທີແກ້ໄຂ Domain ຍັງບໍ່ໄດ້ຮັບອະນຸຍາດ:'
                    : 'How to fix unauthorized domain:'}
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  <span>{lang === 'lo' ? '1. ເພີ່ມ Domain ນີ້ໃຫ້ຕົງເປະ:' : '1. Add this exact domain:'}</span>
                  <code className="px-1.5 py-0.5 rounded bg-white border border-red-200 font-mono-num font-bold select-all">
                    {currentHostname}
                  </code>
                  {currentHostname && (
                    <button
                      type="button"
                      onClick={() => {
                        void navigator.clipboard?.writeText(currentHostname);
                        setCopiedHost(true);
                        setTimeout(() => setCopiedHost(false), 2000);
                      }}
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-white border border-red-200 text-[10px] font-bold text-[#14532D] hover:bg-emerald-50 cursor-pointer"
                    >
                      {copiedHost ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                      {copiedHost ? (lang === 'lo' ? 'ກັອບປີ້ແລ້ວ' : 'Copied') : lang === 'lo' ? 'ກັອບປີ້' : 'Copy'}
                    </button>
                  )}
                </div>
                <div className="text-[10px] text-red-800">
                  {lang === 'lo'
                    ? '⚠️ ໝາຍເຫດ: ຖ້າໃຊ້ localhost ໃຫ້ໃສ່ແຕ່ຄຳວ່າ localhost ຫຼື 127.0.0.1 (ຫ້າມໃສ່ :4173, :3000 ຫຼື .com ຕໍ່ທ້າຍ).'
                    : '⚠️ Note: For local preview, add "localhost" or "127.0.0.1" (do not append :4173, :3000, or .com).'}
                </div>
                <div>
                  <a
                    href="https://console.firebase.google.com/project/restaurant-and-cafe-system/authentication/settings"
                    target="_blank"
                    rel="noreferrer"
                    className="inline-block font-bold underline text-[#14532D] hover:text-[#166534]"
                  >
                    {lang === 'lo' ? 'ເປີດໜ້າຕັ້ງຄ່າ Authorized domains ໃນ Firebase Console →' : 'Open Firebase Console Authorized Domains →'}
                  </a>
                </div>
                <div>
                  {lang === 'lo'
                    ? '2. ຫຼື ເປີດຜ່ານລິ້ງຖາວອນ https://restaurant-and-cafe-system.web.app (ຫຼັງຈາກ Download ZIP ແລະ ກົດ Install-SabaiBistro.bat ແລ້ວ).'
                    : '2. Or open https://restaurant-and-cafe-system.web.app after running Install-SabaiBistro.bat.'}
                </div>
              </div>
            )}
          </div>
        )}

        <button
          type="button"
          onClick={signInWithGoogle}
          className="w-full inline-flex items-center justify-center gap-2.5 px-4 py-3 rounded-xl bg-[#14532D] text-white text-sm font-semibold hover:bg-[#166534] transition-colors cursor-pointer"
        >
          <svg className="w-4 h-4 bg-white rounded-full p-0.5" viewBox="0 0 24 24" aria-hidden="true">
            <path
              fill="#EA4335"
              d="M12 5c1.6 0 3.1.6 4.2 1.6l3.1-3.1C17.4 1.7 14.9 1 12 1 7.4 1 3.5 3.6 1.6 7.4l3.7 2.8C6.2 7.2 8.9 5 12 5z"
            />
            <path
              fill="#4285F4"
              d="M23.5 12.3c0-.8-.1-1.6-.2-2.3H12v4.5h6.5c-.3 1.5-1.1 2.8-2.4 3.6l3.7 2.9c2.2-2 3.7-5 3.7-8.7z"
            />
            <path
              fill="#FBBC05"
              d="M5.3 14.8c-.2-.8-.4-1.8-.4-2.8s.2-2 .4-2.8L1.6 6.4C.6 8.4 0 10.6 0 12.9s.6 4.5 1.6 6.5l3.7-2.8v-1.8z"
            />
            <path
              fill="#34A853"
              d="M12 24c3.2 0 6-1.1 8-3l-3.7-2.9c-1.1.7-2.5 1.2-4.3 1.2-3.1 0-5.8-2.1-6.7-5l-3.7 2.8C3.5 21.4 7.4 24 12 24z"
            />
          </svg>
          {lang === 'lo' ? 'ເຂົ້າສູ່ລະບົບດ້ວຍ Google' : 'Sign in with Google'}
        </button>

        <button
          type="button"
          onClick={() => setAppSurface('online_store')}
          className="mt-3 w-full inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold text-[#526056] hover:bg-[#FAF7F2] cursor-pointer"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          {lang === 'lo' ? 'ກັບໄປໜ້າເວັບເພດຂອງຮ້ານ' : 'Back to Restaurant Webpage'}
        </button>

        <div className="mt-3 flex justify-center">
          <PWAInstallButton variant="compact" />
        </div>
      </div>
    </div>
  );
}
