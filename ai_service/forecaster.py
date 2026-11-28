import json

import joblib
import numpy as np

import config
from ispu import hitung_ispu


class Forecaster:
    def __init__(self):
        cfg = json.loads((config.MODEL_DIR / "config_model.json").read_text())
        self.window = cfg["window"]
        self.horizon_jam = cfg["horizon_jam"]
        self.anchor_jam = cfg["anchor_jam"]
        if cfg["fitur"] != ["pm25"]:
            raise ValueError("Forecaster ini baru mendukung fitur ['pm25']")
        self.sx = joblib.load(config.MODEL_DIR / "scaler_x.pkl")
        self.sy = joblib.load(config.MODEL_DIR / "scaler_y.pkl")
        from tensorflow import keras
        self.model = keras.models.load_model(config.MODEL_DIR / "model_lstm_pm25.keras")

    def prediksi(self, nilai):
        if len(nilai) != self.window:
            raise ValueError(f"Butuh tepat {self.window} nilai PM2.5, dapat {len(nilai)}")
        x = np.asarray(nilai, dtype=float).reshape(-1, 1)
        xs = self.sx.transform(x).reshape(1, self.window, 1)
        ys = self.model.predict(xs, verbose=0)
        pm25 = float(self.sy.inverse_transform(np.asarray(ys).reshape(-1, 1))[0, 0])
        pm25 = max(pm25, 0.0)
        ispu, kategori = hitung_ispu(pm25)
        return {"pm25_prediksi": round(pm25, 2), "ispu": ispu, "kategori": kategori}