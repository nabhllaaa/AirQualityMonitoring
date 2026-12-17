export type IspuCategory =
  | 'Baik'
  | 'Sedang'
  | 'Tidak Sehat'
  | 'Sangat Tidak Sehat'
  | 'Berbahaya';

export type ForecastMethod = 'historical-smoothing' | 'backend';

export type SessionFilter = 'ALL' | 'PAGI' | 'SORE';

export type MapThemeMode = 'light' | 'dark';

export interface LayerVisibility {
  route: boolean;
  points: boolean;
  halo: boolean;
  spotlight: boolean;
}

export interface AirQualityRecord {
  id: string | number;
  created_at: string;
  timestamp_wib: string;
  pm25: number;
  ispu: number;
  kategori: IspuCategory;
  temperature: number | null;
  humidity: number | null;
  latitude: number;
  longitude: number;
  node_code?: string;
  location_name?: string;
}

export interface ForecastData {
  pm25_prediksi: number;
  ispu: number;
  kategori: IspuCategory;
  waktu_prediksi: string;
  /** Waktu titik data terakhir yang dipakai model (hanya dari backend). */
  waktu_data_terakhir?: string;
  /** Nama sumber data yang dipakai AI service (mis. "Open-Meteo Air Quality"). */
  sumber?: string;
  method?: ForecastMethod;
}

export interface TerkiniStatus {
  ada_data: boolean;
  alat_aktif: boolean;
  data: AirQualityRecord | null;
}

export type DataSourceMode = 'live' | 'demo' | 'custom';
