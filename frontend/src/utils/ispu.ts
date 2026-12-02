import type { AirQualityRecord, IspuCategory } from '../types/airQuality';

export interface IspuVisualStyle {
  category: IspuCategory;
  thresholdRange: string;
  pinColor: string;
  textColorClass: string;
  surfaceTintClass: string;
  markerGlyph: string;
  advisory: string;
}

export function getIspuCategory(ispu: number): IspuCategory {
  if (!Number.isFinite(ispu)) {
    throw new RangeError('Nilai ISPU harus berupa angka yang valid.');
  }
  if (ispu <= 50) return 'Baik';
  if (ispu <= 100) return 'Sedang';
  if (ispu <= 200) return 'Tidak Sehat';
  if (ispu <= 300) return 'Sangat Tidak Sehat';
  return 'Berbahaya';
}

export function pm25ToIspu(pm25: number): number {
  if (!Number.isFinite(pm25) || pm25 < 0) {
    throw new RangeError('Konsentrasi PM2.5 harus berupa angka non-negatif.');
  }

  const c = Math.round(pm25 * 10) / 10;
  // Rentang konsentrasi PM2.5 (µg/m³) dan ISPU mengikuti breakpoint KLHK.
  const bp: Array<[number, number, number, number]> = [
    [0, 15.5, 0, 50],
    [15.6, 55.4, 51, 100],
    [55.5, 150.4, 101, 200],
    [150.5, 250.4, 201, 300],
    [250.5, 500, 301, 500],
  ];
  for (const [cLow, cHigh, iLow, iHigh] of bp) {
    if (c <= cHigh) {
      const bounded = Math.max(cLow, c);
      return Math.round(((iHigh - iLow) / (cHigh - cLow)) * (bounded - cLow) + iLow);
    }
  }
  return 500;
}

export function getIspuStyle(ispu: number): IspuVisualStyle {
  if (ispu <= 50) {
    return {
      category: 'Baik',
      thresholdRange: 'ISPU 0–50',
      pinColor: '#16a34a',
      textColorClass: 'text-emerald-700 dark:text-emerald-400',
      surfaceTintClass: 'bg-emerald-500/10 border-emerald-500/25 text-emerald-900 dark:text-emerald-200',
      markerGlyph: '●',
      advisory: 'Kualitas udara bersih. Aman untuk seluruh aktivitas luar ruang dan olahraga.',
    };
  }
  if (ispu <= 100) {
    return {
      category: 'Sedang',
      thresholdRange: 'ISPU 51–100',
      pinColor: '#0284c7',
      textColorClass: 'text-sky-700 dark:text-sky-400',
      surfaceTintClass: 'bg-sky-500/10 border-sky-500/25 text-sky-950 dark:text-sky-200',
      markerGlyph: '◐',
      advisory: 'Udara masih dapat diterima; kelompok sensitif sebaiknya kurangi aktivitas berat terlalu lama di luar.',
    };
  }
  if (ispu <= 200) {
    return {
      category: 'Tidak Sehat',
      thresholdRange: 'ISPU 101–200',
      pinColor: '#d97706',
      textColorClass: 'text-amber-700 dark:text-amber-400',
      surfaceTintClass: 'bg-amber-500/12 border-amber-500/30 text-amber-950 dark:text-amber-200',
      markerGlyph: '▲',
      advisory: 'Batasi aktivitas fisik berat di luar ruang dan gunakan masker PM2.5.',
    };
  }
  if (ispu <= 300) {
    return {
      category: 'Sangat Tidak Sehat',
      thresholdRange: 'ISPU 201–300',
      pinColor: '#e11d48',
      textColorClass: 'text-rose-700 dark:text-rose-400',
      surfaceTintClass: 'bg-rose-500/12 border-rose-500/30 text-rose-950 dark:text-rose-200',
      markerGlyph: '◆',
      advisory: 'Hindari aktivitas luar ruang. Tutup ventilasi dan gunakan masker N95/KN95 jika harus keluar.',
    };
  }
  return {
    category: 'Berbahaya',
    thresholdRange: 'ISPU > 300',
    pinColor: '#9333ea',
    textColorClass: 'text-purple-700 dark:text-purple-400',
    surfaceTintClass: 'bg-purple-500/14 border-purple-500/35 text-purple-950 dark:text-purple-200',
    markerGlyph: '✖',
    advisory: 'Kondisi udara berbahaya. Tetap di dalam ruangan tertutup, nyalakan penyaring udara, dan hindari paparan luar.',
  };
}

