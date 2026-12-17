import type {
  AirQualityRecord,
  DataSourceMode,
  ForecastData,
  TerkiniStatus,
} from '../types/airQuality';
import { cleanGpsOutliers, getIspuCategory, pm25ToIspu } from '../utils/ispu';

interface CorridorWaypoint {
  lat: number;
  lng: number;
  name: string;
  basePm: number;
}

// Koridor patroli nyata di Bandar Lampung (sesuai peta pada aplikasi awal)
const BANDAR_LAMPUNG_CORRIDORS: CorridorWaypoint[] = [
  { lat: -5.3712, lng: 105.2435, name: 'Jl. ZA Pagar Alam · Rajabasa', basePm: 44 },
  { lat: -5.3778, lng: 105.2491, name: 'Simpang Unila · Gedong Meneng', basePm: 58 },
  { lat: -5.3846, lng: 105.2554, name: 'Jl. Teuku Umar · Kedaton', basePm: 68 },
  { lat: -5.3905, lng: 105.2598, name: 'Jl. Sultan Agung · Way Halim', basePm: 52 },
  { lat: -5.3964, lng: 105.2612, name: 'Jl. Imam Bonjol · Kemiling', basePm: 38 },
  { lat: -5.4012, lng: 105.2631, name: 'Pasar Bawah · Tanjung Karang (PB-10)', basePm: 42 },
  { lat: -5.4076, lng: 105.2619, name: 'Jl. Raden Intan · Enggal', basePm: 76 },
  { lat: -5.4148, lng: 105.2647, name: 'Tugu Adipura · Pusat Kota', basePm: 94 },
  { lat: -5.4192, lng: 105.2715, name: 'Jl. Jend. Sudirman · Rawa Laut', basePm: 82 },
  { lat: -5.4126, lng: 105.2798, name: 'Jl. Pangeran Antasari · Sukabumi', basePm: 118 },
  { lat: -5.4038, lng: 105.2764, name: 'Jl. Hayam Wuruk · Kedamaian', basePm: 64 },
  { lat: -5.3955, lng: 105.2702, name: 'Jl. Pulau Morotai · Jagabaya', basePm: 35 },
];

function deterministicNoise(seed: number): number {
  const x = Math.sin(seed * 12.9898) * 43758.5453;
  return x - Math.floor(x);
}

export function generateBandarLampungDataset(): AirQualityRecord[] {
  const records: AirQualityRecord[] = [];
  let idCounter = 1001;

  const sessions = [
    { date: '2026-11-11', startHour: 7, startMin: 15, label: 'PAGI', multiplier: 0.72, tempBase: 28.4, humBase: 76 },
    { date: '2026-11-11', startHour: 18, startMin: 50, label: 'SORE', multiplier: 1.48, tempBase: 29.8, humBase: 79 },
    { date: '2026-11-25', startHour: 8, startMin: 5, label: 'PAGI', multiplier: 0.65, tempBase: 29.1, humBase: 72 },
    { date: '2026-11-25', startHour: 19, startMin: 2, label: 'SORE', multiplier: 1.38, tempBase: 29.9, humBase: 78 },
    { date: '2026-11-29', startHour: 9, startMin: 10, label: 'PAGI', multiplier: 0.58, tempBase: 30.6, humBase: 69 },
  ];

  sessions.forEach((sess, sIdx) => {
    const stepsPerSegment = 4;
    let totalMinutesOffset = 0;

    for (let i = 0; i < BANDAR_LAMPUNG_CORRIDORS.length; i++) {
      const curr = BANDAR_LAMPUNG_CORRIDORS[i];
      const next = BANDAR_LAMPUNG_CORRIDORS[(i + 1) % BANDAR_LAMPUNG_CORRIDORS.length];

      for (let step = 0; step < stepsPerSegment; step++) {
        const t = step / stepsPerSegment;
        const n1 = deterministicNoise(idCounter * 1.37 + sIdx);
        const n2 = deterministicNoise(idCounter * 2.13 + step);

        const lat = Number((curr.lat + (next.lat - curr.lat) * t + (n1 - 0.5) * 0.0007).toFixed(5));
        const lng = Number((curr.lng + (next.lng - curr.lng) * t + (n2 - 0.5) * 0.0007).toFixed(5));

        const secTotal = totalMinutesOffset * 42 + step * 10;
        const addMin = Math.floor(secTotal / 60);
        const sec = secTotal % 60;
        const absMin = sess.startMin + addMin;
        const hour = (sess.startHour + Math.floor(absMin / 60)) % 24;
        const minute = absMin % 60;

        const pad = (v: number) => String(v).padStart(2, '0');
        const wibStr = `${pad(hour)}:${pad(minute)}:${pad(sec)}`;
        const isoStr = `${sess.date}T${wibStr}+07:00`;

        // Buat variasi realistis termasuk lonjakan polusi sesaat di Antasari / Adipura
        const hotspotSpike = i === 9 && sess.label === 'SORE' ? 1.92 : i === 7 && sess.label === 'SORE' ? 1.35 : 1;
        const rawPm = (curr.basePm + (next.basePm - curr.basePm) * t) * sess.multiplier * hotspotSpike + (n1 - 0.4) * 26;
        const pm25 = Number(Math.max(6.4, Math.min(345, rawPm)).toFixed(1));
        const ispu = pm25ToIspu(pm25);
        const kategori = getIspuCategory(ispu);
        const nodeNum = String((i % 12) + 1).padStart(2, '0');

        records.push({
          id: idCounter++,
          created_at: isoStr,
          timestamp_wib: wibStr,
          pm25,
          ispu,
          kategori,
          temperature: Number((sess.tempBase + (n2 - 0.5) * 2.2).toFixed(1)),
          humidity: Number(Math.min(92, Math.max(54, sess.humBase + (n1 - 0.5) * 9)).toFixed(1)),
          latitude: lat,
          longitude: lng,
          node_code: `PB-${nodeNum}`,
          location_name: curr.name,
        });
      }
      totalMinutesOffset += 1;
    }
  });

  return records;
}

