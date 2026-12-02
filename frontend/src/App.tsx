import { useCallback, useEffect, useMemo, useState } from 'react';
import { AlertTriangle, ShieldAlert, X } from 'lucide-react';
import { AirQualityMap } from './components/AirQualityMap';
import { InspectorPanel, type InspectorTab } from './components/InspectorPanel';
import { TopControlBar } from './components/TopControlBar';
import {
  buildForecastFromRecords,
  generateBandarLampungDataset,
  loadTelemetryBundle,
  parseImportedFile,
} from './data/airQualityService';
import type {
  AirQualityRecord,
  DataSourceMode,
  ForecastData,
  IspuCategory,
  LayerVisibility,
  MapThemeMode,
  SessionFilter,
  TerkiniStatus,
} from './types/airQuality';
import { cleanGpsOutliers, extractWibHour, getIspuStyle } from './utils/ispu';

export default function App() {
  const [records, setRecords] = useState<AirQualityRecord[]>([]);
  const [forecast, setForecast] = useState<ForecastData | null>(null);
  const [terkini, setTerkini] = useState<TerkiniStatus | null>(null);
  const [sourceMode, setSourceMode] = useState<DataSourceMode>('demo');
  const [apiBaseUrl, setApiBaseUrl] = useState<string>(
    import.meta.env.VITE_AIR_QUALITY_API_URL ?? ''
  );
  const [isLoading, setIsLoading] = useState<boolean>(true);

  const [sessionFilter, setSessionFilter] = useState<SessionFilter>('ALL');
  const [categoryFilter, setCategoryFilter] = useState<'ALL' | IspuCategory>('ALL');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [selectedRecord, setSelectedRecord] = useState<AirQualityRecord | null>(null);

  const [mapTheme, setMapTheme] = useState<MapThemeMode>('light');
  const [layers, setLayers] = useState<LayerVisibility>({
    route: true,
    points: true,
    halo: false,
    spotlight: false,
  });

  const [isPanelOpen, setIsPanelOpen] = useState<boolean>(true);
  const [isMobileExpanded, setIsMobileExpanded] = useState<boolean>(false);
  const [activeTab, setActiveTab] = useState<InspectorTab>('ringkasan');
  const [focusTarget, setFocusTarget] = useState<{
    lat: number;
    lng: number;
    zoom?: number;
    ts: number;
  } | null>(null);

  // Route Replay State
  const [isReplaying, setIsReplaying] = useState<boolean>(false);
  const [replayIndex, setReplayIndex] = useState<number>(0);
  const [replaySpeed, setReplaySpeed] = useState<1 | 2 | 5>(1);
  const [notice, setNotice] = useState<string | null>(null);
  const [dismissedHazardId, setDismissedHazardId] = useState<string | number | null>(null);

  // Sync Tailwind dark class on <html>
  useEffect(() => {
    const root = document.documentElement;
    if (mapTheme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
  }, [mapTheme]);

  // Auto-dismiss transient feedback notice
  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(() => setNotice(null), 3200);
    return () => clearTimeout(t);
  }, [notice]);

  const fetchAllData = useCallback(async (customUrl?: string) => {
    setIsLoading(true);
    try {
      const bundle = await loadTelemetryBundle(customUrl ?? apiBaseUrl);
      setRecords(bundle.records);
      setForecast(bundle.forecast);
      setTerkini(bundle.terkini);
      setSourceMode(bundle.sourceMode);
      setNotice(bundle.warning ?? null);
      setSelectedRecord(null);
      setReplayIndex(0);
      setIsReplaying(false);
    } catch (error) {
      setNotice(
        error instanceof Error
          ? `Gagal memuat data kualitas udara: ${error.message}`
          : 'Gagal memuat data kualitas udara.'
      );
    } finally {
      setIsLoading(false);
    }
  }, [apiBaseUrl]);

  useEffect(() => {
    void fetchAllData();
  }, [fetchAllData]);

  // Unified filter across Map, Chart, Table, and Spatial Replay
  const filteredRecords = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return records.filter((d) => {
      const h = extractWibHour(d);
      const matchesSession =
        sessionFilter === 'ALL' ||
        (sessionFilter === 'PAGI' && h >= 5 && h <= 11) ||
        (sessionFilter === 'SORE' && h >= 15 && h <= 21);

      const matchesCategory =
        categoryFilter === 'ALL' ||
        (d.kategori || '').toLowerCase() === categoryFilter.toLowerCase();

      const text = `${d.created_at || ''} ${d.timestamp_wib || ''} ${d.pm25} ${d.ispu} ${d.kategori || ''} ${d.node_code || ''} ${d.location_name || ''}`.toLowerCase();
      const matchesSearch = !q || text.includes(q);

      return matchesSession && matchesCategory && matchesSearch;
    });
  }, [records, sessionFilter, categoryFilter, searchQuery]);

  // Sorted timeline for spatial replay
  const replayTimeline = useMemo(() => {
    return [...filteredRecords].sort(
      (a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime()
    );
  }, [filteredRecords]);

  useEffect(() => {
    if (!isReplaying || replayTimeline.length === 0) return;

    const intervalMs = Math.max(160, Math.round(900 / replaySpeed));
    const timer = setInterval(() => {
      setReplayIndex((prev) => {
        if (prev >= replayTimeline.length - 1) {
          setIsReplaying(false);
          return prev;
        }
        return prev + 1;
      });
    }, intervalMs);

    return () => clearInterval(timer);
  }, [isReplaying, replaySpeed, replayTimeline.length]);

  const activeReplayRecord =
    activeTab === 'putaran' || isReplaying
      ? replayTimeline[Math.min(replayIndex, Math.max(0, replayTimeline.length - 1))] ?? null
      : null;

  const handleToggleLayer = (key: keyof LayerVisibility) => {
    setLayers((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const handleSelectRecord = useCallback((rec: AirQualityRecord) => {
    setSelectedRecord(rec);
    setDismissedHazardId(null);
    setFocusTarget({
      lat: rec.latitude,
      lng: rec.longitude,
      zoom: 16,
      ts: Date.now(),
    });
  }, []);

  const handleFocusLatest = useCallback(() => {
    const target =
      selectedRecord ??
      terkini?.data ??
      filteredRecords[filteredRecords.length - 1];
    if (target) {
      setFocusTarget({
        lat: target.latitude,
        lng: target.longitude,
        zoom: 15,
        ts: Date.now(),
      });
    }
  }, [selectedRecord, terkini, filteredRecords]);

  const handleSaveApiUrl = async (url: string) => {
    setApiBaseUrl(url);
    await fetchAllData(url);
  };

  const handleResetDemo = () => {
    const demo = cleanGpsOutliers(generateBandarLampungDataset());
    setApiBaseUrl('');
    setRecords(demo);
    setForecast(buildForecastFromRecords(demo));
    setTerkini({
      ada_data: demo.length > 0,
      alat_aktif: false,
      data: demo[demo.length - 1] ?? null,
    });
    setSourceMode('demo');
    setSelectedRecord(null);
    setReplayIndex(0);
    setIsReplaying(false);
    setNotice('Dataset simulasi Bandar Lampung dipulihkan');
  };

  const handleUploadFile = async (file: File) => {
    try {
      const content = await file.text();
      const parsed = parseImportedFile(content);
      if (parsed.length === 0) {
        setNotice('Format file tidak valid atau tidak ada koordinat Bandar Lampung');
        return;
      }
      setRecords(parsed);
      setForecast(buildForecastFromRecords(parsed));
      setTerkini({
        ada_data: true,
        alat_aktif: false,
        data: parsed[parsed.length - 1],
      });
      setSourceMode('custom');
      setSelectedRecord(null);
      setReplayIndex(0);
      setIsReplaying(false);
      setFocusTarget({
        lat: parsed[parsed.length - 1].latitude,
        lng: parsed[parsed.length - 1].longitude,
        zoom: 14,
        ts: Date.now(),
      });
      setNotice(`Berhasil mengimpor ${parsed.length} titik dari ${file.name}`);
    } catch {
      setNotice('Gagal membaca file CSV/JSON');
    }
  };

  return (
    <main className="relative h-screen w-screen overflow-hidden bg-slate-100 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      {/* Full-Viewport Interactive Map */}
      <AirQualityMap
        records={filteredRecords}
        latestRecord={terkini?.data ?? null}
        selectedRecord={selectedRecord}
        replayRecord={activeReplayRecord}
        mapTheme={mapTheme}
        layers={layers}
        focusTarget={focusTarget}
        onSelectRecord={handleSelectRecord}
        onClearSelectedRecord={() => setSelectedRecord(null)}
        isPanelOpen={isPanelOpen}
        isMobileExpanded={isMobileExpanded}
      />

      {/* Top Floating Control Strip */}
      <TopControlBar
        sessionFilter={sessionFilter}
        onSessionChange={(val) => {
          setSessionFilter(val);
          setReplayIndex(0);
          setIsReplaying(false);
        }}
        mapTheme={mapTheme}
        onToggleTheme={() => setMapTheme((t) => (t === 'light' ? 'dark' : 'light'))}
        layers={layers}
        onToggleLayer={handleToggleLayer}
        isPanelOpen={isPanelOpen}
        onTogglePanel={() => setIsPanelOpen((o) => !o)}
      />

      {/* Hazardous Location Warning Notification Banner (ISPU > 200: Sangat Tidak Sehat / Berbahaya) */}
      {(() => {
        const activeTarget = selectedRecord ?? activeReplayRecord;
        if (!activeTarget || activeTarget.ispu <= 200 || activeTarget.id === dismissedHazardId) {
          return null;
        }
        const isCritical = activeTarget.ispu > 300;
        const style = getIspuStyle(activeTarget.ispu);
        return (
          <div
            role="alert"
            className={`fixed top-14 left-2.5 right-2.5 z-[640] flex items-start gap-2.5 rounded-2xl border p-3 shadow-lg backdrop-blur-xl sm:top-16 sm:left-4 sm:right-auto sm:max-w-md ${
              isCritical
                ? 'border-purple-400/70 bg-purple-950/92 text-purple-50 dark:border-purple-500/50'
                : 'border-rose-300/90 bg-rose-50/96 text-rose-950 dark:border-rose-500/40 dark:bg-rose-950/92 dark:text-rose-50'
            }`}
          >
            <div
              className={`mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-xl ${
                isCritical
                  ? 'bg-purple-500/25 text-purple-200'
                  : 'bg-rose-500/15 text-rose-600 dark:bg-rose-500/25 dark:text-rose-300'
              }`}
            >
              {isCritical ? (
                <ShieldAlert className="h-4 w-4" />
              ) : (
                <AlertTriangle className="h-4 w-4" />
              )}
            </div>
            <div className="min-w-0 flex-1 text-xs">
              <div className="flex flex-wrap items-center gap-1.5 font-bold">
                <span>
                  Peringatan Udara {activeTarget.kategori} (ISPU {activeTarget.ispu})
                </span>
              </div>
              <div className="mt-0.5 truncate font-medium opacity-90">
                {activeTarget.node_code || 'Titik Pantau'}
                {activeTarget.location_name ? ` · ${activeTarget.location_name}` : ''} —{' '}
                <span className="font-mono-tabular font-semibold">{activeTarget.pm25} µg/m³</span>
              </div>
              <p className="mt-1 text-[11px] leading-snug opacity-85">{style.advisory}</p>
            </div>
            <button
              type="button"
              onClick={() => setDismissedHazardId(activeTarget.id)}
              aria-label="Tutup peringatan bahaya"
              className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full opacity-70 transition-opacity hover:opacity-100"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        );
      })()}

      {/* Transient Non-Intrusive Feedback Toast */}
      {notice && (
        <div
          role="status"
          className="fixed top-14 left-4 z-[650] rounded-xl border border-slate-200 bg-white/95 px-3.5 py-2 text-xs font-medium text-slate-800 shadow-md backdrop-blur-md sm:top-16 dark:border-slate-700 dark:bg-slate-900/95 dark:text-slate-100"
        >
          {notice}
        </div>
      )}

      {/* Right Telemetry & Analysis Panel */}
      <InspectorPanel
        isOpen={isPanelOpen}
        activeTab={activeTab}
        onTabChange={(tab) => {
          setActiveTab(tab);
          if (tab !== 'putaran') setIsReplaying(false);
        }}
        records={records}
        filteredRecords={filteredRecords}
        forecast={forecast}
        terkini={terkini}
        selectedRecord={selectedRecord}
        sourceMode={sourceMode}
        isLoading={isLoading}
        searchQuery={searchQuery}
        onSearchChange={setSearchQuery}
        categoryFilter={categoryFilter}
        onCategoryFilterChange={setCategoryFilter}
        onResetRiwayatFilters={() => {
          setSearchQuery('');
          setCategoryFilter('ALL');
        }}
        onSelectRecord={handleSelectRecord}
        onRefresh={() => void fetchAllData()}
        onFocusLatest={handleFocusLatest}
        onUploadFile={(f) => void handleUploadFile(f)}
        isReplaying={isReplaying}
        replayIndex={replayIndex}
        replaySpeed={replaySpeed}
        onToggleReplay={() => {
          if (replayIndex >= replayTimeline.length - 1) {
            setReplayIndex(0);
          }
          setIsReplaying((r) => !r);
        }}
        onReplaySeek={(idx) => {
          setIsReplaying(false);
          setReplayIndex(idx);
          const pt = replayTimeline[idx];
          if (pt) {
            setFocusTarget({ lat: pt.latitude, lng: pt.longitude, zoom: 15, ts: Date.now() });
          }
        }}
        onReplaySpeedChange={setReplaySpeed}
        onResetReplay={() => {
          setIsReplaying(false);
          setReplayIndex(0);
        }}
        isMobileExpanded={isMobileExpanded}
        onToggleMobileExpand={() => setIsMobileExpanded((e) => !e)}
      />
    </main>
  );
}
