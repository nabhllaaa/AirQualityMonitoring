import os
from pathlib import Path
from dotenv import load_dotenv

load_dotenv(Path(__file__).parent / ".env")

WEATHERBIT_API_KEY = os.getenv("WEATHERBIT_API_KEY", "")
LAT = float(os.getenv("LAT", "-5.45"))     # HARUS sama dengan koordinat saat mengambil data latih
LON = float(os.getenv("LON", "105.27"))
# kolom waktu Weatherbit yang dipakai saat training: "timestamp_local" atau "timestamp_utc"
WAKTU_FIELD = os.getenv("WAKTU_FIELD", "timestamp_local")
CACHE_DETIK = int(os.getenv("CACHE_DETIK", "1800"))
MODEL_DIR = Path(__file__).parent / "models"