const AIR_QUALITY_API_BASE_URL = import.meta.env?.VITE_AIR_QUALITY_API_URL ?? '';

type JsonObject = Record<string, unknown>;

function isObject(value: unknown): value is JsonObject {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function firstValue(object: JsonObject, keys: string[]): unknown {
  for (const key of keys) {
    const value = object[key];
    if (value !== undefined && value !== null && value !== '') return value;
  }
  return undefined;
}

function finiteNumber(value: unknown): number | null {
  if (value === undefined || value === null || value === '') return null;
  if (typeof value === 'string' && value.trim() === '') return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function textValue(value: unknown): string {
  return typeof value === 'string' || typeof value === 'number' ? String(value) : '';
}

function formatWibDateTime(date: Date): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Jakarta',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(date);
  const part = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((value) => value.type === type)?.value ?? '00';
  return `${part('year')}-${part('month')}-${part('day')}T${part('hour')}:${part('minute')}:${part('second')}`;
}

function formatWibTime(date: Date): string {
  return formatWibDateTime(date).slice(11, 19);
}

function normalizeAirQualityRecord(value: unknown, fallbackId: string | number): AirQualityRecord | null {
  if (!isObject(value)) return null;

  const properties = isObject(value.properties) ? value.properties : value;
  const geometry = isObject(value.geometry) ? value.geometry : null;
  const coordinates = geometry && Array.isArray(geometry.coordinates) ? geometry.coordinates : [];
  const pm25 = finiteNumber(firstValue(properties, ['pm25', 'pm2_5', 'pm2.5']));
  const latitude =
    finiteNumber(firstValue(properties, ['latitude', 'lat'])) ?? finiteNumber(coordinates[1]);
  const longitude =
    finiteNumber(firstValue(properties, ['longitude', 'lng', 'lon'])) ??
    finiteNumber(coordinates[0]);

  if (pm25 === null || pm25 < 0 || latitude === null || longitude === null) return null;

  const rawIspu = finiteNumber(properties.ispu);
  const ispu = rawIspu === null
    ? pm25ToIspu(pm25)
    : Math.min(500, Math.max(0, Math.round(rawIspu)));
  const createdAt = textValue(
    firstValue(properties, ['created_at', 'waktu', 'timestamp', 'date'])
  ) || new Date().toISOString();
  const createdDate = new Date(createdAt);
  const timestampWib =
    textValue(properties.timestamp_wib) ||
    (Number.isNaN(createdDate.getTime()) ? '' : formatWibTime(createdDate));
  const rawId = firstValue(properties, ['id', 'record_id']);
  const id =
    typeof rawId === 'string' || typeof rawId === 'number' ? rawId : fallbackId;
  const temperature = finiteNumber(firstValue(properties, ['temperature', 'suhu']));
  const humidity = finiteNumber(firstValue(properties, ['humidity', 'kelembapan', 'rh']));
  const nodeCode = textValue(firstValue(properties, ['node_code', 'node', 'device_id']));
  const locationName = textValue(firstValue(properties, ['location_name', 'lokasi', 'location']));

  return {
    id,
    created_at: createdAt,
    timestamp_wib: timestampWib,
    pm25,
    ispu,
    kategori: getIspuCategory(ispu),
    temperature,
    humidity,
    latitude,
    longitude,
    ...(nodeCode ? { node_code: nodeCode } : {}),
    ...(locationName ? { location_name: locationName } : {}),
  };
}

function extractRecordValues(value: unknown): unknown[] {
  if (Array.isArray(value)) return value;
  if (!isObject(value)) return [];

  if (value.type === 'Feature') return [value];
  if (value.type === 'FeatureCollection' && Array.isArray(value.features)) {
    return value.features;
  }

  for (const key of ['results', 'records', 'data', 'features']) {
    const nested = value[key];
    if (Array.isArray(nested)) return nested;
    if (isObject(nested)) {
      const records = extractRecordValues(nested);
      if (records.length > 0) return records;
    }
  }

  return firstValue(value, ['pm25', 'pm2_5', 'pm2.5']) !== undefined ? [value] : [];
}

function normalizeRecords(value: unknown): AirQualityRecord[] {
  const records = extractRecordValues(value)
    .map((item, index) => normalizeAirQualityRecord(item, `record-${index + 1}`))
    .filter((record): record is AirQualityRecord => record !== null);
  return cleanGpsOutliers(records);
}

function normalizeForecast(value: unknown): ForecastData | null {
  if (!isObject(value)) return null;
  const data = isObject(value.data) ? value.data : value;
  const pm25 = finiteNumber(firstValue(data, ['pm25_prediksi', 'pm25', 'prediction']));
  if (pm25 === null || pm25 < 0) return null;

  const rawIspu = finiteNumber(data.ispu);
  const ispu = rawIspu === null
    ? pm25ToIspu(pm25)
    : Math.min(500, Math.max(0, Math.round(rawIspu)));
  const predictionTime = textValue(firstValue(data, ['waktu_prediksi', 'predicted_at']));

  return {
    pm25_prediksi: pm25,
    ispu,
    kategori: getIspuCategory(ispu),
    waktu_prediksi: predictionTime || formatWibDateTime(new Date(Date.now() + 3 * 60 * 60 * 1000)),
    waktu_data_terakhir: textValue(data.waktu_data_terakhir) || undefined,
    sumber: textValue(data.sumber) || undefined,
    method: 'backend',
  };
}

function normalizeCurrentStatus(value: unknown): TerkiniStatus | null {
  if (!isObject(value) || typeof value.ada_data !== 'boolean') return null;
  const record = normalizeAirQualityRecord(value.data, 'latest');
  const data = record ? cleanGpsOutliers([record])[0] ?? null : null;
  return {
    ada_data: value.ada_data && data !== null,
    alat_aktif: value.alat_aktif === true,
    data,
  };
}

function csvRows(content: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let quoted = false;

  for (let index = 0; index < content.length; index += 1) {
    const char = content[index];
    if (quoted) {
      if (char === '"' && content[index + 1] === '"') {
        field += '"';
        index += 1;
      } else if (char === '"') {
        quoted = false;
      } else {
        field += char;
      }
      continue;
    }

    if (char === '"' && field.length === 0) {
      quoted = true;
    } else if (char === ',') {
      row.push(field);
      field = '';
    } else if (char === '\n' || char === '\r') {
      if (char === '\r' && content[index + 1] === '\n') index += 1;
      row.push(field);
      if (row.some((cell) => cell.trim() !== '')) rows.push(row);
      row = [];
      field = '';
    } else {
      field += char;
    }
  }

  if (quoted) throw new Error('CSV memiliki tanda kutip yang tidak berpasangan.');
  row.push(field);
  if (row.some((cell) => cell.trim() !== '')) rows.push(row);
  return rows;
}

function dateTimeFromCsv(date: string, time: string): string {
  const dateValue = date.trim();
  const timeValue = time.trim() || '12:00:00';
  if (dateValue.includes('T')) return dateValue;

  const zoneSpecified = /(?:Z|[+-]\d{2}:?\d{2})$/i.test(timeValue);
  return `${dateValue || new Date().toISOString().slice(0, 10)}T${timeValue}${zoneSpecified ? '' : '+07:00'}`;
}

export function buildForecastFromRecords(records: AirQualityRecord[]): ForecastData | null {
  const history = records
    .filter((record) => Number.isFinite(record.pm25) && record.pm25 >= 0)
    .sort((a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime());
  if (history.length === 0) return null;

  const recent = history.slice(-10);
  const latest = recent[recent.length - 1];
  const average = recent.reduce((sum, record) => sum + record.pm25, 0) / recent.length;
  const predictedPm = Number(Math.max(0, latest.pm25 * 0.42 + average * 0.58).toFixed(2));
  const ispu = pm25ToIspu(predictedPm);
  const latestDate = new Date(latest.created_at);
  const baseDate = Number.isNaN(latestDate.getTime()) ? new Date() : latestDate;
  const targetDate = new Date(baseDate.getTime() + 3 * 60 * 60 * 1000);

  return {
    pm25_prediksi: predictedPm,
    ispu,
    kategori: getIspuCategory(ispu),
    waktu_prediksi: formatWibDateTime(targetDate),
    method: 'historical-smoothing',
  };
}

export interface LoadedTelemetryBundle {
  records: AirQualityRecord[];
  forecast: ForecastData | null;
  terkini: TerkiniStatus;
  sourceMode: DataSourceMode;
  warning?: string;
}

// Prediksi memanggil AI service (cache kosong = ambil data API kualitas udara + hitung LSTM),
// sedangkan Django menunggu AI service sampai 20 detik.
const DEFAULT_TIMEOUT_MS = 3000;
const FORECAST_TIMEOUT_MS = 25000;

async function requestJson(url: string, timeoutMs = DEFAULT_TIMEOUT_MS): Promise<unknown> {
  let response: Response;
  try {
    response = await fetch(url, { signal: AbortSignal.timeout(timeoutMs) });
  } catch (error) {
    if (error instanceof DOMException && error.name === 'TimeoutError') {
      throw new Error(`Waktu habis (${timeoutMs / 1000} dtk) untuk ${url}`);
    }
    throw error;
  }
  if (!response.ok) throw new Error(`HTTP ${response.status} untuk ${url}`);
  return response.json() as Promise<unknown>;
}

function createDemoBundle(warning?: string): LoadedTelemetryBundle {
  const records = cleanGpsOutliers(generateBandarLampungDataset());
  const latest = records[records.length - 1] ?? null;
  return {
    records,
    forecast: buildForecastFromRecords(records),
    terkini: {
      ada_data: latest !== null,
      alat_aktif: false,
      data: latest,
    },
    sourceMode: 'demo',
    ...(warning ? { warning } : {}),
  };
}

export async function loadTelemetryBundle(
  apiBaseUrl = AIR_QUALITY_API_BASE_URL
): Promise<LoadedTelemetryBundle> {
  const base = apiBaseUrl.trim().replace(/\/+$/, '');
  if (!base) {
    return createDemoBundle(
      'Backend belum dikonfigurasi. Data yang ditampilkan adalah simulasi, bukan pembacaan sensor.'
    );
  }

  const errors: string[] = [];

  // Ketiga permintaan berjalan paralel: prediksi yang lambat tidak menahan data lain.
  const forecastTask = requestJson(`${base}/api/forecast/`, FORECAST_TIMEOUT_MS).then(
    normalizeForecast
  );
  const terkiniTask = requestJson(`${base}/api/terkini/`).then(normalizeCurrentStatus);
  const recordsTask = (async () => {
    const candidates = [
      `${base}/api/pengukuran/?limit=5000`,
      `${base}/api/logs/`,
      `${base}/api/riwayat/`,
      `${base}/api/peta/?jam=168`,
    ];
    const recordErrors: string[] = [];
    for (const url of candidates) {
      try {
        const found = normalizeRecords(await requestJson(url));
        if (found.length > 0) return { records: found, recordErrors };
      } catch (error) {
        recordErrors.push(
          error instanceof Error ? error.message : `Endpoint ${url} tidak dapat dibaca.`
        );
      }
    }
    return { records: [] as AirQualityRecord[], recordErrors };
  })();

  const [forecastResult, terkiniResult, recordsResult] = await Promise.allSettled([
    forecastTask,
    terkiniTask,
    recordsTask,
  ]);

  let liveForecast: ForecastData | null = null;
  let liveTerkini: TerkiniStatus | null = null;
  let liveRecords: AirQualityRecord[] = [];

  if (forecastResult.status === 'fulfilled') {
    liveForecast = forecastResult.value;
  } else {
    const reason: unknown = forecastResult.reason;
    errors.push(reason instanceof Error ? reason.message : 'Endpoint prediksi tidak dapat dibaca.');
  }
  if (terkiniResult.status === 'fulfilled') {
    liveTerkini = terkiniResult.value;
  } else {
    const reason: unknown = terkiniResult.reason;
    errors.push(
      reason instanceof Error ? reason.message : 'Endpoint data terkini tidak dapat dibaca.'
    );
  }
  if (recordsResult.status === 'fulfilled') {
    liveRecords = recordsResult.value.records;
    errors.push(...recordsResult.value.recordErrors);
  }

  if (liveRecords.length > 0 || liveTerkini?.data) {
    const records = liveRecords.length > 0 ? liveRecords : liveTerkini?.data ? [liveTerkini.data] : [];
    return {
      records,
      forecast: liveForecast ?? buildForecastFromRecords(records),
      terkini: liveTerkini ?? {
        ada_data: records.length > 0,
        alat_aktif: false,
        data: records[records.length - 1] ?? null,
      },
      sourceMode: 'live',
      ...(errors.length > 0
        ? {
            warning: `Sebagian endpoint backend ${base} tidak tersedia (${errors[errors.length - 1]}). Data pengukuran tetap dimuat; estimasi lokal memakai riwayat.`,
          }
        : {}),
    };
  }

  const failureSummary = errors.length > 0
    ? `Backend ${base} tidak memberikan data pengukuran yang valid (${errors[errors.length - 1]}).`
    : `Backend ${base} belum mengirimkan data pengukuran yang valid.`;
  return createDemoBundle(`${failureSummary} Menampilkan dataset simulasi, bukan data sensor.`);
}

export function parseImportedFile(content: string): AirQualityRecord[] {
  const trimmed = content.trim().replace(/^\uFEFF/, '');
  if (!trimmed) return [];

  // JSON arrays, API response envelopes, individual records, and GeoJSON are supported.
  if (trimmed.startsWith('[') || trimmed.startsWith('{')) {
    return normalizeRecords(JSON.parse(trimmed) as unknown);
  }

  const rows = csvRows(trimmed);
  if (rows.length < 2) return [];
  const headers = rows[0].map((header) => header.trim().toLowerCase());
  const idxOf = (names: string[]) => names.map((n) => headers.indexOf(n)).find((i) => i >= 0) ?? -1;

  const iDate = idxOf(['tanggal', 'created_at', 'date', 'waktu', 'timestamp']);
  const iTime = idxOf(['waktu_wib', 'timestamp_wib', 'time']);
  const iPm = idxOf(['pm25', 'pm2.5', 'pm2_5']);
  const iIspu = idxOf(['ispu']);
  const iKat = idxOf(['kategori', 'category']);
  const iTemp = idxOf(['temperature', 'suhu']);
  const iHum = idxOf(['humidity', 'kelembapan', 'rh']);
  const iLat = idxOf(['latitude', 'lat']);
  const iLng = idxOf(['longitude', 'lng', 'lon']);
  const iNode = idxOf(['node', 'node_code']);
  const iLoc = idxOf(['lokasi', 'location_name']);

  const parsedRecords: AirQualityRecord[] = [];
  for (let index = 1; index < rows.length; index += 1) {
    const columns = rows[index];
    const cell = (columnIndex: number) =>
      columnIndex >= 0 ? columns[columnIndex]?.trim() ?? '' : '';
    const createdAt = dateTimeFromCsv(cell(iDate), cell(iTime));
    const record = normalizeAirQualityRecord(
      {
        id: `csv-${index}`,
        created_at: createdAt,
        timestamp_wib: cell(iTime) || undefined,
        pm25: cell(iPm),
        ispu: cell(iIspu) || undefined,
        temperature: cell(iTemp) || null,
        humidity: cell(iHum) || null,
        latitude: cell(iLat),
        longitude: cell(iLng),
        node_code: cell(iNode) || 'IMP',
        location_name: cell(iLoc) || undefined,
      },
      `csv-${index}`
    );
    if (record) parsedRecords.push(record);
  }

  return cleanGpsOutliers(parsedRecords);
}
