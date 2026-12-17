export type WeatherIconKey =
  | 'clear'
  | 'partly'
  | 'cloud'
  | 'fog'
  | 'drizzle'
  | 'rain'
  | 'storm';

export interface WeatherHour {
  /** Waktu lokal WIB, format ISO tanpa zona: 2026-12-14T15:00 */
  time: string;
  temperature: number;
  precipProbability: number | null;
  code: number;
}

export interface WeatherData {
  observedAt: string;
  temperature: number;
  feelsLike: number;
  humidity: number;
  precipitation: number;
  windSpeed: number;
  windDirection: number;
  pressure: number;
  code: number;
  isDay: boolean;
  hourly: WeatherHour[];
}

const ENDPOINT = 'https://api.open-meteo.com/v1/forecast';
const CACHE_TTL_MS = 10 * 60 * 1000;
const REQUEST_TIMEOUT_MS = 10_000;

const cache = new Map<string, { at: number; data: WeatherData }>();

export function describeWeatherCode(code: number): { label: string; icon: WeatherIconKey } {
  if (code === 0) return { label: 'Cerah', icon: 'clear' };
  if (code === 1) return { label: 'Cerah berawan', icon: 'partly' };
  if (code === 2) return { label: 'Berawan sebagian', icon: 'partly' };
  if (code === 3) return { label: 'Berawan', icon: 'cloud' };
  if (code === 45 || code === 48) return { label: 'Berkabut', icon: 'fog' };
  if (code >= 51 && code <= 57) return { label: 'Gerimis', icon: 'drizzle' };
  if (code >= 61 && code <= 67) return { label: 'Hujan', icon: 'rain' };
  if (code >= 80 && code <= 82) return { label: 'Hujan lokal', icon: 'rain' };
  if (code >= 95) return { label: 'Badai petir', icon: 'storm' };
  return { label: 'Berawan', icon: 'cloud' };
}

const COMPASS = ['U', 'TL', 'T', 'TG', 'S', 'BD', 'B', 'BL'];

/** Arah angin dalam singkatan Indonesia (U, TL, T, TG, S, BD, B, BL). */
export function windDirectionLabel(deg: number): string {
  return COMPASS[Math.round((((deg % 360) + 360) % 360) / 45) % 8];
}

interface OpenMeteoResponse {
  current?: {
    time: string;
    temperature_2m: number;
    relative_humidity_2m: number;
    apparent_temperature: number;
    precipitation: number;
    weather_code: number;
    wind_speed_10m: number;
    wind_direction_10m: number;
    surface_pressure: number;
    is_day: number;
  };
  hourly?: {
    time: string[];
    temperature_2m: number[];
    precipitation_probability: Array<number | null>;
    weather_code: number[];
  };
}

export async function fetchWeather(
  lat: number,
  lng: number,
  signal?: AbortSignal
): Promise<WeatherData> {
  const key = `${lat.toFixed(2)},${lng.toFixed(2)}`;
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < CACHE_TTL_MS) return hit.data;

  const params = new URLSearchParams({
    latitude: lat.toFixed(4),
    longitude: lng.toFixed(4),
    current: [
      'temperature_2m',
      'relative_humidity_2m',
      'apparent_temperature',
      'precipitation',
      'weather_code',
      'wind_speed_10m',
      'wind_direction_10m',
      'surface_pressure',
      'is_day',
    ].join(','),
    hourly: 'temperature_2m,precipitation_probability,weather_code',
    timezone: 'Asia/Jakarta',
    forecast_days: '2',
    wind_speed_unit: 'kmh',
  });

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  const onExternalAbort = () => controller.abort();
  signal?.addEventListener('abort', onExternalAbort);

  try {
    const res = await fetch(`${ENDPOINT}?${params.toString()}`, { signal: controller.signal });
    if (!res.ok) throw new Error(`Layanan cuaca membalas HTTP ${res.status}`);
    const json = (await res.json()) as OpenMeteoResponse;
    const c = json.current;
    const h = json.hourly;
    if (!c || !h) throw new Error('Respons cuaca tidak lengkap');

    const upcoming: WeatherHour[] = [];
    for (let i = 0; i < h.time.length && upcoming.length < 6; i++) {
      // Jam berikutnya setelah waktu pengamatan (string ISO lokal bisa dibandingkan langsung)
      if (h.time[i] > c.time) {
        upcoming.push({
          time: h.time[i],
          temperature: h.temperature_2m[i],
          precipProbability: h.precipitation_probability[i] ?? null,
          code: h.weather_code[i],
        });
      }
    }

    const data: WeatherData = {
      observedAt: c.time,
      temperature: c.temperature_2m,
      feelsLike: c.apparent_temperature,
      humidity: c.relative_humidity_2m,
      precipitation: c.precipitation,
      windSpeed: c.wind_speed_10m,
      windDirection: c.wind_direction_10m,
      pressure: c.surface_pressure,
      code: c.weather_code,
      isDay: c.is_day === 1,
      hourly: upcoming,
    };
    cache.set(key, { at: Date.now(), data });
    return data;
  } catch (error) {
    if (signal?.aborted) throw error;
    if (controller.signal.aborted) throw new Error('Permintaan cuaca melebihi batas waktu');
    throw error instanceof Error ? error : new Error('Gagal memuat cuaca');
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', onExternalAbort);
  }
}
