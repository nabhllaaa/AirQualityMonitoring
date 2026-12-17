import React, { useMemo, useRef, useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  CloudSun,
  Crosshair,
  Download,
  Pause,
  Play,
  RefreshCw,
  RotateCcw,
  Search,
  Upload,
} from 'lucide-react';
import type {
  AirQualityRecord,
  DataSourceMode,
  ForecastData,
  IspuCategory,
  TerkiniStatus,
} from '../types/airQuality';
import { exportRecordsToCsv, getIspuStyle } from '../utils/ispu';
import { TrendChart } from './TrendChart';
import { WeatherPanel } from './WeatherPanel';

export type InspectorTab = 'ringkasan' | 'riwayat' | 'putaran';

interface InspectorPanelProps {
  isOpen: boolean;
  activeTab: InspectorTab;
  onTabChange: (tab: InspectorTab) => void;
  records: AirQualityRecord[];
  filteredRecords: AirQualityRecord[];
  forecast: ForecastData | null;
  terkini: TerkiniStatus | null;
  selectedRecord: AirQualityRecord | null;
  sourceMode: DataSourceMode;
  isLoading: boolean;
  searchQuery: string;
  onSearchChange: (q: string) => void;
  categoryFilter: 'ALL' | IspuCategory;
  onCategoryFilterChange: (cat: 'ALL' | IspuCategory) => void;
  onResetRiwayatFilters: () => void;
  onSelectRecord: (rec: AirQualityRecord) => void;
  onRefresh: () => void;
  onFocusLatest: () => void;
  onUploadFile: (file: File) => void;
  // Route replay props
  isReplaying: boolean;
  replayIndex: number;
  replaySpeed: 1 | 2 | 5;
  onToggleReplay: () => void;
  onReplaySeek: (idx: number) => void;
  onReplaySpeedChange: (speed: 1 | 2 | 5) => void;
  onResetReplay: () => void;
  isMobileExpanded: boolean;
  onToggleMobileExpand: () => void;
}

const CATEGORIES: Array<'ALL' | IspuCategory> = [
  'ALL',
  'Baik',
  'Sedang',
  'Tidak Sehat',
  'Sangat Tidak Sehat',
  'Berbahaya',
];

const MONTHS_ID = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];

/** 2026-11-29T12:17:00 -> "29 Nov, 12:17 WIB" */
function formatForecastTarget(iso: string, withZone = true): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})/.exec(iso);
  if (!m) return iso;
  return `${Number(m[3])} ${MONTHS_ID[Number(m[2]) - 1]}, ${m[4]}:${m[5]}${withZone ? ' WIB' : ''}`;
}

// Titik tengah Bandar Lampung, dipakai bila belum ada rekaman yang bisa diperiksa
const FALLBACK_COORD = { lat: -5.4295, lng: 105.261 };

