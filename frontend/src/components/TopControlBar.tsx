import React, { useEffect, useRef, useState } from 'react';
import {
  Layers,
  Moon,
  PanelRightClose,
  PanelRightOpen,
  Sun,
} from 'lucide-react';
import type {
  LayerVisibility,
  MapThemeMode,
  SessionFilter,
} from '../types/airQuality';

interface TopControlBarProps {
  sessionFilter: SessionFilter;
  onSessionChange: (val: SessionFilter) => void;
  mapTheme: MapThemeMode;
  onToggleTheme: () => void;
  layers: LayerVisibility;
  onToggleLayer: (key: keyof LayerVisibility) => void;
  isPanelOpen: boolean;
  onTogglePanel: () => void;
}

export const TopControlBar: React.FC<TopControlBarProps> = ({
  sessionFilter,
  onSessionChange,
  mapTheme,
  onToggleTheme,
  layers,
  onToggleLayer,
  isPanelOpen,
  onTogglePanel,
}) => {
  const [openMenu, setOpenMenu] = useState<'layers' | null>(null);
  const barRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (barRef.current && !barRef.current.contains(e.target as Node)) {
        setOpenMenu(null);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  const layerItems: Array<{ key: keyof LayerVisibility; label: string; desc: string }> = [
    { key: 'route', label: 'Jalur Rute GPS', desc: 'Garis lintasan sensor berdasarkan skor ISPU' },
    { key: 'points', label: 'Titik Pengukuran', desc: 'Marker interaktif tiap koordinat rekaman' },
    { key: 'halo', label: 'Halo Dispersi PM2.5', desc: 'Radius sebaran konsentrasi partikulat' },
    { key: 'spotlight', label: 'Focus Spotlight', desc: 'Vignette halus pemusat area peta' },
  ];

  return (
    <div
      ref={barRef}
      className="fixed top-2.5 left-2.5 right-2.5 z-[600] flex items-center justify-start gap-2 pointer-events-none sm:top-4 sm:left-4 sm:right-auto"
    >
      <div className="pointer-events-auto flex max-w-full items-center gap-1 sm:gap-1.5 rounded-full border border-white/90 bg-white/86 px-2 py-1 sm:px-3 sm:py-1.5 shadow-[0_10px_28px_rgba(14,116,144,0.14)] backdrop-blur-xl dark:border-sky-500/20 dark:bg-slate-900/88 dark:shadow-[0_10px_28px_rgba(0,0,0,0.45)]">
        {/* Logo Only (No Brand Text) */}
        <div
          title="Spatial Air Quality Monitor"
          className="flex items-center pr-1.5 sm:pr-2 border-r border-sky-200/70 dark:border-slate-800"
        >
          <div className="flex h-7 w-7 sm:h-8 sm:w-8 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-sky-500 to-blue-600 text-white shadow-[0_4px_12px_rgba(14,165,233,0.3)]">
            <svg
              width="15"
              height="15"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.1"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M17.5 19H9a7 7 0 1 1 6.71-9h1.79a4.5 4.5 0 1 1 0 9Z" />
              <path d="M12 13v3" />
              <circle cx="12" cy="18.5" r="0.8" />
            </svg>
          </div>
        </div>

        {/* Session Filter */}
        <select
          aria-label="Filter sesi waktu"
          value={sessionFilter}
          onChange={(e) => onSessionChange(e.target.value as SessionFilter)}
          className="h-7 sm:h-8 min-w-0 max-w-[138px] sm:max-w-none truncate rounded-full border border-sky-200/90 bg-sky-50/85 px-2.5 sm:px-3 text-[11px] sm:text-xs font-semibold text-sky-800 outline-none transition-colors hover:bg-sky-100/80 focus-visible:ring-2 focus-visible:ring-sky-500 dark:border-slate-700 dark:bg-slate-800/80 dark:text-sky-200 dark:hover:bg-slate-800"
        >
          <option value="ALL">Semua Riwayat</option>
          <option value="PAGI">Sesi Pagi (05–11)</option>
          <option value="SORE">Sesi Sore (15–21)</option>
        </select>

        {/* Layer Popover Trigger */}
        <div className="relative">
          <button
            type="button"
            onClick={() => setOpenMenu(openMenu === 'layers' ? null : 'layers')}
            aria-label="Layer Peta"
            className={`inline-flex h-7 sm:h-8 items-center gap-1.5 rounded-full border px-2.5 sm:px-3 text-[11px] sm:text-xs font-semibold whitespace-nowrap shrink-0 transition-colors focus-visible:ring-2 focus-visible:ring-sky-500 ${
              openMenu === 'layers'
                ? 'border-sky-600 bg-sky-600 text-white dark:border-sky-500 dark:bg-sky-500'
                : 'border-sky-200/90 bg-sky-50/85 text-sky-800 hover:bg-sky-100/80 dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-200 dark:hover:bg-slate-800'
            }`}
          >
            <Layers className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Layer</span>
          </button>

          {openMenu === 'layers' && (
            <div className="fixed left-3 right-3 top-14 z-[620] rounded-2xl border border-slate-200 bg-white/95 p-2.5 shadow-xl backdrop-blur-xl sm:absolute sm:left-0 sm:right-auto sm:top-10 sm:w-64 dark:border-slate-800 dark:bg-slate-900/95">
              <div className="px-2 py-1 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                Visibilitas Peta
              </div>
              <div className="mt-1 space-y-1">
                {layerItems.map((item) => {
                  const active = layers[item.key];
                  return (
                    <button
                      key={item.key}
                      type="button"
                      onClick={() => onToggleLayer(item.key)}
                      className="flex w-full items-start justify-between gap-2 rounded-lg px-2 py-1.5 text-left transition-colors hover:bg-slate-50 dark:hover:bg-slate-800/70"
                    >
                      <div>
                        <div className="text-xs font-medium text-slate-800 dark:text-slate-100">
                          {item.label}
                        </div>
                        <div className="text-[10.5px] text-slate-500 dark:text-slate-400">
                          {item.desc}
                        </div>
                      </div>
                      <span
                        className={`mt-0.5 inline-flex h-4 w-7 shrink-0 items-center rounded-full p-0.5 transition-colors ${
                          active ? 'bg-sky-600 dark:bg-sky-500' : 'bg-slate-300 dark:bg-slate-700'
                        }`}
                      >
                        <span
                          className={`h-3 w-3 rounded-full bg-white transition-transform ${
                            active ? 'translate-x-3' : 'translate-x-0'
                          }`}
                        />
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* Light / Dark Theme Switch */}
        <button
          type="button"
          onClick={onToggleTheme}
          title={mapTheme === 'dark' ? 'Beralih ke Mode Terang' : 'Beralih ke Mode Gelap'}
          aria-label={mapTheme === 'dark' ? 'Beralih ke Mode Terang' : 'Beralih ke Mode Gelap'}
          className="inline-flex h-7 sm:h-8 items-center gap-1.5 rounded-full border border-sky-200/90 bg-sky-50/85 px-2.5 sm:px-3 text-[11px] sm:text-xs font-semibold text-sky-800 whitespace-nowrap shrink-0 transition-colors hover:bg-sky-100/80 focus-visible:ring-2 focus-visible:ring-sky-500 dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-200 dark:hover:bg-slate-800"
        >
          {mapTheme === 'dark' ? (
            <>
              <Sun className="h-3.5 w-3.5 text-amber-400" />
              <span className="hidden sm:inline">Map Terang</span>
            </>
          ) : (
            <>
              <Moon className="h-3.5 w-3.5 text-sky-700" />
              <span className="hidden sm:inline">Map Gelap</span>
            </>
          )}
        </button>

        {/* Toggle Inspector Drawer */}
        <button
          type="button"
          onClick={onTogglePanel}
          title={isPanelOpen ? 'Sembunyikan Panel' : 'Tampilkan Panel'}
          aria-label={isPanelOpen ? 'Sembunyikan Panel' : 'Tampilkan Panel'}
          className="inline-flex h-7 sm:h-8 items-center gap-1.5 rounded-full border border-sky-200/90 bg-sky-50/85 px-2.5 sm:px-3 text-[11px] sm:text-xs font-semibold text-sky-800 whitespace-nowrap shrink-0 transition-colors hover:bg-sky-100/80 focus-visible:ring-2 focus-visible:ring-sky-500 dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-200 dark:hover:bg-slate-800"
        >
          {isPanelOpen ? (
            <PanelRightClose className="h-3.5 w-3.5" />
          ) : (
            <PanelRightOpen className="h-3.5 w-3.5" />
          )}
          <span className="hidden md:inline">{isPanelOpen ? 'Tutup Panel' : 'Buka Panel'}</span>
        </button>
      </div>
    </div>
  );
};
