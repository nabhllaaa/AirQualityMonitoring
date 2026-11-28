# Artefak Training & Evaluasi Model LSTM (AirRespirA)

Folder ini menyimpan notebook eksperimen, *preprocessing*, evaluasi model *forecasting* $\text{PM}_{2.5}$, serta arsip dataset mentah sensor lapangan.

## 🔗 Penyimpanan Lengkap (Google Drive)
Seluruh file mentah, hasil *output* grafik pelatihan, dan cadangan *checkpoint* tersimpan di Google Drive:
- **Folder Utama (`ARTEFAK_LSTM / TRAIN_LSTM`):** [Buka Google Drive](https://drive.google.com/drive/folders/1uhv6d3HjTe4NsrqZ3JLh2E7sHFbixxpp?usp=drive_link)

## 📂 Struktur Notebook & Artefak
1. **`Notebook A: Analisis Data Sensor Lapangan (Program 1).ipynb`** — Eksplorasi dan pembersihan log pembacaan sensor ESP32 (`airrespira_logs_RAW.csv`).
2. **`Notebook B: Cleaning & EDA.ipynb`** — *Exploratory Data Analysis* dan pembersihan dataset historis atmosfer Bandar Lampung per jam.
3. **`Notebook C: Window, Split, Baseline, dan LSTM.ipynb`** — Pembentukan *sliding window* interval 3 jam, perbandingan model *baseline*, serta pelatihan & evaluasi model LSTM (`model_lstm_pm25.keras`, `scaler_x.pkl`, `scaler_y.pkl`).

## 🚀 Catatan Integrasi Layanan
- **AI Service (`ai_service/`):** Berjalan di `uvicorn main:app --port 8001` menggunakan sumber data historis *real-time* Open-Meteo (tanpa batas *trial* API key).
- **Backend (`backend/`):** Menghubungkan endpoint `/api/forecast/` dan `/api/terkini/` ke database Supabase.
- **Visualisasi Peta (`map_visual/peta.html`):** Pratinjau rute GPS sensor lapangan dan kartu prediksi ISPU 3 jam ke depan.