export const InspectorPanel: React.FC<InspectorPanelProps> = ({
  isOpen,
  activeTab,
  onTabChange,
  filteredRecords,
  forecast,
  terkini,
  selectedRecord,
  sourceMode,
  isLoading,
  searchQuery,
  onSearchChange,
  categoryFilter,
  onCategoryFilterChange,
  onResetRiwayatFilters,
  onSelectRecord,
  onRefresh,
  onFocusLatest,
  onUploadFile,
  isReplaying,
  replayIndex,
  replaySpeed,
  onToggleReplay,
  onReplaySeek,
  onReplaySpeedChange,
  onResetReplay,
  isMobileExpanded,
  onToggleMobileExpand,
}) => {
  const fileRef = useRef<HTMLInputElement | null>(null);
  const [isWeatherOpen, setIsWeatherOpen] = useState(false);

  const stats = useMemo(() => {
    if (!filteredRecords.length) {
      return { min: '-', avg: '-', max: '-', minRec: null, maxRec: null };
    }
    let minRec = filteredRecords[0];
    let maxRec = filteredRecords[0];
    let sum = 0;

    for (const r of filteredRecords) {
      sum += r.pm25;
      if (r.pm25 < minRec.pm25) minRec = r;
      if (r.pm25 > maxRec.pm25) maxRec = r;
    }

    return {
      min: minRec.pm25.toFixed(1),
      avg: (sum / filteredRecords.length).toFixed(1),
      max: maxRec.pm25.toFixed(1),
      minRec,
      maxRec,
    };
  }, [filteredRecords]);

  const topHotspots = useMemo(() => {
    return [...filteredRecords].sort((a, b) => b.pm25 - a.pm25).slice(0, 5);
  }, [filteredRecords]);

  const cleanestSpots = useMemo(() => {
    return [...filteredRecords].sort((a, b) => a.pm25 - b.pm25).slice(0, 5);
  }, [filteredRecords]);

  const inspectedRecord = selectedRecord ?? terkini?.data ?? filteredRecords[filteredRecords.length - 1] ?? null;
  const inspectedStyle = inspectedRecord ? getIspuStyle(inspectedRecord.ispu) : null;
  const forecastStyle = forecast ? getIspuStyle(forecast.ispu) : null;

  const statusText = useMemo(() => {
    if (isLoading) return 'Memuat data...';
    if (sourceMode === 'live' && terkini?.alat_aktif) return '● ESP32 Aktif';
    if (sourceMode === 'live') return '○ ESP32 Standby';
    if (sourceMode === 'custom') return '◐ Data Impor Lokal';
    return '◐ Simulasi Spasial (data sintetis)';
  }, [isLoading, sourceMode, terkini]);

  if (!isOpen) return null;

  const replaySorted = [...filteredRecords].sort(
    (a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime()
  );
  const currentReplayRec = replaySorted[replayIndex] ?? null;

  return (
    <aside
      className={`fixed bottom-2.5 left-2.5 right-2.5 z-[550] flex flex-col rounded-[22px] sm:rounded-[26px] border border-white/95 bg-gradient-to-b from-white/88 to-sky-50/84 shadow-[0_18px_44px_rgba(2,132,199,0.18)] backdrop-blur-xl transition-[height] duration-200 lg:top-4 lg:bottom-4 lg:left-auto lg:right-4 lg:h-auto lg:max-h-none lg:w-[392px] dark:border-sky-500/20 dark:from-slate-900/90 dark:to-slate-950/92 dark:shadow-[0_20px_48px_rgba(0,0,0,0.5)] ${
        isMobileExpanded ? 'h-[78vh]' : 'h-[46vh]'
      }`}
    >
      {/* Header */}
      <div className="flex items-center justify-between gap-2 border-b border-sky-100/90 px-4 pt-3 pb-2.5 sm:px-5 sm:pt-4 sm:pb-3 dark:border-slate-800/90">
        <div className="min-w-0">
          <h1 className="truncate text-sm sm:text-base font-bold tracking-tight text-sky-950 dark:text-slate-100">
            Bandar Lampung
          </h1>
          <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] sm:text-xs text-slate-500 dark:text-slate-400">
            <span className="font-mono-tabular">{filteredRecords.length} data tersaring</span>
            <span aria-hidden="true">·</span>
            <span
              className={
                sourceMode === 'live' && terkini?.alat_aktif
                  ? 'font-semibold text-emerald-600 dark:text-emerald-400'
                  : 'font-medium text-sky-700 dark:text-sky-400'
              }
            >
              {statusText}
            </span>
          </div>
        </div>

        {/* Mobile Sheet Expand / Collapse Handle */}
        <button
          type="button"
          onClick={onToggleMobileExpand}
          aria-label={isMobileExpanded ? 'Perkecil panel' : 'Perbesar panel'}
          className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-sky-200/80 bg-sky-50/80 text-sky-700 transition-colors hover:bg-sky-100 lg:hidden dark:border-slate-700 dark:bg-slate-800 dark:text-sky-300"
        >
          {isMobileExpanded ? (
            <ChevronDown className="h-4 w-4" />
          ) : (
            <ChevronUp className="h-4 w-4" />
          )}
        </button>
      </div>

      {/* Segmented Navigation Tabs */}
      <div className="px-4 pt-2.5 sm:px-5 sm:pt-3">
        <div className="grid grid-cols-3 gap-1 rounded-full border border-sky-200/80 bg-sky-100/60 p-1 dark:border-slate-800 dark:bg-slate-800/80">
          {(
            [
              { id: 'ringkasan', label: 'Ringkasan' },
              { id: 'riwayat', label: 'Riwayat' },
              { id: 'putaran', label: 'Putaran' },
            ] as const
          ).map((tab) => {
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => onTabChange(tab.id)}
                className={`rounded-full py-1.5 text-[11.5px] sm:text-xs font-semibold whitespace-nowrap shrink-0 transition-all duration-150 ${
                  active
                    ? 'bg-gradient-to-r from-sky-500 to-blue-600 text-white shadow-[0_4px_12px_rgba(14,165,233,0.28)]'
                    : 'text-sky-800 hover:text-sky-950 dark:text-slate-400 dark:hover:text-slate-200'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Scrollable Body */}
      <div
        className={`custom-scroll flex-1 overflow-y-auto px-4 py-3 sm:px-5 sm:py-3.5 ${
          activeTab === 'riwayat' ? 'flex flex-col' : 'space-y-3.5 sm:space-y-4'
        }`}
      >
        {/* TAB 1: RINGKASAN */}
        {activeTab === 'ringkasan' && (
          <>
            {/* Estimasi +3 jam: kartu tenang (tanpa animasi) yang membuka panel cuaca saat diklik */}
            <div>
              <button
                type="button"
                onClick={() => setIsWeatherOpen((o) => !o)}
                aria-expanded={isWeatherOpen}
                aria-controls="weather-panel"
                className="block w-full rounded-[20px] border border-sky-200/90 bg-sky-50/90 p-3.5 text-left text-sky-950 transition-colors hover:bg-sky-100/80 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-600 sm:p-4 dark:border-slate-700 dark:bg-slate-900/80 dark:text-slate-100 dark:hover:bg-slate-900"
              >
                <span className="flex flex-wrap items-start justify-between gap-2">
                  <span className="block">
                    <span className="block text-[11px] font-medium text-sky-800 dark:text-sky-300">
                      {forecast?.method === 'backend'
                        ? 'Estimasi PM2.5 +3 Jam (kota)'
                        : 'Estimasi +3 Jam (tren historis)'}
                    </span>
                    <span className="mt-0.5 flex items-baseline gap-1.5 sm:mt-1">
                      <span className="font-mono-tabular text-2xl font-bold tracking-tight text-sky-900 sm:text-3xl dark:text-white">
                        {forecast ? forecast.pm25_prediksi : '—'}
                      </span>
                      <span className="text-xs font-medium text-sky-800 dark:text-sky-300">
                        µg/m³
                      </span>
                    </span>
                  </span>
                  {forecast && forecastStyle && (
                    <span
                      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[10.5px] font-semibold whitespace-nowrap sm:text-[11px] ${forecastStyle.surfaceTintClass}`}
                    >
                      <CloudSun className="h-3.5 w-3.5 shrink-0" />
                      ISPU {forecast.ispu} · {forecast.kategori}
                    </span>
                  )}
                </span>

                <span className="mt-1 block text-[11px] text-sky-800 dark:text-slate-400">
                  {forecast?.method === 'backend'
                    ? forecast.waktu_data_terakhir
                      ? `Model LSTM · ${forecast.sumber ?? 'data kota'} s.d. ${formatForecastTarget(forecast.waktu_data_terakhir, false)}`
                      : `Model LSTM (AI Service) · ${forecast.sumber ?? 'data kota'}.`
                    : 'Perataan hingga 10 bacaan terakhir; bukan model AI.'}
                </span>

                <span className="mt-2.5 flex flex-wrap items-center justify-between gap-x-3 gap-y-1 border-t border-sky-200/80 pt-2 text-[11px] text-sky-900 sm:mt-3 sm:pt-2.5 sm:text-xs dark:border-slate-700 dark:text-slate-300">
                  <span>
                    Perkiraan untuk{' '}
                    <span className="font-semibold tabular-nums">
                      {forecast
                        ? formatForecastTarget(forecast.waktu_prediksi, forecast.method !== 'backend')
                        : 'Menghitung...'}
                    </span>
                  </span>
                  <span className="inline-flex shrink-0 items-center gap-1 font-semibold text-sky-700 dark:text-sky-300">
                    {isWeatherOpen ? 'Tutup cuaca' : 'Lihat cuaca'}
                    <ChevronDown
                      className={`h-3.5 w-3.5 transition-transform ${isWeatherOpen ? 'rotate-180' : ''}`}
                    />
                  </span>
                </span>
              </button>

              {isWeatherOpen && (
                <div className="mt-2">
                  <WeatherPanel
                    id="weather-panel"
                    lat={inspectedRecord?.latitude ?? FALLBACK_COORD.lat}
                    lng={inspectedRecord?.longitude ?? FALLBACK_COORD.lng}
                    locationName={inspectedRecord?.location_name}
                  />
                </div>
              )}
            </div>

            {/* Chart */}
            <section>
              <div className="mb-1.5 flex items-center justify-between">
                <h2 className="text-[11px] font-bold tracking-wide text-sky-800 uppercase dark:text-sky-300">
                  Grafik Tren PM2.5 &amp; Proyeksi
                </h2>
                <span className="text-[10.5px] text-slate-500 dark:text-slate-400">
                  Hover titik
                </span>
              </div>
              <TrendChart records={filteredRecords} forecast={forecast} />
            </section>

            {/* Spatial Summary Trio (Frosted Glass Tiles like SS) */}
            <section>
              <div className="mb-1.5 flex items-center justify-between">
                <h2 className="text-[11px] font-bold tracking-wide text-sky-800 uppercase dark:text-sky-300">
                  Analisis Spasial Putaran ({inspectedRecord?.node_code || 'PB-07'})
                </h2>
              </div>
              <div className="grid grid-cols-3 gap-2">
                <div className="rounded-2xl border border-sky-200/80 bg-white/78 px-2 py-2.5 text-center shadow-[0_2px_10px_rgba(14,165,233,0.06)] transition-transform duration-150 hover:-translate-y-0.5 dark:border-slate-800 dark:bg-slate-950/60">
                  <div className="text-[10px] font-semibold text-slate-500 dark:text-slate-400">
                    Min PM2.5
                  </div>
                  <div className="mt-0.5 font-mono-tabular text-sm font-bold text-emerald-600 dark:text-emerald-400">
                    {stats.min}
                  </div>
                </div>
                <div className="rounded-2xl border border-sky-200/80 bg-white/78 px-2 py-2.5 text-center shadow-[0_2px_10px_rgba(14,165,233,0.06)] transition-transform duration-150 hover:-translate-y-0.5 dark:border-slate-800 dark:bg-slate-950/60">
                  <div className="text-[10px] font-semibold text-slate-500 dark:text-slate-400">
                    Rata-rata
                  </div>
                  <div className="mt-0.5 font-mono-tabular text-sm font-bold text-sky-600 dark:text-sky-400">
                    {stats.avg}
                  </div>
                </div>
                <div className="rounded-2xl border border-sky-200/80 bg-white/78 px-2 py-2.5 text-center shadow-[0_2px_10px_rgba(14,165,233,0.06)] transition-transform duration-150 hover:-translate-y-0.5 dark:border-slate-800 dark:bg-slate-950/60">
                  <div className="text-[10px] font-semibold text-slate-500 dark:text-slate-400">
                    Max PM2.5
                  </div>
                  <div className="mt-0.5 font-mono-tabular text-sm font-bold text-rose-600 dark:text-rose-400">
                    {stats.max}
                  </div>
                </div>
              </div>
            </section>

            {/* Selected or Latest ESP32 Sensor Detail */}
            <section>
              <div className="mb-1.5 flex items-center justify-between">
                <h2 className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                  {selectedRecord
                    ? 'Detail Titik Terpilih'
                    : sourceMode === 'demo'
                      ? 'Titik Simulasi Terkini'
                      : sourceMode === 'custom'
                        ? 'Data Impor Terkini'
                        : 'Rekaman Sensor ESP32 Terkini'}
                </h2>
                {inspectedRecord?.location_name && (
                  <span className="max-w-[175px] truncate text-[11px] text-slate-500 dark:text-slate-400">
                    {inspectedRecord.location_name}
                  </span>
                )}
              </div>

              {inspectedRecord && inspectedStyle ? (
                <div className="divide-y divide-slate-200/70 rounded-xl border border-slate-200/80 bg-white/80 px-3 py-1 text-xs dark:divide-slate-800 dark:border-slate-800 dark:bg-slate-950/50">
                  <div className="flex items-center justify-between py-2">
                    <span className="text-slate-500 dark:text-slate-400">PM2.5 / ISPU</span>
                    <span className="font-mono-tabular font-semibold text-slate-900 dark:text-slate-100">
                      {inspectedRecord.pm25} µg/m³ ({inspectedRecord.ispu})
                    </span>
                  </div>
                  <div className="flex items-center justify-between py-2">
                    <span className="text-slate-500 dark:text-slate-400">Kondisi Udara</span>
                    <span className={`font-semibold ${inspectedStyle.textColorClass}`}>
                      {inspectedStyle.markerGlyph} {inspectedRecord.kategori}
                    </span>
                  </div>
                  <div className="flex items-center justify-between py-2">
                    <span className="text-slate-500 dark:text-slate-400">Suhu &amp; Kelembapan</span>
                    <span className="font-mono-tabular font-medium text-slate-800 dark:text-slate-200">
                      {inspectedRecord.temperature ?? '-'}°C · {inspectedRecord.humidity ?? '-'}% RH
                    </span>
                  </div>
                  <div className="flex items-center justify-between py-2">
                    <span className="text-slate-500 dark:text-slate-400">Koordinat GPS</span>
                    <span className="font-mono-tabular text-[11px] text-slate-600 dark:text-slate-300">
                      {inspectedRecord.latitude.toFixed(4)}, {inspectedRecord.longitude.toFixed(4)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between py-2">
                    <span className="text-slate-500 dark:text-slate-400">Waktu Rekam</span>
                    <span className="font-mono-tabular font-medium text-slate-800 dark:text-slate-200">
                      {(inspectedRecord.created_at || '').slice(0, 10)}{' '}
                      {inspectedRecord.timestamp_wib || (inspectedRecord.created_at || '').slice(11, 19)} WIB
                    </span>
                  </div>
                </div>
              ) : (
                <div className="rounded-xl border border-slate-200/80 p-3 text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
                  Belum ada data sensor yang tersedia.
                </div>
              )}

              {inspectedStyle && (
                <div
                  className={`mt-2.5 rounded-2xl border px-3 py-2.5 text-[11.5px] leading-relaxed ${inspectedStyle.surfaceTintClass}`}
                >
                  <div className="flex items-center justify-between gap-2 font-semibold">
                    <span>Rekomendasi Ambang Batas</span>
                    <span className="font-mono-tabular text-[10.5px]">
                      {inspectedStyle.thresholdRange} · {inspectedStyle.category}
                    </span>
                  </div>
                  <p className="mt-1 opacity-90">{inspectedStyle.advisory}</p>
                </div>
              )}
            </section>
          </>
        )}

        {/* TAB 2: RIWAYAT */}
        {activeTab === 'riwayat' && (
          <div className="flex min-h-0 flex-1 flex-col gap-3">
            {/* Search Input */}
            <div className="relative shrink-0">
              <Search className="pointer-events-none absolute left-3 top-2.5 h-3.5 w-3.5 text-slate-400" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => onSearchChange(e.target.value)}
                placeholder="Cari tanggal, lokasi, node, atau nilai PM2.5..."
                className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2 pl-8 pr-3 text-xs text-slate-900 placeholder-slate-400 outline-none focus:border-sky-500 focus:bg-white dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-100 dark:focus:border-sky-400 dark:focus:bg-slate-900"
              />
            </div>

            {/* Interactive Category Filter Bar */}
            <div className="custom-scroll flex shrink-0 flex-nowrap items-center gap-1.5 overflow-x-auto pb-1 lg:flex-wrap lg:overflow-visible lg:pb-0">
              {CATEGORIES.map((cat) => {
                const active = categoryFilter === cat;
                return (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => onCategoryFilterChange(cat)}
                    className={`rounded-lg border px-2.5 py-1 text-[11px] font-medium whitespace-nowrap shrink-0 transition-colors ${
                      active
                        ? 'border-sky-600 bg-sky-600 text-white dark:border-sky-500 dark:bg-sky-500'
                        : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800/60 dark:text-slate-300 dark:hover:bg-slate-800'
                    }`}
                  >
                    {cat === 'ALL' ? 'Semua' : cat}
                  </button>
                );
              })}

              {(searchQuery || categoryFilter !== 'ALL') && (
                <button
                  type="button"
                  onClick={onResetRiwayatFilters}
                  className="ml-auto rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-600 hover:bg-slate-50 whitespace-nowrap shrink-0 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700"
                >
                  Reset
                </button>
              )}
            </div>

            {/* Data Table */}
            <div className="custom-scroll min-h-28 flex-1 overflow-auto rounded-xl border border-slate-200/90 bg-white dark:border-slate-800 dark:bg-slate-950/60">
              <table className="w-full border-collapse text-left text-[11px]">
                <thead className="sticky top-0 z-10 border-b border-slate-200 bg-slate-50 text-slate-600 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300">
                  <tr>
                    <th className="px-2.5 py-2 font-semibold">Waktu</th>
                    <th className="px-2 py-2 text-right font-semibold">PM2.5</th>
                    <th className="px-2 py-2 text-right font-semibold">ISPU</th>
                    <th className="px-2 py-2 font-semibold">Kategori</th>
                    <th className="px-2.5 py-2 text-right font-semibold">Suhu</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
                  {filteredRecords.length === 0 ? (
                    <tr>
                      <td
                        colSpan={5}
                        className="px-3 py-8 text-center text-xs text-slate-500 dark:text-slate-400"
                      >
                        Tidak ada rekaman yang sesuai dengan filter.
                      </td>
                    </tr>
                  ) : (
                    [...filteredRecords].reverse().slice(0, 150).map((p) => {
                      const style = getIspuStyle(p.ispu);
                      const tgl = (p.created_at || '').slice(0, 10);
                      const jam = p.timestamp_wib || (p.created_at || '').slice(11, 19) || '-';
                      const isSel = selectedRecord?.id === p.id;
                      return (
                        <tr
                          key={p.id}
                          onClick={() => onSelectRecord(p)}
                          className={`cursor-pointer transition-colors ${
                            isSel
                              ? 'bg-sky-50 dark:bg-sky-950/50'
                              : 'hover:bg-slate-50 dark:hover:bg-slate-800/50'
                          }`}
                        >
                          <td className="px-2.5 py-2">
                            <div className="font-mono-tabular font-medium text-slate-800 dark:text-slate-200">
                              {jam}
                            </div>
                            <div className="font-mono-tabular text-[10px] text-slate-500 dark:text-slate-400">
                              {tgl}
                            </div>
                          </td>
                          <td className="px-2 py-2 text-right font-mono-tabular font-semibold text-slate-900 dark:text-slate-100">
                            {p.pm25}
                          </td>
                          <td className="px-2 py-2 text-right font-mono-tabular text-slate-700 dark:text-slate-300">
                            {p.ispu}
                          </td>
                          <td className={`px-2 py-2 font-medium whitespace-nowrap ${style.textColorClass}`}>
                            {style.markerGlyph} {p.kategori}
                          </td>
                          <td className="px-2.5 py-2 text-right font-mono-tabular text-slate-600 dark:text-slate-400">
                            {p.temperature ?? '-'}°C
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>

            {/* Table Footer Actions */}
            <div className="flex shrink-0 items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400">
              <span className="font-mono-tabular">
                Menampilkan {Math.min(filteredRecords.length, 150)} dari {filteredRecords.length}
              </span>
              <div className="flex items-center gap-1.5">
                <input
                  ref={fileRef}
                  type="file"
                  accept=".csv,.json"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) onUploadFile(f);
                    e.target.value = '';
                  }}
                />
                <button
                  type="button"
                  onClick={() => fileRef.current?.click()}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                >
                  <Upload className="h-3 w-3" />
                  <span>Impor</span>
                </button>
                <button
                  type="button"
                  onClick={() => exportRecordsToCsv(filteredRecords)}
                  disabled={filteredRecords.length === 0}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                >
                  <Download className="h-3 w-3" />
                  <span>Unduh CSV</span>
                </button>
              </div>
            </div>
          </div>
        )}

        {/* TAB 3: PUTARAN & REPLAY SPASIAL */}
        {activeTab === 'putaran' && (
          <div className="space-y-4">
            {/* Playback Controller */}
            <section className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-950/50">
              <div className="flex items-center justify-between">
                <h2 className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                  Simulasi Putaran Rute GPS
                </h2>
                <div className="flex items-center gap-1">
                  {([1, 2, 5] as const).map((spd) => (
                    <button
                      key={spd}
                      type="button"
                      onClick={() => onReplaySpeedChange(spd)}
                      className={`rounded-md px-2 py-0.5 font-mono-tabular text-[11px] font-medium transition-colors ${
                        replaySpeed === spd
                          ? 'bg-sky-600 text-white dark:bg-sky-500'
                          : 'text-slate-500 hover:bg-slate-200/70 dark:text-slate-400 dark:hover:bg-slate-800'
                      }`}
                    >
                      {spd}x
                    </button>
                  ))}
                </div>
              </div>

              <div className="mt-3 flex items-center gap-2">
                <button
                  type="button"
                  onClick={onToggleReplay}
                  disabled={replaySorted.length === 0}
                  className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-sky-600 px-3 text-xs font-semibold text-white transition-colors hover:bg-sky-700 disabled:opacity-40 dark:bg-sky-500 dark:hover:bg-sky-600"
                >
                  {isReplaying ? (
                    <>
                      <Pause className="h-3.5 w-3.5" />
                      <span>Jeda</span>
                    </>
                  ) : (
                    <>
                      <Play className="h-3.5 w-3.5" />
                      <span>Putar Rute</span>
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={onResetReplay}
                  title="Ulangi dari awal"
                  className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                </button>
                <input
                  type="range"
                  min={0}
                  max={Math.max(0, replaySorted.length - 1)}
                  value={Math.min(replayIndex, Math.max(0, replaySorted.length - 1))}
                  onChange={(e) => onReplaySeek(Number(e.target.value))}
                  disabled={replaySorted.length === 0}
                  className="h-1.5 flex-1 cursor-pointer accent-sky-600"
                />
              </div>

              {currentReplayRec && (
                <div className="mt-3 flex items-center justify-between border-t border-slate-200/80 pt-2.5 text-[11px] dark:border-slate-800">
                  <div>
                    <div className="font-medium text-slate-800 dark:text-slate-200">
                      {currentReplayRec.node_code || 'Titik'} ·{' '}
                      {currentReplayRec.location_name || 'Koridor Bandar Lampung'}
                    </div>
                    <div className="font-mono-tabular text-slate-500 dark:text-slate-400">
                      {(currentReplayRec.created_at || '').slice(0, 10)}{' '}
                      {currentReplayRec.timestamp_wib} WIB
                    </div>
                  </div>
                  <div className="text-right font-mono-tabular">
                    <div className="font-semibold text-slate-900 dark:text-slate-100">
                      {currentReplayRec.pm25} µg/m³
                    </div>
                    <div className={getIspuStyle(currentReplayRec.ispu).textColorClass}>
                      ISPU {currentReplayRec.ispu}
                    </div>
                  </div>
                </div>
              )}
            </section>

            {/* Hotspot Ranking */}
            <section>
              <h2 className="mb-2 text-xs font-semibold text-slate-700 dark:text-slate-300">
                Titik Konsentrasi Tertinggi
              </h2>
              <div className="divide-y divide-slate-200/70 rounded-xl border border-slate-200/80 bg-white dark:divide-slate-800 dark:border-slate-800 dark:bg-slate-950/50">
                {topHotspots.map((spot) => {
                  const style = getIspuStyle(spot.ispu);
                  return (
                    <button
                      key={`hot-${spot.id}`}
                      type="button"
                      onClick={() => onSelectRecord(spot)}
                      className="flex w-full items-center justify-between px-3 py-2 text-left text-xs transition-colors hover:bg-slate-50 dark:hover:bg-slate-800/50"
                    >
                      <div className="min-w-0 pr-2">
                        <div className="truncate font-medium text-slate-800 dark:text-slate-200">
                          {spot.location_name || spot.node_code || 'Titik Pantau'}
                        </div>
                        <div className="font-mono-tabular text-[10.5px] text-slate-500 dark:text-slate-400">
                          {(spot.created_at || '').slice(0, 10)} · {spot.timestamp_wib}
                        </div>
                      </div>
                      <div className="shrink-0 text-right font-mono-tabular">
                        <div className="font-semibold text-slate-900 dark:text-slate-100">
                          {spot.pm25} µg/m³
                        </div>
                        <div className={`text-[10.5px] font-medium ${style.textColorClass}`}>
                          {style.markerGlyph} {spot.kategori}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            </section>

            {/* Cleanest Corridor Ranking */}
            <section>
              <h2 className="mb-2 text-xs font-semibold text-slate-700 dark:text-slate-300">
                Titik Udara Terbersih
              </h2>
              <div className="divide-y divide-slate-200/70 rounded-xl border border-slate-200/80 bg-white dark:divide-slate-800 dark:border-slate-800 dark:bg-slate-950/50">
                {cleanestSpots.map((spot) => {
                  const style = getIspuStyle(spot.ispu);
                  return (
                    <button
                      key={`clean-${spot.id}`}
                      type="button"
                      onClick={() => onSelectRecord(spot)}
                      className="flex w-full items-center justify-between px-3 py-2 text-left text-xs transition-colors hover:bg-slate-50 dark:hover:bg-slate-800/50"
                    >
                      <div className="min-w-0 pr-2">
                        <div className="truncate font-medium text-slate-800 dark:text-slate-200">
                          {spot.location_name || spot.node_code || 'Titik Pantau'}
                        </div>
                        <div className="font-mono-tabular text-[10.5px] text-slate-500 dark:text-slate-400">
                          {(spot.created_at || '').slice(0, 10)} · {spot.timestamp_wib}
                        </div>
                      </div>
                      <div className="shrink-0 text-right font-mono-tabular">
                        <div className="font-semibold text-slate-900 dark:text-slate-100">
                          {spot.pm25} µg/m³
                        </div>
                        <div className={`text-[10.5px] font-medium ${style.textColorClass}`}>
                          {style.markerGlyph} {spot.kategori}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            </section>
          </div>
        )}
      </div>

      {/* Bottom Action Bar */}
      <div className="grid shrink-0 grid-cols-2 gap-2 sm:gap-2.5 border-t border-sky-100/90 px-4 py-2.5 sm:px-5 sm:py-3.5 dark:border-slate-800/90">
        <button
          type="button"
          onClick={onRefresh}
          disabled={isLoading}
          className="inline-flex h-9 items-center justify-center gap-1.5 rounded-2xl border border-sky-200 bg-white/90 px-3 text-xs font-semibold text-sky-800 whitespace-nowrap transition-all duration-150 hover:bg-sky-50 active:scale-[0.98] disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800/90 dark:text-sky-200 dark:hover:bg-slate-800"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${isLoading ? 'animate-spin' : ''}`} />
          <span>{isLoading ? 'Memuat...' : 'Refresh Data'}</span>
        </button>
        <button
          type="button"
          onClick={onFocusLatest}
          className="inline-flex h-9 items-center justify-center gap-1.5 rounded-2xl border border-sky-200 bg-white/90 px-3 text-xs font-semibold text-sky-800 whitespace-nowrap transition-all duration-150 hover:border-transparent hover:bg-gradient-to-r hover:from-sky-500 hover:to-blue-600 hover:text-white hover:shadow-[0_6px_16px_rgba(37,99,235,0.26)] active:scale-[0.98] dark:border-slate-700 dark:bg-slate-800/90 dark:text-sky-200 dark:hover:from-sky-500 dark:hover:to-blue-600 dark:hover:text-white"
        >
          <Crosshair className="h-3.5 w-3.5" />
          <span>Fokus Lokasi</span>
        </button>
      </div>
    </aside>
  );
};
