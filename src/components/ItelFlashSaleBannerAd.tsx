import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { PageView } from '../types';
import {
  PromoAdConfig,
  getPromoAdConfig,
  syncPromoAdConfigFromServer,
} from '../utils/storage';

interface ItelFlashSaleBannerAdProps {
  activePage: PageView;
  onNavigate: (page: PageView) => void;
}

function MinimizeMark() {
  return (
    <svg width="14" height="14" viewBox="0 0 14 14" fill="none" aria-hidden="true">
      <path d="M2.5 7H11.5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="square" />
    </svg>
  );
}

function ExpandMark() {
  return (
    <svg width="12" height="12" viewBox="0 0 12 12" fill="none" aria-hidden="true">
      <path
        d="M2.5 7.75L6 4.25L9.5 7.75"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="square"
      />
    </svg>
  );
}

export default function ItelFlashSaleBannerAd({
  activePage,
  onNavigate,
}: ItelFlashSaleBannerAdProps) {
  const [adConfig, setAdConfig] = useState<PromoAdConfig>(() => getPromoAdConfig());
  const [isExpanded, setIsExpanded] = useState<boolean>(() => {
    return sessionStorage.getItem('vxt_itel_ad_minimized') !== 'true';
  });
  const [sceneIdx, setSceneIdx] = useState(0);
  const [countdownSecs, setCountdownSecs] = useState(4 * 3600 + 38 * 60 + 22);

  useEffect(() => {
    syncPromoAdConfigFromServer().then((synced) => setAdConfig(synced));
    const handleConfigUpdate = (e: Event) => {
      const updated = (e as CustomEvent<PromoAdConfig>).detail;
      if (updated) {
        setAdConfig(updated);
      } else {
        setAdConfig(getPromoAdConfig());
      }
    };
    window.addEventListener('vxt-ad-config-updated', handleConfigUpdate);
    return () => window.removeEventListener('vxt-ad-config-updated', handleConfigUpdate);
  }, []);

  const highlights = adConfig.highlights.length > 0 ? adConfig.highlights : [];

  useEffect(() => {
    if (highlights.length === 0) return;
    const timer = setInterval(() => {
      setSceneIdx((prev) => (prev + 1) % highlights.length);
    }, 3600);
    return () => clearInterval(timer);
  }, [highlights.length]);

  useEffect(() => {
    const clock = setInterval(() => {
      setCountdownSecs((prev) => (prev > 60 ? prev - 1 : 4 * 3600 + 38 * 60));
    }, 1000);
    return () => clearInterval(clock);
  }, []);

  // Keep Admin Console clean and respect Admin enable/disable toggle
  if (activePage === 'admin' || !adConfig.enabled) return null;

  const currentScene = highlights[sceneIdx % Math.max(1, highlights.length)] || {
    id: 'default',
    badge: adConfig.badgeLabel,
    line: adConfig.headline,
  };

  const toggleMinimize = (nextExpanded: boolean) => {
    setIsExpanded(nextExpanded);
    sessionStorage.setItem('vxt_itel_ad_minimized', nextExpanded ? 'false' : 'true');
  };

  const triggerAction = (mode: 'view' | 'claim') => {
    sessionStorage.setItem('vxt_itel_pending_action', mode);
    sessionStorage.setItem('vxt_itel_pending_product', adConfig.targetProductId);
    if (activePage !== 'buyfromudochukwu') {
      onNavigate('buyfromudochukwu');
    } else {
      window.dispatchEvent(
        new CustomEvent('vxt-itel-action', {
          detail: { mode, productId: adConfig.targetProductId },
        })
      );
    }
    toggleMinimize(false);
  };

  const formatCountdown = (secs: number) => {
    const h = Math.floor(secs / 3600);
    const m = Math.floor((secs % 3600) / 60);
    const s = secs % 60;
    return `${String(h).padStart(2, '0')}h:${String(m).padStart(2, '0')}m:${String(s).padStart(2, '0')}s`;
  };

  return (
    <AnimatePresence mode="wait">
      {isExpanded ? (
        <motion.aside
          key="itel-ad-expanded"
          aria-label="Promotional Campaign Flyer"
          initial={{ opacity: 0, y: 20, scale: 0.96 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: 16, scale: 0.96 }}
          transition={{ duration: 0.25, ease: 'easeOut' }}
          className="fixed bottom-3 left-3 right-20 sm:left-6 sm:right-auto sm:bottom-6 sm:w-[348px] z-40 bg-[#141824]/95 backdrop-blur-md border border-white/25 shadow-2xl overflow-hidden"
        >
          {/* Animated Shimmer Header */}
          <div className="bg-[#191f30] border-b border-white/15 px-3 py-2 flex items-center justify-between gap-2 relative overflow-hidden">
            <motion.div
              animate={{ x: ['-100%', '220%'] }}
              transition={{ repeat: Infinity, duration: 2.8, ease: 'linear' }}
              className="absolute inset-y-0 w-1/3 bg-gradient-to-r from-transparent via-amber-300/20 to-transparent pointer-events-none"
            />
            <div className="flex items-center gap-2 min-w-0 relative z-10">
              {adConfig.badgeLabel && (
                <motion.span
                  animate={{ opacity: [1, 0.7, 1] }}
                  transition={{ repeat: Infinity, duration: 1.6 }}
                  className="bg-amber-400 text-slate-950 px-1.5 py-0.5 text-[9px] font-mono font-bold uppercase tracking-wider shrink-0"
                >
                  {adConfig.badgeLabel}
                </motion.span>
              )}
              <span className="text-[10px] font-mono text-amber-300 truncate tabular-nums">
                {adConfig.tickerLabel} · {formatCountdown(countdownSecs)}
              </span>
            </div>

            <button
              type="button"
              onClick={() => toggleMinimize(false)}
              aria-label="Minimize flash deal"
              title="Minimize"
              className="p-1 text-slate-300 hover:text-white cursor-pointer relative z-10 shrink-0"
            >
              <MinimizeMark />
            </button>
          </div>

          {/* Animated Flyer Visual */}
          <div
            onClick={() => triggerAction('view')}
            className="relative aspect-[16/10] bg-[#0e111a] overflow-hidden cursor-pointer group"
          >
            <motion.img
              src={adConfig.flyerImage}
              alt={adConfig.headline}
              animate={{ scale: [1, 1.07, 1] }}
              transition={{ repeat: Infinity, duration: 10, ease: 'easeInOut' }}
              className="w-full h-full object-cover object-center"
            />

            <motion.div
              animate={{ x: ['-120%', '220%'] }}
              transition={{ repeat: Infinity, duration: 4.4, ease: 'easeInOut' }}
              className="absolute inset-y-0 w-1/3 bg-gradient-to-r from-transparent via-white/15 to-transparent -skew-x-12 pointer-events-none"
            />

            <div className="absolute inset-0 bg-gradient-to-t from-[#141824] via-[#141824]/20 to-transparent" />

            <div className="absolute bottom-2 left-3 right-3 flex items-end justify-between gap-2">
              <div className="min-w-0">
                <span className="text-[9px] font-mono text-amber-300 uppercase tracking-wider block truncate">
                  {adConfig.brandLine}
                </span>
                <p className="text-xs font-sans font-semibold text-white truncate">
                  {adConfig.headline}
                </p>
              </div>
              <div className="text-right shrink-0">
                <span className="text-sm font-sans font-bold text-white block leading-none tabular-nums">
                  {adConfig.priceDisplay}
                </span>
                {adConfig.comparePriceDisplay && (
                  <span className="text-[9px] font-mono text-slate-400 line-through tabular-nums">
                    {adConfig.comparePriceDisplay}
                  </span>
                )}
              </div>
            </div>
          </div>

          {/* Rotating Conversion Highlights + Action Row */}
          <div className="p-3 space-y-2.5 bg-[#141824]">
            <AnimatePresence mode="wait">
              <motion.div
                key={currentScene.id}
                initial={{ opacity: 0, y: 4 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -4 }}
                transition={{ duration: 0.2 }}
                className="text-[11px] font-sans text-slate-200 leading-snug"
              >
                <span className="text-emerald-300 font-mono text-[10px] uppercase block mb-0.5 truncate">
                  {currentScene.badge}
                </span>
                <span className="line-clamp-2">{currentScene.line}</span>
              </motion.div>
            </AnimatePresence>

            {highlights.length > 1 && (
              <div className="flex items-center gap-1">
                {highlights.map((sc, idx) => (
                  <button
                    key={sc.id || idx}
                    type="button"
                    onClick={() => setSceneIdx(idx)}
                    className={`h-0.5 transition-all cursor-pointer ${
                      sceneIdx === idx ? 'flex-1 bg-amber-300' : 'w-4 bg-white/20'
                    }`}
                    aria-label={`Promo highlight ${idx + 1}`}
                  />
                ))}
              </div>
            )}

            <div className="flex items-center gap-2 pt-0.5">
              <button
                type="button"
                onClick={() => triggerAction('claim')}
                className="flex-1 bg-white text-slate-950 hover:bg-slate-200 py-2 px-2.5 font-mono text-[10px] font-semibold uppercase tracking-wider transition-colors cursor-pointer whitespace-nowrap"
              >
                {adConfig.primaryCtaLabel}
              </button>
              <button
                type="button"
                onClick={() => triggerAction('view')}
                className="border border-white/25 hover:border-white text-white py-2 px-2.5 font-mono text-[10px] uppercase tracking-wider transition-colors cursor-pointer whitespace-nowrap"
              >
                {adConfig.secondaryCtaLabel}
              </button>
            </div>
          </div>
        </motion.aside>
      ) : (
        <motion.button
          key="itel-ad-minimized"
          type="button"
          onClick={() => toggleMinimize(true)}
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: 12 }}
          className="fixed bottom-3 left-3 sm:bottom-6 sm:left-6 z-40 max-w-[calc(100vw-5.75rem)] bg-[#141824]/95 backdrop-blur-md border border-white/25 hover:border-white/50 shadow-2xl px-2.5 py-2 flex items-center gap-2.5 cursor-pointer transition-colors"
        >
          <img
            src={adConfig.flyerImage}
            alt={adConfig.minimizedTitle}
            className="w-8 h-7 object-cover bg-[#0e111a] shrink-0"
          />
          <div className="min-w-0 text-left">
            <div className="flex items-center gap-1.5">
              <span className="w-1.5 h-1.5 rounded-full bg-amber-400 animate-pulse shrink-0" />
              <span className="text-[10px] font-mono text-amber-300 font-semibold uppercase tracking-wider truncate">
                {adConfig.minimizedTitle}
              </span>
            </div>
            <span className="text-[10px] font-mono text-slate-300 block truncate">
              {adConfig.minimizedSubtitle}
            </span>
          </div>
          <span className="text-slate-300 pl-1 shrink-0">
            <ExpandMark />
          </span>
        </motion.button>
      )}
    </AnimatePresence>
  );
}
