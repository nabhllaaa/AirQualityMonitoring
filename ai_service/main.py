import time
from datetime import timedelta

import requests
from fastapi import FastAPI, HTTPException
from pydantic import BaseModel

import config
import weatherbit
from forecaster import Forecaster

app = FastAPI(title="AI Service: Forecast PM2.5")
fc = Forecaster()
_cache = {"t": 0.0, "hasil": None}


class WindowManual(BaseModel):
    pm25_window: list[float]


@app.get("/health")
def health():
    return {"status": "ok", "window": fc.window, "horizon_jam": fc.horizon_jam}


@app.get("/forecast")
def forecast():
    """Prediksi PM2.5 3 jam ke depan dari 8 titik anchor terakhir (sumber: weatherbit.SUMBER)."""
    if _cache["hasil"] and time.time() - _cache["t"] < config.CACHE_DETIK:
        return {**_cache["hasil"], "dari_cache": True}
    try:
        data = weatherbit.ambil_riwayat()
    except requests.RequestException as e:
        raise HTTPException(502, f"Gagal mengambil data Weatherbit: {e}")
    try:
        waktu, nilai = weatherbit.ekstrak_window(data, fc.anchor_jam, fc.window, config.WAKTU_FIELD)
    except weatherbit.DataTidakLengkap as e:
        raise HTTPException(422, str(e))
    hasil = {
        "sumber": weatherbit.SUMBER,
        "waktu_data_terakhir": waktu[-1].isoformat(),
        "waktu_prediksi": (waktu[-1] + timedelta(hours=fc.horizon_jam)).isoformat(),
        "pm25_terakhir": nilai[-1],
        "horizon_jam": fc.horizon_jam,
        **fc.prediksi(nilai),
    }
    _cache.update(t=time.time(), hasil=hasil)
    return {**hasil, "dari_cache": False}


@app.post("/forecast/manual")
def forecast_manual(body: WindowManual):
    """Untuk uji tanpa Weatherbit: kirim 8 nilai PM2.5 (urut lama -> baru)."""
    try:
        return {"horizon_jam": fc.horizon_jam, **fc.prediksi(body.pm25_window)}
    except ValueError as e:
        raise HTTPException(422, str(e))