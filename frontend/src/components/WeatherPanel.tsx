import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  Cloud,
  CloudDrizzle,
  CloudFog,
  CloudLightning,
  CloudRain,
  CloudSun,
  Droplets,
  Gauge,
  Moon,
  RefreshCw,
  Sun,
  Thermometer,
  Wind,
} from 'lucide-react';
import {
  describeWeatherCode,
  fetchWeather,
  windDirectionLabel,
  type WeatherData,
  type WeatherIconKey,
} from '../data/weatherService';

interface WeatherPanelProps {
  id: string;
  lat: number;
  lng: number;
  locationName?: string;
}

type WeatherState =
  | { status: 'loading'; data: WeatherData | null }
  | { status: 'ready'; data: WeatherData }
  | { status: 'error'; data: WeatherData | null; message: string };

const ICONS: Record<WeatherIconKey, React.ComponentType<{ className?: string }>> = {
  clear: Sun,
  partly: CloudSun,
  cloud: Cloud,
  fog: CloudFog,
  drizzle: CloudDrizzle,
  rain: CloudRain,
  storm: CloudLightning,
};

function WeatherIcon({
  code,
  isDay = true,
  className,
}: {
  code: number;
  isDay?: boolean;
  className?: string;
}) {
  const { icon } = describeWeatherCode(code);
  const Icon = icon === 'clear' && !isDay ? Moon : ICONS[icon];
  return <Icon className={className} />;
}

/** Catatan umum (bukan hasil pengukuran) yang menghubungkan cuaca dengan PM2.5. */
function airQualityNote(w: WeatherData): string {
  const nextRain = Math.max(0, ...w.hourly.map((h) => h.precipProbability ?? 0));
  if (w.precipitation > 0 || nextRain >= 60) {
    return 'Hujan biasanya membantu menurunkan konsentrasi PM2.5 di udara.';
  }
  if (w.windSpeed < 5 && w.humidity >= 80) {
    return 'Angin lemah dan udara lembap: partikel cenderung bertahan di dekat permukaan.';
  }
  if (w.windSpeed >= 15) {
    return 'Angin cukup kencang membantu menyebarkan polutan.';
  }
  return 'Kondisi cuaca relatif stabil; perubahan PM2.5 lebih dipengaruhi lalu lintas dan aktivitas sekitar.';
}

const hourLabel = (iso: string) => iso.slice(11, 16);

