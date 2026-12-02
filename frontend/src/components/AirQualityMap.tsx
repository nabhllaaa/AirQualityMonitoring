import React, { useCallback, useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import { AlertTriangle, X } from 'lucide-react';
import type { AirQualityRecord, LayerVisibility, MapThemeMode } from '../types/airQuality';
import { getIspuStyle } from '../utils/ispu';

interface AirQualityMapProps {
  records: AirQualityRecord[];
  latestRecord: AirQualityRecord | null;
  selectedRecord: AirQualityRecord | null;
  replayRecord: AirQualityRecord | null;
  mapTheme: MapThemeMode;
  layers: LayerVisibility;
  focusTarget: { lat: number; lng: number; zoom?: number; ts: number } | null;
  onSelectRecord: (rec: AirQualityRecord) => void;
  onClearSelectedRecord: () => void;
  isPanelOpen?: boolean;
  isMobileExpanded?: boolean;
}

interface ScreenPoint {
  x: number;
  y: number;
}

interface HoveredPointState extends ScreenPoint {
  record: AirQualityRecord;
}

const ESRI_STREET_TILE_URL =
  'https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}';

export const AirQualityMap: React.FC<AirQualityMapProps> = ({
  records,
  latestRecord,
  selectedRecord,
  replayRecord,
  mapTheme,
  layers,
  focusTarget,
  onSelectRecord,
  onClearSelectedRecord,
  isPanelOpen = true,
  isMobileExpanded = false,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const dataLayerRef = useRef<L.LayerGroup | null>(null);
  const sortedRecordsRef = useRef<AirQualityRecord[]>([]);
  const layersRef = useRef<LayerVisibility>(layers);
  const onSelectRef = useRef(onSelectRecord);
  const selectedRef = useRef<AirQualityRecord | null>(selectedRecord);
  const hoverTimerRef = useRef<number | null>(null);

  const [hoveredPoint, setHoveredPoint] = useState<HoveredPointState | null>(null);
  const [pinnedPos, setPinnedPos] = useState<ScreenPoint | null>(null);

  useEffect(() => {
    onSelectRef.current = onSelectRecord;
  }, [onSelectRecord]);

  useEffect(() => {
    layersRef.current = layers;
  }, [layers]);

  useEffect(() => {
    selectedRef.current = selectedRecord;
  }, [selectedRecord]);

  const updatePinnedPosition = useCallback(() => {
    const map = mapRef.current;
    const sel = selectedRef.current;
    if (!map || !sel) {
      setPinnedPos(null);
      return;
    }
    const pt = map.latLngToContainerPoint([sel.latitude, sel.longitude]);
    setPinnedPos({ x: pt.x, y: pt.y });
  }, []);

  // Initialize Leaflet Map once
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = L.map(containerRef.current, {
      zoomControl: false,
      preferCanvas: true,
      closePopupOnClick: false,
    }).setView([-5.4012, 105.2631], 14);

    L.control.zoom({ position: 'bottomleft' }).addTo(map);

    L.tileLayer(ESRI_STREET_TILE_URL, {
      maxZoom: 19,
      attribution: '&copy; Esri',
    }).addTo(map);

    const dataLayer = L.layerGroup().addTo(map);

    const clearHoverTimer = () => {
      if (hoverTimerRef.current !== null) {
        window.clearTimeout(hoverTimerRef.current);
        hoverTimerRef.current = null;
      }
    };

    // Deliberate hover with 95ms dwell & tight 10px radius so stray mouse movement doesn't trigger popups
    map.on('mousemove', (e: L.LeafletMouseEvent) => {
      if (!layersRef.current.points) {
        clearHoverTimer();
        setHoveredPoint(null);
        return;
      }

      const candidates = sortedRecordsRef.current;
      if (candidates.length === 0) {
        clearHoverTimer();
        setHoveredPoint(null);
        return;
      }

      let nearest: AirQualityRecord | null = null;
      let nearestPt: L.Point | null = null;
      let minDistSq = 10 * 10; // tight 10px direct node hit

      for (let i = 0; i < candidates.length; i++) {
        const rec = candidates[i];
        const pt = map.latLngToContainerPoint([rec.latitude, rec.longitude]);
        const dx = pt.x - e.containerPoint.x;
        const dy = pt.y - e.containerPoint.y;
        const distSq = dx * dx + dy * dy;
        if (distSq <= minDistSq) {
          minDistSq = distSq;
          nearest = rec;
          nearestPt = pt;
        }
      }

      clearHoverTimer();

      if (nearest && nearestPt && selectedRef.current?.id !== nearest.id) {
        const targetRec = nearest;
        const targetPt = nearestPt;
        hoverTimerRef.current = window.setTimeout(() => {
          setHoveredPoint({
            record: targetRec,
            x: targetPt.x,
            y: targetPt.y,
          });
        }, 95);
      } else {
        setHoveredPoint(null);
      }
    });

    map.on('mouseout', () => {
      clearHoverTimer();
      setHoveredPoint(null);
    });
    map.on('movestart', () => {
      clearHoverTimer();
      setHoveredPoint(null);
    });
    map.on('zoomstart', () => {
      clearHoverTimer();
      setHoveredPoint(null);
    });

    map.on('move', updatePinnedPosition);
    map.on('zoom', updatePinnedPosition);
    map.on('viewreset', updatePinnedPosition);

    mapRef.current = map;
    dataLayerRef.current = dataLayer;

    return () => {
      clearHoverTimer();
      map.remove();
      mapRef.current = null;
      dataLayerRef.current = null;
    };
  }, [updatePinnedPosition]);

  // Keep pinned card position synced when selectedRecord changes
  useEffect(() => {
    updatePinnedPosition();
    if (selectedRecord && hoveredPoint?.record.id === selectedRecord.id) {
      setHoveredPoint(null);
    }
  }, [selectedRecord, updatePinnedPosition, hoveredPoint?.record.id]);

  // Render route, circle markers, dispersion halo, and active/replay pin
  useEffect(() => {
    const map = mapRef.current;
    const layerGroup = dataLayerRef.current;
    if (!map || !layerGroup) return;

    layerGroup.clearLayers();

    const sorted = [...records]
      .filter(
        (d) =>
          Number.isFinite(d.latitude) &&
          Number.isFinite(d.longitude) &&
          d.latitude > -5.7 &&
          d.latitude < -5.1 &&
          d.longitude > 105.0 &&
          d.longitude < 105.5
      )
      .sort((a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime());

    sortedRecordsRef.current = sorted;

    // 1. Route polylines (broken if > 5 minutes gap between recordings)
    if (layers.route && sorted.length > 1) {
      for (let i = 1; i < sorted.length; i++) {
        const prevT = new Date(sorted[i - 1].created_at).getTime();
        const currT = new Date(sorted[i].created_at).getTime();
        if (!Number.isNaN(prevT) && !Number.isNaN(currT) && currT - prevT > 5 * 60 * 1000) {
          continue;
        }
        const style = getIspuStyle(sorted[i].ispu);
        L.polyline(
          [
            [sorted[i - 1].latitude, sorted[i - 1].longitude],
            [sorted[i].latitude, sorted[i].longitude],
          ],
          {
            color: style.pinColor,
            weight: 4,
            opacity: 0.82,
            lineCap: 'round',
          }
        ).addTo(layerGroup);
      }
    }

    // 2. Dispersion Halo Circles (optional environmental radius visualization)
    if (layers.halo) {
      sorted.forEach((p, idx) => {
        if (idx % 2 !== 0 && p.pm25 < 100) return;
        const style = getIspuStyle(p.ispu);
        L.circle([p.latitude, p.longitude], {
          radius: Math.min(320, Math.max(70, p.pm25 * 1.9)),
          color: style.pinColor,
          weight: 0,
          fillColor: style.pinColor,
          fillOpacity: mapTheme === 'dark' ? 0.14 : 0.1,
          interactive: false,
        }).addTo(layerGroup);
      });
    }

    // 3. Clickable Node Markers (click pins persistent Detail Card until user selects another or closes)
    if (layers.points) {
      sorted.forEach((p) => {
        const style = getIspuStyle(p.ispu);
        const isSelected = selectedRecord?.id === p.id;

        const marker = L.circleMarker([p.latitude, p.longitude], {
          radius: isSelected ? 8.5 : 5.5,
          fillColor: style.pinColor,
          color: isSelected ? (mapTheme === 'dark' ? '#38bdf8' : '#0f172a') : '#ffffff',
          weight: isSelected ? 3 : 1.75,
          fillOpacity: 0.94,
        }).addTo(layerGroup);

        marker.on('click', (ev: L.LeafletMouseEvent) => {
          L.DomEvent.stopPropagation(ev);
          setHoveredPoint(null);
          onSelectRef.current(p);
        });
      });
    }

    // 4. Active Tracking / Replay Pin
    const tracked =
      replayRecord ??
      (latestRecord && sorted.some((s) => s.id === latestRecord.id)
        ? latestRecord
        : sorted[sorted.length - 1]);
    if (tracked) {
      const style = getIspuStyle(tracked.ispu);
      const icon = L.divIcon({
        className: '',
        html: `<div class="radar-pin" style="background:${style.pinColor}"></div>`,
        iconSize: [20, 20],
        iconAnchor: [10, 10],
      });

      const pin = L.marker([tracked.latitude, tracked.longitude], { icon, zIndexOffset: 500 })
        .addTo(layerGroup);

      pin.on('click', (ev: L.LeafletMouseEvent) => {
        L.DomEvent.stopPropagation(ev);
        setHoveredPoint(null);
        onSelectRef.current(tracked);
      });
    }
  }, [records, latestRecord, selectedRecord, replayRecord, layers, mapTheme]);

  // Fly smoothly to focused coordinates
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !focusTarget) return;
    map.flyTo([focusTarget.lat, focusTarget.lng], focusTarget.zoom ?? 15, {
      duration: 0.8,
    });
  }, [focusTarget]);

  const viewportW = typeof window !== 'undefined' ? window.innerWidth : 1024;
  const viewportH = typeof window !== 'undefined' ? window.innerHeight : 768;

  // Compact hover pill calculations
  const hoveredStyle = hoveredPoint ? getIspuStyle(hoveredPoint.record.ispu) : null;
  const hoverFlipBelow = hoveredPoint ? hoveredPoint.y < 100 : false;
  const hoverLeft = hoveredPoint
    ? Math.max(105, Math.min(viewportW - 105, hoveredPoint.x))
    : 0;

  // Persistent pinned card calculations (clamped safely within viewport)
  const pinnedStyle = selectedRecord ? getIspuStyle(selectedRecord.ispu) : null;
  const isPinnedDangerous = selectedRecord ? selectedRecord.ispu > 200 : false;
  const pinnedFlipBelow = pinnedPos ? pinnedPos.y < 230 : false;
  const pinnedLeft = pinnedPos
    ? Math.max(148, Math.min(viewportW >= 1024 ? viewportW - 425 : viewportW - 148, pinnedPos.x))
    : 0;
  const pinnedTop = pinnedPos
    ? Math.max(70, Math.min(viewportH - 120, pinnedFlipBelow ? pinnedPos.y + 18 : pinnedPos.y - 18))
    : 0;

  return (
    <div
      className={`relative h-full w-full ${hoveredPoint ? 'cursor-pointer' : ''} ${
        isPanelOpen ? 'mobile-panel-open' : ''
      } ${isPanelOpen && isMobileExpanded ? 'mobile-panel-expanded' : ''}`}
    >
      <div ref={containerRef} className="h-full w-full z-0" />

      {/* Compact Hover Preview Pill (Intentional hover only; does NOT block or flash huge notifications) */}
      {hoveredPoint && hoveredStyle && (
        <div
          role="tooltip"
          style={{
            left: `${hoverLeft}px`,
            top: `${hoverFlipBelow ? hoveredPoint.y + 16 : hoveredPoint.y - 14}px`,
            transform: hoverFlipBelow ? 'translate(-50%, 0)' : 'translate(-50%, -100%)',
          }}
          className="pointer-events-none fixed z-[490] flex items-center gap-2 rounded-full border border-sky-200/90 bg-white/94 px-3 py-1.5 text-[11px] text-slate-900 shadow-md backdrop-blur-xl dark:border-sky-500/25 dark:bg-slate-900/94 dark:text-slate-100"
        >
          <span className="font-semibold">{hoveredPoint.record.node_code || 'PB-10'}</span>
          <span className="text-slate-300 dark:text-slate-600">·</span>
          <span className="font-mono-tabular font-bold">{hoveredPoint.record.pm25} µg/m³</span>
          <span className={`font-semibold ${hoveredStyle.textColorClass}`}>
            {hoveredStyle.markerGlyph} {hoveredPoint.record.kategori}
          </span>
        </div>
      )}

      {/* Persistent Pinned Location Detail Card (Stays open until user clicks another point or presses X) */}
      {selectedRecord && pinnedStyle && pinnedPos && (
        <div
          role="dialog"
          aria-label="Detail Titik Terpilih"
          style={{
            left: `${pinnedLeft}px`,
            top: `${pinnedTop}px`,
            transform: pinnedFlipBelow ? 'translate(-50%, 0)' : 'translate(-50%, -100%)',
          }}
          className={`pointer-events-auto fixed z-[510] w-[268px] rounded-2xl border p-3.5 shadow-[0_16px_38px_rgba(2,132,199,0.22)] backdrop-blur-xl transition-opacity duration-150 ${
            isPinnedDangerous
              ? 'border-rose-300 bg-white/96 text-slate-900 dark:border-rose-500/40 dark:bg-slate-900/96 dark:text-slate-100'
              : 'border-sky-200/95 bg-white/95 text-slate-900 dark:border-sky-500/25 dark:bg-slate-900/95 dark:text-slate-100'
          }`}
        >
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <div className="truncate text-xs font-bold text-slate-900 dark:text-slate-100">
                Detail Titik ({selectedRecord.node_code || 'PB-10'})
              </div>
              {selectedRecord.location_name && (
                <div className="truncate text-[11px] font-medium text-sky-700 dark:text-sky-400">
                  {selectedRecord.location_name}
                </div>
              )}
              <div className="mt-0.5 font-mono-tabular text-[10.5px] text-slate-500 dark:text-slate-400">
                {(selectedRecord.created_at || '').slice(0, 10)}{' '}
                {selectedRecord.timestamp_wib ||
                  (selectedRecord.created_at || '').slice(11, 19)}{' '}
                WIB
              </div>
            </div>

            <button
              type="button"
              onClick={onClearSelectedRecord}
              aria-label="Tutup detail titik"
              className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>

          {isPinnedDangerous && (
            <div className="mt-2 flex items-start gap-1.5 rounded-xl bg-rose-500/12 px-2.5 py-1.5 text-[11px] font-semibold text-rose-700 dark:bg-rose-500/20 dark:text-rose-300">
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              <span>
                Peringatan: Kualitas udara {selectedRecord.kategori.toLowerCase()} di titik ini!
              </span>
            </div>
          )}

          <div className="mt-2.5 flex items-baseline justify-between border-t border-slate-100 pt-2 dark:border-slate-800">
            <div>
              <div className="text-[10px] font-medium text-slate-500 dark:text-slate-400">
                Konsentrasi PM2.5
              </div>
              <div className="font-mono-tabular text-lg font-bold tracking-tight text-slate-950 dark:text-white">
                {selectedRecord.pm25}
                <span className="ml-1 text-[11px] font-medium text-slate-500 dark:text-slate-400">
                  µg/m³
                </span>
              </div>
            </div>
            <div className="text-right">
              <div className="font-mono-tabular text-xs font-semibold text-slate-800 dark:text-slate-200">
                ISPU {selectedRecord.ispu}
              </div>
              <div className={`text-[11px] font-semibold ${pinnedStyle.textColorClass}`}>
                {pinnedStyle.markerGlyph} {selectedRecord.kategori}
              </div>
            </div>
          </div>

          <div className="mt-2 flex items-center justify-between border-t border-slate-100 pt-1.5 font-mono-tabular text-[10.5px] text-slate-600 dark:border-slate-800 dark:text-slate-400">
            <span>Suhu: {selectedRecord.temperature ?? '-'}°C</span>
            <span>RH: {selectedRecord.humidity ?? '-'}%</span>
          </div>
          <div className="mt-1 font-mono-tabular text-[10px] text-slate-400 dark:text-slate-500">
            GPS: {selectedRecord.latitude.toFixed(4)}, {selectedRecord.longitude.toFixed(4)}
          </div>

          <div
            className={`mt-2.5 rounded-xl border px-2.5 py-2 text-[11px] leading-snug ${pinnedStyle.surfaceTintClass}`}
          >
            <div className="font-semibold">
              Rekomendasi ({pinnedStyle.thresholdRange})
            </div>
            <div className="mt-0.5 opacity-90">{pinnedStyle.advisory}</div>
          </div>
        </div>
      )}

      {/* Optional subtle focus spotlight */}
      {layers.spotlight && (
        <div
          aria-hidden="true"
          className="spotlight-vignette pointer-events-none fixed inset-0 z-[400] transition-opacity duration-300"
        />
      )}

      {/* Clean ISPU Legend (Bottom-left, next to zoom controls, hidden on small mobile to preserve 15% sticky cap) */}
      <div className="pointer-events-auto fixed bottom-4 left-14 z-[450] hidden items-center gap-3 rounded-full border border-sky-200/80 bg-white/86 px-4 py-2 text-[11px] text-slate-700 shadow-[0_10px_24px_rgba(14,116,144,0.12)] backdrop-blur-xl md:flex dark:border-sky-500/20 dark:bg-slate-900/88 dark:text-slate-300">
        <span className="font-semibold text-slate-900 dark:text-slate-100">Skala ISPU:</span>
        <span className="inline-flex items-center gap-1.5">
          <span className="font-bold text-emerald-600 dark:text-emerald-400">●</span>
          <span>Baik (0–50)</span>
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="font-bold text-sky-600 dark:text-sky-400">◐</span>
          <span>Sedang (51–100)</span>
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="font-bold text-amber-600 dark:text-amber-400">▲</span>
          <span>Tidak Sehat (101–200)</span>
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="font-bold text-rose-600 dark:text-rose-400">◆</span>
          <span>Sangat Tidak Sehat (&gt;200)</span>
        </span>
      </div>
    </div>
  );
};
