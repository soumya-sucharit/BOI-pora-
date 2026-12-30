import React from 'react';
import { FolderOpen, Loader2 } from 'lucide-react';

interface SignedOutLandingProps {
  onSignIn: () => void;
  onSignInBasic?: () => void;
  onUseLocalOffline: () => void;
  isSigningIn: boolean;
  notice?: string | null;
  showBasicFallback?: boolean;
}

const HERO_IMAGE = '/src/assets/images/boipora_hero_desk_1798633637422.jpg';

export const SignedOutLanding: React.FC<SignedOutLandingProps> = ({
  onSignIn,
  onSignInBasic,
  onUseLocalOffline,
  isSigningIn,
  notice,
  showBasicFallback,
}) => {
  return (
    <main className="relative min-h-screen w-full overflow-hidden bg-[#1D1813] flex flex-col justify-end lg:justify-between p-5 sm:p-10 lg:p-14">
      {/* Full-bleed natural desk photograph — bright, unboxed, atmospheric */}
      <img
        src={HERO_IMAGE}
        alt="Quiet reading desk with linen book and teacup by a sunlit window"
        referrerPolicy="no-referrer"
        className="absolute inset-0 w-full h-full object-cover object-center opacity-80"
      />
      <div
        aria-hidden="true"
        className="absolute inset-0 bg-gradient-to-tr from-[#14100C]/88 via-[#19140F]/46 to-[#19140F]/18"
      />

      {/* Quiet wordmark anchored top-left */}
      <header className="relative z-10 hidden lg:flex items-center justify-between">
        <span className="font-display text-2xl font-medium text-[#F5EFE4] tracking-[-0.02em]">
          Boi Pora
        </span>
      </header>

      {/* Asymmetric left-aligned Apple Liquid Glass folio sheet — breaks the centered-box template */}
      <section className="relative z-10 w-full max-w-[460px] rounded-[30px] p-7 sm:p-10 text-left bg-gradient-to-br from-[#FFFDF9]/84 via-[#F6EFE2]/70 to-[#F3ECDE]/78 backdrop-blur-[38px] saturate-[205%] border border-white/60 shadow-[inset_0_1px_0_rgba(255,255,255,0.9),0_28px_72px_rgba(0,0,0,0.28)]">
        <p className="lg:hidden font-display text-lg font-medium text-[#2A231B] mb-4">
          Boi Pora
        </p>

        <h1 className="font-display text-[2.25rem] sm:text-[2.85rem] font-medium text-[#1C1712] leading-[1.04] mb-4 [text-wrap:balance]">
          A quiet room for your PDF books
        </h1>

        <p className="text-[14px] sm:text-[15px] text-[#4C4236] leading-[1.6] mb-5">
          Open books from your device or Google Drive. Your progress, notes, saved words, and audio stay cached for offline reading.
        </p>

        <p className="text-xs text-[#6B5F50] mb-7 flex items-center gap-2 flex-wrap">
          <span>Single-page flip</span>
          <span aria-hidden="true">·</span>
          <span>Bangla & English</span>
          <span aria-hidden="true">·</span>
          <span>US narration</span>
        </p>

        {notice && (
          <div
            role="alert"
            className="mb-5 rounded-xl bg-[#7A3E2E]/10 border border-[#7A3E2E]/22 px-4 py-3 text-xs sm:text-sm text-[#5C291B] leading-relaxed"
          >
            <p>{notice}</p>
            {showBasicFallback && onSignInBasic && (
              <button
                type="button"
                onClick={onSignInBasic}
                disabled={isSigningIn}
                className="mt-2.5 text-xs font-medium underline underline-offset-4 text-[#5C291B] hover:text-[#1C1712] cursor-pointer disabled:opacity-50"
              >
                Try signing in without Google Drive access
              </button>
            )}
          </div>
        )}

        <div className="flex flex-col items-start gap-3">
          <button
            type="button"
            className="gsi-material-button w-full sm:w-auto sm:min-w-[260px]"
            onClick={onSignIn}
            disabled={isSigningIn}
          >
            {isSigningIn ? (
              <Loader2 className="w-4 h-4 animate-spin text-[#64584A]" />
            ) : (
              <svg
                version="1.1"
                xmlns="http://www.w3.org/2000/svg"
                viewBox="0 0 48 48"
                className="w-5 h-5 shrink-0"
                aria-hidden="true"
              >
                <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
                <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
                <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
                <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
              </svg>
            )}
            <span>{isSigningIn ? 'Signing in...' : 'Sign in with Google'}</span>
          </button>

          <button
            type="button"
            onClick={onUseLocalOffline}
            className="inline-flex items-center gap-2 text-xs sm:text-[13px] font-medium text-[#4C4236] hover:text-[#1C1712] underline underline-offset-4 decoration-[#1C1712]/25 hover:decoration-[#1C1712] transition-colors py-1.5 cursor-pointer"
          >
            <FolderOpen className="w-3.5 h-3.5" />
            <span>Read a PDF from this device offline</span>
          </button>
        </div>
      </section>
    </main>
  );
};
