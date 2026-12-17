from datetime import datetime, timedelta, timezone

import pandas as pd
import requests

import config

URL_OPEN_METEO_AQ = "https://air-quality-api.open-meteo.com/v1/air-quality"
SUMBER = "Open-Meteo Air Quality"   # dikirim ke frontend lewat /forecast
WIB = timezone(timedelta(hours=7))  # WIB tidak mengenal DST


class DataTidakLengkap(Exception):
    pass


def ambil_riwayat(sekarang=None):
    """Riwayat kualitas udara per jam dari Open-Meteo (4 hari terakhir).

    Respons memuat 24 jam hari ini (forecast_days=1), termasuk jam yang BELUM terjadi
    (prakiraan model). Jam setelah `sekarang` dibuang supaya window LSTM hanya berisi
    nilai yang sudah lewat. `sekarang` (waktu WIB tanpa zona) hanya untuk pengujian.
    """
    if sekarang is None:
        sekarang = datetime.now(WIB).replace(tzinfo=None)
    batas = sekarang.replace(minute=0, second=0, microsecond=0)
    r = requests.get(
        URL_OPEN_METEO_AQ,
        params={
            "latitude": config.LAT,
            "longitude": config.LON,
            "hourly": "pm2_5",
            "past_days": 4,
            "forecast_days": 1,
            "timezone": "Asia/Jakarta",
        },
        timeout=15,
    )
    r.raise_for_status()
    hourly = r.json()["hourly"]
    # Sesuaikan format agar cocok dengan ekspektasi ekstrak_window()
    return [
        {config.WAKTU_FIELD: t, "pm25": p}
        for t, p in zip(hourly["time"], hourly["pm2_5"])
        if p is not None and datetime.fromisoformat(t) <= batas
    ]


def ekstrak_window(data, anchor_jam, window, field):
    """Ambil `window` titik anchor terakhir (jam anchor, selisih tepat 3 jam, PM2.5 terisi)."""
    df = pd.DataFrame(data)
    if field not in df.columns or "pm25" not in df.columns:
        raise DataTidakLengkap(f"Kolom '{field}'/'pm25' tidak ada di respons API")
    df["waktu"] = pd.to_datetime(df[field])
    df = df[df["waktu"].dt.hour.isin(anchor_jam)].dropna(subset=["pm25"])
    df = df.sort_values("waktu").drop_duplicates("waktu").tail(window)
    if len(df) < window:
        raise DataTidakLengkap(f"Hanya {len(df)} titik anchor, butuh {window}")
    if not (df["waktu"].diff().dropna() == pd.Timedelta(hours=3)).all():
        raise DataTidakLengkap("Titik anchor tidak berurutan tiap 3 jam (ada celah)")
    return df["waktu"].tolist(), df["pm25"].astype(float).tolist()