export function extractWibHour(item: Pick<AirQualityRecord, 'timestamp_wib' | 'created_at'>): number {
  const timeMatch = item.timestamp_wib?.match(/^\s*(\d{1,2}):\d{2}/);
  if (timeMatch) {
    const hour = Number(timeMatch[1]);
    if (hour >= 0 && hour <= 23) return hour;
  }
  if (item.created_at) {
    const dt = new Date(item.created_at);
    if (!Number.isNaN(dt.getTime())) {
      const hour = new Intl.DateTimeFormat('en-GB', {
        timeZone: 'Asia/Jakarta',
        hour: '2-digit',
        hourCycle: 'h23',
      }).format(dt);
      return Number(hour);
    }
  }
  return -1;
}

function medianOf(arr: number[]): number {
  if (arr.length === 0) return 0;
  const sorted = [...arr].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0
    ? (sorted[middle - 1] + sorted[middle]) / 2
    : sorted[middle];
}

/**
 * Membersihkan outlier GPS di luar koridor Bandar Lampung & lonjakan > 500m dari median lokal
 */
export function cleanGpsOutliers(list: AirQualityRecord[]): AirQualityRecord[] {
  const inside = list
    .filter(
      (d) =>
        Number.isFinite(d.latitude) &&
        Number.isFinite(d.longitude) &&
        d.latitude >= -5.7 &&
        d.latitude <= -5.1 &&
        d.longitude >= 105.0 &&
        d.longitude <= 105.5
    )
    .sort((a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime());

  return inside.filter((d, i) => {
    const win = inside.slice(Math.max(0, i - 3), i + 4);
    const mLat = medianOf(win.map((x) => x.latitude));
    const mLng = medianOf(win.map((x) => x.longitude));
    const distanceMeters = Math.hypot(
      (d.latitude - mLat) * 111000,
      (d.longitude - mLng) * 111000 * Math.cos((mLat * Math.PI) / 180)
    );
    return distanceMeters < 500;
  });
}

function csvCell(value: string | number): string {
  const text = String(value);
  const safeText = typeof value === 'string' && /^\s*[=+\-@]/.test(text) ? `'${text}` : text;
  return `"${safeText.replace(/"/g, '""')}"`;
}

export function exportRecordsToCsv(
  records: AirQualityRecord[],
  filename = 'spatial_air_quality_riwayat.csv'
): void {
  if (!records.length) return;
  const header = [
    'tanggal',
    'waktu_wib',
    'node',
    'lokasi',
    'pm25',
    'ispu',
    'kategori',
    'temperature',
    'humidity',
    'latitude',
    'longitude',
  ].join(',');
  const rows = records
    .map((d) =>
      [
        csvCell((d.created_at || '').slice(0, 10)),
        csvCell(d.timestamp_wib || ''),
        csvCell(d.node_code || ''),
        csvCell(d.location_name || ''),
        csvCell(d.pm25),
        csvCell(d.ispu),
        csvCell(d.kategori),
        d.temperature === null ? '' : csvCell(d.temperature),
        d.humidity === null ? '' : csvCell(d.humidity),
        csvCell(d.latitude),
        csvCell(d.longitude),
      ].join(',')
    )
    .join('\n');

  const blob = new Blob(['\uFEFF', header, '\n', rows], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 0);
}
