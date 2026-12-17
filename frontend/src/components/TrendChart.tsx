import React, { useMemo, useState } from 'react';
import type { AirQualityRecord, ForecastData } from '../types/airQuality';
import { getIspuStyle, pm25ToIspu } from '../utils/ispu';

interface TrendChartProps {
  records: AirQualityRecord[];
  forecast: ForecastData | null;
}

interface ChartPoint {
  label: string;
  fullTime: string;
  pm25: number;
  ispu: number;
  isForecast: boolean;
}

export const TrendChart: React.FC<TrendChartProps> = ({ records, forecast }) => {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  const points: ChartPoint[] = useMemo(() => {
    const slice = records.slice(-12);
    const base: ChartPoint[] = slice.map((d) => ({
      label: d.timestamp_wib
        ? d.timestamp_wib.slice(0, 5)
        : (d.created_at || '').slice(11, 16) || 'Titik',
      fullTime: `${(d.created_at || '').slice(0, 10)} ${d.timestamp_wib || ''}`.trim(),
      pm25: Number(d.pm25),
      ispu: Number(d.ispu),
      isForecast: false,
    }));

    if (forecast && Number.isFinite(Number(forecast.pm25_prediksi))) {
      base.push({
        label: forecast.method === 'backend' ? '+3j Kota' : '+3j Est.',
        fullTime: (forecast.waktu_prediksi || '').replace('T', ' ').slice(0, 16) + ' WIB',
        pm25: Number(forecast.pm25_prediksi),
        ispu: Number(forecast.ispu ?? pm25ToIspu(Number(forecast.pm25_prediksi))),
        isForecast: true,
      });
    }
    return base;
  }, [records, forecast]);

  if (points.length === 0) {
    return (
      <div className="flex h-36 items-center justify-center rounded-xl border border-slate-200/80 bg-slate-50/70 text-xs text-slate-500 dark:border-slate-800 dark:bg-slate-900/60 dark:text-slate-400">
        Tidak ada titik pengukuran pada filter aktif.
      </div>
    );
  }

  const width = 340;
  const height = 136;
  const padLeft = 28;
  const padRight = 14;
  const padTop = 14;
  const padBottom = 24;
  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;

  const maxVal = Math.max(65, ...points.map((p) => p.pm25)) * 1.15;
  const minVal = 0;

  const getX = (idx: number) =>
    points.length === 1 ? padLeft + plotW / 2 : padLeft + (idx / (points.length - 1)) * plotW;

  const getY = (val: number) =>
    padTop + plotH - ((val - minVal) / (maxVal - minVal || 1)) * plotH;

  const historicalEndIdx = points[points.length - 1]?.isForecast ? points.length - 2 : points.length - 1;
  const histCoords = points.slice(0, historicalEndIdx + 1).map((p, idx) => ({
    x: getX(idx),
    y: getY(p.pm25),
  }));

  const histPath = histCoords
    .map((c, i) => `${i === 0 ? 'M' : 'L'} ${c.x.toFixed(1)} ${c.y.toFixed(1)}`)
    .join(' ');

  const areaPath =
    histCoords.length > 0
      ? `${histPath} L ${histCoords[histCoords.length - 1].x.toFixed(1)} ${(padTop + plotH).toFixed(1)} L ${histCoords[0].x.toFixed(1)} ${(padTop + plotH).toFixed(1)} Z`
      : '';

  const hasForecastEdge =
    points[points.length - 1]?.isForecast && points.length >= 2;
  // Prediksi backend berasal dari data kota (API eksternal), bukan lanjutan data sensor:
  // titiknya ditampilkan terpisah, tanpa garis yang menyambung ke deret sensor.
  const isBackendForecast = forecast?.method === 'backend';
  const forecastLine = hasForecastEdge && !isBackendForecast
    ? {
        x1: getX(points.length - 2),
        y1: getY(points[points.length - 2].pm25),
        x2: getX(points.length - 1),
        y2: getY(points[points.length - 1].pm25),
      }
    : null;

  const yTicks = [0, Math.round(maxVal / 2), Math.round(maxVal)];
  const activePoint = hoverIdx !== null ? points[hoverIdx] : null;
  const activeStyle = activePoint ? getIspuStyle(activePoint.ispu) : null;

  return (
    <div className="relative rounded-2xl border border-sky-200/80 bg-white/78 p-3 shadow-[0_2px_10px_rgba(14,165,233,0.06)] dark:border-slate-800 dark:bg-slate-950/60">
      <div className="mb-1.5 flex items-center justify-between text-[11px]">
        <div className="flex items-center gap-3 text-slate-500 dark:text-slate-400">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-0.5 w-3 rounded-full bg-sky-600 dark:bg-sky-400" />
            <span>Aktual</span>
          </span>
          {hasForecastEdge && (
            <span className="inline-flex items-center gap-1.5">
              {isBackendForecast ? (
                <span className="h-2 w-2 rounded-full bg-indigo-500 dark:bg-indigo-400" />
              ) : (
                <span className="h-0.5 w-3 border-t-2 border-dashed border-indigo-500 dark:border-indigo-400" />
              )}
              <span>{isBackendForecast ? 'Prediksi kota (terpisah)' : 'Estimasi historis'}</span>
            </span>
          )}
        </div>
        {activePoint && activeStyle ? (
          <span className={`font-mono-tabular font-medium ${activeStyle.textColorClass}`}>
            {activePoint.pm25} µg/m³ · {activePoint.label}
          </span>
        ) : (
          <span className="font-mono-tabular text-slate-500 dark:text-slate-400">
            {points.length} titik
          </span>
        )}
      </div>

      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="h-32 w-full overflow-visible select-none"
        onMouseLeave={() => setHoverIdx(null)}
      >
        <defs>
          <linearGradient id="pmAreaGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#0284c7" stopOpacity="0.22" />
            <stop offset="100%" stopColor="#0284c7" stopOpacity="0.01" />
          </linearGradient>
        </defs>

        {/* Horizontal grid lines */}
        {yTicks.map((tick) => {
          const y = getY(tick);
          return (
            <g key={tick}>
              <line
                x1={padLeft}
                y1={y}
                x2={width - padRight}
                y2={y}
                className="stroke-slate-200/80 dark:stroke-slate-800"
                strokeWidth="1"
              />
              <text
                x={padLeft - 6}
                y={y + 3}
                textAnchor="end"
                className="fill-slate-400 font-mono text-[9px] dark:fill-slate-500"
              >
                {tick}
              </text>
            </g>
          );
        })}

        {/* Historical area & line */}
        {areaPath && <path d={areaPath} fill="url(#pmAreaGrad)" />}
        {histPath && (
          <path
            d={histPath}
            fill="none"
            className="stroke-sky-600 dark:stroke-sky-400"
            strokeWidth="2.2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        )}

        {/* Dashed historical estimate */}
        {forecastLine && (
          <line
            x1={forecastLine.x1}
            y1={forecastLine.y1}
            x2={forecastLine.x2}
            y2={forecastLine.y2}
            className="stroke-indigo-500 dark:stroke-indigo-400"
            strokeWidth="2.2"
            strokeDasharray="4 4"
            strokeLinecap="round"
          />
        )}

        {/* Hover crosshair */}
        {hoverIdx !== null && (
          <line
            x1={getX(hoverIdx)}
            y1={padTop}
            x2={getX(hoverIdx)}
            y2={padTop + plotH}
            className="stroke-slate-400/70 dark:stroke-slate-500/70"
            strokeWidth="1"
            strokeDasharray="2 2"
          />
        )}

        {/* Data nodes & interactive hit targets */}
        {points.map((pt, idx) => {
          const cx = getX(idx);
          const cy = getY(pt.pm25);
          const isHovered = hoverIdx === idx;
          const showXLabel =
            idx === 0 ||
            idx === points.length - 1 ||
            idx === Math.floor(points.length / 2);

          return (
            <g key={`${pt.label}-${idx}`}>
              {showXLabel && (
                <text
                  x={cx}
                  y={height - 6}
                  textAnchor={idx === 0 ? 'start' : idx === points.length - 1 ? 'end' : 'middle'}
                  className={`font-mono text-[9px] ${
                    pt.isForecast
                      ? 'fill-indigo-600 font-semibold dark:fill-indigo-400'
                      : 'fill-slate-400 dark:fill-slate-500'
                  }`}
                >
                  {pt.label}
                </text>
              )}

              <circle
                cx={cx}
                cy={cy}
                r={isHovered ? 4.5 : pt.isForecast ? 4 : 2.8}
                className={
                  pt.isForecast
                    ? 'fill-indigo-500 stroke-white dark:fill-indigo-400 dark:stroke-slate-900'
                    : 'fill-white stroke-sky-600 dark:fill-slate-950 dark:stroke-sky-400'
                }
                strokeWidth="2"
              />

              {/* Generous invisible hit area */}
              <rect
                x={cx - Math.max(10, plotW / (points.length * 2))}
                y={padTop}
                width={Math.max(20, plotW / points.length)}
                height={plotH}
                fill="transparent"
                className="cursor-crosshair"
                onMouseEnter={() => setHoverIdx(idx)}
                onClick={() => setHoverIdx(idx)}
              />
            </g>
          );
        })}
      </svg>
    </div>
  );
};