export const WeatherPanel: React.FC<WeatherPanelProps> = ({ id, lat, lng, locationName }) => {
  const [state, setState] = useState<WeatherState>({ status: 'loading', data: null });
  const [reloadKey, setReloadKey] = useState(0);

  // Dibulatkan agar titik yang berdekatan tidak memicu permintaan baru
  const latKey = lat.toFixed(2);
  const lngKey = lng.toFixed(2);

  useEffect(() => {
    const controller = new AbortController();
    setState((prev) => ({ status: 'loading', data: prev.data }));

    fetchWeather(Number(latKey), Number(lngKey), controller.signal)
      .then((data) => setState({ status: 'ready', data }))
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        setState((prev) => ({
          status: 'error',
          data: prev.data,
          message: error instanceof Error ? error.message : 'Gagal memuat cuaca',
        }));
      });

    return () => controller.abort();
  }, [latKey, lngKey, reloadKey]);

  const data = state.data;
  const isLoading = state.status === 'loading';

  return (
    <div
      id={id}
      role="region"
      aria-label="Cuaca di lokasi titik pantau"
      className="rounded-2xl border border-sky-200/80 bg-white/85 p-3 text-xs shadow-sm dark:border-slate-700 dark:bg-slate-950/60"
    >
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0">
          <h2 className="text-[11px] font-bold tracking-wide text-sky-800 uppercase dark:text-sky-300">
            Cuaca saat ini
          </h2>
          <p className="truncate text-[11px] text-slate-500 dark:text-slate-400">
            {locationName || `${lat.toFixed(4)}, ${lng.toFixed(4)}`}
          </p>
        </div>
        <button
          type="button"
          onClick={() => setReloadKey((k) => k + 1)}
          disabled={isLoading}
          aria-label="Muat ulang data cuaca"
          className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-sky-200 text-sky-700 transition-colors hover:bg-sky-50 disabled:opacity-50 dark:border-slate-700 dark:text-sky-300 dark:hover:bg-slate-800"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${isLoading ? 'animate-spin' : ''}`} />
        </button>
      </div>

      {!data && isLoading && (
        <p className="mt-3 text-slate-500 dark:text-slate-400" role="status">
          Memuat data cuaca...
        </p>
      )}

      {state.status === 'error' && (
        <div
          role="alert"
          className="mt-3 flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-2.5 py-2 text-rose-800 dark:border-rose-500/40 dark:bg-rose-950/50 dark:text-rose-200"
        >
          <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <span>
            {state.message}.{' '}
            <button
              type="button"
              onClick={() => setReloadKey((k) => k + 1)}
              className="font-semibold underline underline-offset-2"
            >
              Coba lagi
            </button>
          </span>
        </div>
      )}

      {data && (
        <>
          <div className="mt-3 flex items-center gap-3">
            <WeatherIcon
              code={data.code}
              isDay={data.isDay}
              className="h-10 w-10 shrink-0 text-sky-600 dark:text-sky-300"
            />
            <div>
              <div className="font-mono-tabular text-2xl font-bold text-slate-900 dark:text-slate-100">
                {Math.round(data.temperature)}°C
              </div>
              <div className="text-slate-600 dark:text-slate-300">
                {describeWeatherCode(data.code).label}
              </div>
            </div>
          </div>

          <dl className="mt-3 grid grid-cols-2 gap-2">
            {[
              {
                icon: Thermometer,
                label: 'Terasa seperti',
                value: `${Math.round(data.feelsLike)}°C`,
              },
              { icon: Droplets, label: 'Kelembapan', value: `${Math.round(data.humidity)}%` },
              {
                icon: Wind,
                label: 'Angin',
                value: `${Math.round(data.windSpeed)} km/j ${windDirectionLabel(data.windDirection)}`,
              },
              { icon: Gauge, label: 'Tekanan', value: `${Math.round(data.pressure)} hPa` },
            ].map(({ icon: Icon, label, value }) => (
              <div
                key={label}
                className="flex items-center gap-2 rounded-xl border border-slate-200/80 bg-white/70 px-2.5 py-2 dark:border-slate-800 dark:bg-slate-900/60"
              >
                <Icon className="h-3.5 w-3.5 shrink-0 text-sky-600 dark:text-sky-300" />
                <div className="min-w-0">
                  <dt className="text-[11px] text-slate-500 dark:text-slate-400">{label}</dt>
                  <dd className="font-mono-tabular font-semibold text-slate-800 dark:text-slate-100">
                    {value}
                  </dd>
                </div>
              </div>
            ))}
          </dl>

          {data.hourly.length > 0 && (
            <div className="mt-3">
              <div className="mb-1 text-[10.5px] font-semibold text-slate-500 dark:text-slate-400">
                6 jam ke depan (WIB)
              </div>
              <ul className="custom-scroll flex gap-1.5 overflow-x-auto pb-1">
                {data.hourly.map((h) => (
                  <li
                    key={h.time}
                    className="flex w-[52px] shrink-0 flex-col items-center gap-0.5 rounded-xl border border-slate-200/80 bg-white/70 py-1.5 dark:border-slate-800 dark:bg-slate-900/60"
                  >
                    <span className="font-mono-tabular text-[10.5px] text-slate-500 dark:text-slate-400">
                      {hourLabel(h.time)}
                    </span>
                    <WeatherIcon code={h.code} className="h-4 w-4 text-sky-600 dark:text-sky-300" />
                    <span className="font-mono-tabular text-[11px] font-semibold text-slate-800 dark:text-slate-100">
                      {Math.round(h.temperature)}°
                    </span>
                    <span className="font-mono-tabular text-[11px] text-sky-700 dark:text-sky-300">
                      {h.precipProbability !== null ? `${h.precipProbability}%` : '–'}
                    </span>
                  </li>
                ))}
              </ul>
              <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                Angka biru = peluang hujan
              </p>
            </div>
          )}

          <p className="mt-2.5 rounded-xl bg-sky-50/80 px-2.5 py-2 text-[11px] leading-snug text-sky-900 dark:bg-slate-800/70 dark:text-slate-200">
            {airQualityNote(data)}
          </p>
          <p className="mt-2 text-[11px] text-slate-500 dark:text-slate-400">
            Sumber: Open-Meteo · diamati {hourLabel(data.observedAt)} WIB
          </p>
        </>
      )}
    </div>
  );
};
