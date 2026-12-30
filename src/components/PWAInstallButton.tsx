import React, { useState } from 'react';
import { Download } from 'lucide-react';
import { usePWAInstall } from './usePWAInstall';

export const PWAInstallButton: React.FC = () => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) return null;

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={() => void install()}
        aria-label="Install Boi Pora app"
        className="glass-btn min-h-[40px] px-3.5 rounded-full inline-flex items-center gap-1.5 text-xs font-medium whitespace-nowrap cursor-pointer"
      >
        <Download className="w-3.5 h-3.5" />
        <span className="hidden sm:inline">Install</span>
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          aria-label="How to install on iPhone or iPad"
          className="glass-btn min-h-[40px] px-3.5 rounded-full inline-flex items-center gap-1.5 text-xs font-medium whitespace-nowrap cursor-pointer"
        >
          <Download className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">Install</span>
        </button>

        {showIOSGuide && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-[#1F1A14]/28 backdrop-blur-md p-6"
            role="dialog"
            aria-modal="true"
            aria-label="Install Boi Pora on iOS"
          >
            <div className="glass-surface-strong w-full max-w-sm rounded-[30px] p-6 text-center">
              <h3 className="font-display text-2xl font-medium text-[#1F1A14] mb-2">
                Install Boi Pora
              </h3>
              <p className="text-sm text-[#52473A] leading-relaxed mb-5">
                Tap the <strong>Share</strong> icon in Safari, then choose <strong>Add to Home Screen</strong> for full-screen offline reading.
              </p>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="glass-cta-dark w-full min-h-[42px] rounded-full text-sm font-medium cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
};
