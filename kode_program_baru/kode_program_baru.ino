// ============================================================
// AirRespirA v2: ESP32 + GP2Y1010AU0F + DHT22 + GPS NEO-6M + LCD I2C
// Kirim data ke Supabase lewat REST API (hotspot HP, 2.4 GHz)
// ============================================================
#include <WiFi.h>
#include <HTTPClient.h>
#include <Wire.h>
#include <LiquidCrystal_I2C.h>
#include <TinyGPS++.h>
#include <DHT.h>
#include "secrets.h"   // WIFI_SSID, WIFI_PASSWORD, SUPABASE_URL, SUPABASE_KEY

// ------------------------------------------------------------
// MODE KERJA
// ------------------------------------------------------------
#define MODE_KALIBRASI 0   // 1 = hanya baca + hitung usulan baseline, TIDAK kirim ke Supabase
#define PAKAI_ANTREAN  1   // 1 = data yang gagal terkirim ditahan di RAM lalu dikirim ulang
                           //     (waktu rekam dikirim dari GPS sebagai created_at)
                           // 0 = data yang gagal terkirim dibuang

// ------------------------------------------------------------
// PIN
// ------------------------------------------------------------
#define GPS_RX   26   // GPIO26 <- TX GPS
#define GPS_TX   25   // GPIO25 -> RX GPS
#define GPS_BAUD 9600

#define PIN_LED  32   // Pin 3 GP2Y (aktif LOW)
#define PIN_VO   34   // Pin 5 GP2Y (analog)

#define DHTPIN   4
#define DHTTYPE  DHT22

// ------------------------------------------------------------
// KALIBRASI SENSOR (WAJIB disesuaikan dengan rangkaianmu)
// ------------------------------------------------------------
const float VOC_BASELINE    = 1.10f;   // GANTI: median Vo di udara bersih (hasil MODE_KALIBRASI)
const float VOLTAGE_DIVIDER = 1.0f;    // GANTI ke 1.5f kalau jalur Vo memakai pembagi 10k + 20k
const float SENSITIVITY     = 0.005f;  // 0.5 V per 100 ug/m3 (datasheet)

const int samplingTime = 280;          // us
const int deltaTime    = 40;           // us
const int sleepTime    = 9680;         // us

const unsigned long WARMUP_MS      = 120000UL; // 2 menit (untuk uji di meja boleh dipendekkan)
const unsigned long CYCLE_MS       = 5000UL;   // satu pembacaan tiap 5 detik

// ------------------------------------------------------------
// BATAS KUALITAS DATA
// ------------------------------------------------------------
const int           MIN_SAT        = 4;      // minimal satelit
const double        MAX_HDOP       = 5.0;    // ketatkan ke 3.0 kalau lokasi terbuka
const unsigned long MAX_AGE_MS     = 3000;   // umur fix GPS maksimal
const float         MV_MIN_VALID   = 50.0f;  // di bawah ini: sensor tidak terbaca / kabel lepas
const float         MV_MAX_VALID   = 3100.0f;// di atas ini: ADC jenuh

// ------------------------------------------------------------
// OBJEK & STATE
// ------------------------------------------------------------
LiquidCrystal_I2C lcd(0x27, 16, 2);
TinyGPSPlus gps;
DHT dht(DHTPIN, DHTTYPE);

float calcVoltage = 0;     // tegangan Vo setelah faktor pembagi (V)
float dustDensity = 0;     // PM2.5 (dipotong >= 0)
float humidity    = 0;
float temperature = 0;
float lastGoodHum = 0, lastGoodTemp = 0;
bool  dhtPernahOk = false;
String cloudStatus = "WAIT";

// Antrean pengiriman (ring buffer di RAM)
#if PAKAI_ANTREAN
  #define ANTREAN_MAX 120            // ~10 menit pada interval 5 detik
#else
  #define ANTREAN_MAX 1
#endif
char   q_wib[ANTREAN_MAX][9];
char   q_utc[ANTREAN_MAX][21];
double q_lat[ANTREAN_MAX], q_lng[ANTREAN_MAX];
int    q_sat[ANTREAN_MAX];
float  q_temp[ANTREAN_MAX], q_hum[ANTREAN_MAX], q_vo[ANTREAN_MAX], q_pm[ANTREAN_MAX];
int qHead = 0, qCount = 0;

// Riwayat Vo untuk mode kalibrasi
#define RIWAYAT_MAX 120
float riwayatVo[RIWAYAT_MAX];
int   nRiwayat = 0, idxRiwayat = 0;
float medianKal = 0;

// ------------------------------------------------------------
// UTIL
// ------------------------------------------------------------
const char* wifiText() {
  switch (WiFi.status()) {
    case WL_CONNECTED:      return "TERSAMBUNG";
    case WL_NO_SSID_AVAIL:  return "HOTSPOT TIDAK TERLIHAT (mati / 5GHz / jauh)";
    case WL_CONNECT_FAILED: return "GAGAL SAMBUNG (cek password)";
    case WL_DISCONNECTED:   return "BELUM TERSAMBUNG";
    default:                return "MENCOBA...";
  }
}

bool gpsOk() {
  return gps.location.isValid() && gps.location.age() < MAX_AGE_MS
      && gps.satellites.isValid() && gps.satellites.value() >= MIN_SAT
      && gps.hdop.isValid() && gps.hdop.hdop() <= MAX_HDOP
      && gps.time.isValid() && gps.date.isValid() && gps.date.year() >= 2024;
}

void tampilLCD(const char* baris1, const char* baris2) {
  char b[24];
  lcd.setCursor(0, 0);
  snprintf(b, sizeof(b), "%-16.16s", baris1);
  lcd.print(b);
  lcd.setCursor(0, 1);
  snprintf(b, sizeof(b), "%-16.16s", baris2);
  lcd.print(b);
}

// Urutkan array kecil (insertion sort)
void urutkan(float* a, int n) {
  for (int i = 1; i < n; i++) {
    float k = a[i];
    int j = i - 1;
    while (j >= 0 && a[j] > k) { a[j + 1] = a[j]; j--; }
    a[j + 1] = k;
  }
}

// ------------------------------------------------------------
// SENSOR
// ------------------------------------------------------------
// 25 sampel GP2Y, buang 5 terendah dan 5 tertinggi, rata-rata sisanya. Hasil dalam mV di pin ADC.
float bacaMilliVoltRata() {
  const int N = 25;
  float s[N];
  for (int i = 0; i < N; i++) {
    digitalWrite(PIN_LED, LOW);
    delayMicroseconds(samplingTime);
    s[i] = (float)analogReadMilliVolts(PIN_VO);
    delayMicroseconds(deltaTime);
    digitalWrite(PIN_LED, HIGH);
    delayMicroseconds(sleepTime);
  }
  urutkan(s, N);
  float total = 0;
  for (int i = 5; i < N - 5; i++) total += s[i];
  return total / (N - 10);
}

void bacaDHT() {
  float h = dht.readHumidity();
  float t = dht.readTemperature();
  if (isnan(h) || isnan(t)) {
    // pakai nilai valid terakhir; kalau belum pernah ada, kirim 0 (ditandai tidak valid di analisis)
    humidity    = dhtPernahOk ? lastGoodHum  : 0.0f;
    temperature = dhtPernahOk ? lastGoodTemp : 0.0f;
  } else {
    humidity = lastGoodHum = h;
    temperature = lastGoodTemp = t;
    dhtPernahOk = true;
  }
}

// ------------------------------------------------------------
// ANTREAN & PENGIRIMAN
// ------------------------------------------------------------
void masukAntrean(double lat, double lng, int sat, float temp, float hum, float vo, float pm) {
  if (qCount >= ANTREAN_MAX) {              // penuh: buang yang paling lama
    qHead = (qHead + 1) % ANTREAN_MAX;
    qCount--;
  }
  int i = (qHead + qCount) % ANTREAN_MAX;
  int hourWib = (gps.time.hour() + 7) % 24;
  snprintf(q_wib[i], sizeof(q_wib[i]), "%02d:%02d:%02d", hourWib, gps.time.minute(), gps.time.second());
  snprintf(q_utc[i], sizeof(q_utc[i]), "%04d-%02d-%02dT%02d:%02d:%02dZ",
           gps.date.year(), gps.date.month(), gps.date.day(),
           gps.time.hour(), gps.time.minute(), gps.time.second());
  q_lat[i] = lat; q_lng[i] = lng; q_sat[i] = sat;
  q_temp[i] = temp; q_hum[i] = hum; q_vo[i] = vo; q_pm[i] = pm;
  qCount++;
}

// Kirim satu rekaman dari antrean. Mengembalikan kode HTTP (<=0 = gagal koneksi).
int kirimIndeks(int i) {
  HTTPClient http;
  http.begin(SUPABASE_URL);
  http.setTimeout(5000);
  http.addHeader("Content-Type", "application/json");
  http.addHeader("apikey", SUPABASE_KEY);
  http.addHeader("Authorization", String("Bearer ") + SUPABASE_KEY);
  http.addHeader("Prefer", "return=minimal");

  char extra[48] = "";
#if PAKAI_ANTREAN
  snprintf(extra, sizeof(extra), "\"created_at\":\"%s\",", q_utc[i]);
#endif

  char payload[360];
  snprintf(payload, sizeof(payload),
    "{%s\"timestamp_wib\":\"%s\",\"latitude\":%.6f,\"longitude\":%.6f,\"satellites\":%d,"
    "\"temperature\":%.1f,\"humidity\":%.1f,\"vo_volt\":%.3f,\"pm25\":%.1f}",
    extra, q_wib[i], q_lat[i], q_lng[i], q_sat[i], q_temp[i], q_hum[i], q_vo[i], q_pm[i]);

  int code = http.POST((uint8_t*)payload, strlen(payload));
  http.end();
  return code;
}

// Kirim sebanyak mungkin (maks maksKirim, maks 4 detik). Berhenti saat gagal koneksi.
void kirimAntrean(int maksKirim) {
  unsigned long mulai = millis();
  int terkirim = 0;
  while (qCount > 0 && terkirim < maksKirim && WiFi.status() == WL_CONNECTED
         && (millis() - mulai) < 4000UL) {
    int code = kirimIndeks(qHead);
    if (code == 200 || code == 201) {
      cloudStatus = "OK";
      Serial.println(" -> [Cloud Push OK]");
    } else if (code >= 400 && code < 500) {
      // ditolak server (payload/kebijakan): buang agar antrean tidak macet
      cloudStatus = "E" + String(code);
      Serial.printf(" -> [Ditolak server: %d, rekaman dibuang]\n", code);
    } else {
      cloudStatus = "E" + String(code);
      Serial.printf(" -> [Cloud Push Fail: %d]\n", code);
      break;                                // jaringan bermasalah: coba lagi siklus berikutnya
    }
    qHead = (qHead + 1) % ANTREAN_MAX;
    qCount--;
    terkirim++;
  }
#if !PAKAI_ANTREAN
  qHead = 0; qCount = 0;                    // tanpa antrean: buang yang gagal
#else
  if (qCount > 0) cloudStatus = "Q" + String(qCount);
#endif
}

// ------------------------------------------------------------
// SETUP
// ------------------------------------------------------------
void setup() {
  Serial.begin(115200);
  delay(500);
  Serial.println();
  Serial.println("=== AirRespirA v2 boot ===");
#if MODE_KALIBRASI
  Serial.println("*** MODE KALIBRASI: data TIDAK dikirim ***");
#endif

  Serial2.setRxBufferSize(2048);            // harus sebelum begin()
  Serial2.begin(GPS_BAUD, SERIAL_8N1, GPS_RX, GPS_TX);
  dht.begin();

  pinMode(PIN_LED, OUTPUT);
  digitalWrite(PIN_LED, HIGH);
  analogSetPinAttenuation(PIN_VO, ADC_11db);

  lcd.init();
  lcd.backlight();
  lcd.clear();
  tampilLCD(" AirRespirA IoT ", " Warming Up...");

  WiFi.mode(WIFI_STA);
  WiFi.setSleep(false);
  WiFi.setAutoReconnect(true);
  WiFi.begin(WIFI_SSID, WIFI_PASSWORD);
  Serial.printf("WiFi: menyambung ke \"%s\"...\n", WIFI_SSID);
}

// ------------------------------------------------------------
// LOOP
// ------------------------------------------------------------
void loop() {
  // 1. Baca aliran GPS terus-menerus
  while (Serial2.available() > 0) {
    gps.encode(Serial2.read());
  }

  // 1b. Pantau WiFi
  static bool wasConnected = false;
  static unsigned long lastWifiRetry = 0;
  bool nowConnected = (WiFi.status() == WL_CONNECTED);

  if (nowConnected && !wasConnected) {
    Serial.printf("WiFi: TERSAMBUNG ke %s, IP %s\n", WIFI_SSID, WiFi.localIP().toString().c_str());
  }
  if (!nowConnected && wasConnected) {
    Serial.println("WiFi: TERPUTUS");
    cloudStatus = "NoWiFi";
  }
  wasConnected = nowConnected;

  if (!nowConnected && millis() - lastWifiRetry >= 20000UL) {
    lastWifiRetry = millis();
    Serial.println("WiFi: coba sambung ulang...");
    WiFi.disconnect();
    WiFi.begin(WIFI_SSID, WIFI_PASSWORD);
  }

  // 2. Siklus utama
  static unsigned long lastCycle = 0;
  static bool displayToggle = false;
  static int toggleCounter = 0;

  if (millis() - lastCycle < CYCLE_MS) return;
  lastCycle = millis();

  delay(50);                                 // tenangkan jalur analog

  float avgMv = bacaMilliVoltRata();
  bool sensorOk = (avgMv >= MV_MIN_VALID && avgMv <= MV_MAX_VALID);
  calcVoltage = (avgMv / 1000.0f) * VOLTAGE_DIVIDER;

  if (calcVoltage >= VOC_BASELINE) {
    dustDensity = (calcVoltage - VOC_BASELINE) / SENSITIVITY;
  } else {
    dustDensity = 0.0f;
  }

  bacaDHT();

  bool isWarmingUp = (millis() < WARMUP_MS);
  bool fixOk = gpsOk();
  int  sat = gps.satellites.isValid() ? (int)gps.satellites.value() : 0;

  // 2b. Log serial
  if (gps.location.isValid()) {
    Serial.printf("Vo:%.3f PM:%.1f T:%.1f H:%.0f Sat:%d HDOP:%.1f Lat:%.6f Lng:%.6f %s%s%s\n",
                  calcVoltage, dustDensity, temperature, humidity, sat,
                  gps.hdop.isValid() ? gps.hdop.hdop() : 99.9,
                  gps.location.lat(), gps.location.lng(),
                  fixOk ? "" : "[GPS-TIDAK-LOLOS] ",
                  sensorOk ? "" : "[SENSOR-TIDAK-TERBACA] ",
                  isWarmingUp ? "[WARMUP]" : "");
  } else {
    Serial.printf("Vo:%.3f PM:%.1f T:%.1f H:%.0f Sat:%d GPS:lock... %s%s\n",
                  calcVoltage, dustDensity, temperature, humidity, sat,
                  sensorOk ? "" : "[SENSOR-TIDAK-TERBACA] ",
                  isWarmingUp ? "[WARMUP]" : "");
  }

  // 2c. Mode kalibrasi: usulan baseline dari median Vo
#if MODE_KALIBRASI
  if (!isWarmingUp && sensorOk) {
    riwayatVo[idxRiwayat] = calcVoltage;
    idxRiwayat = (idxRiwayat + 1) % RIWAYAT_MAX;
    if (nRiwayat < RIWAYAT_MAX) nRiwayat++;
  }
  if (nRiwayat > 0) {
    float tmp[RIWAYAT_MAX];
    for (int i = 0; i < nRiwayat; i++) tmp[i] = riwayatVo[i];
    urutkan(tmp, nRiwayat);
    medianKal = tmp[nRiwayat / 2];
    Serial.printf("   [KALIBRASI] n=%d  median Vo=%.3f  p10=%.3f  min=%.3f  max=%.3f  -> usulan VOC_BASELINE ~ %.3f\n",
                  nRiwayat, tmp[nRiwayat / 2], tmp[nRiwayat / 10], tmp[0], tmp[nRiwayat - 1], tmp[nRiwayat / 2]);
  }
#endif

  // 3. LCD
  char l1[32], l2[32];
  if (isWarmingUp) {
    int sisa = (int)((WARMUP_MS - millis()) / 1000UL) + 1;
    snprintf(l1, sizeof(l1), "Stabilisasi: %ds", sisa);
    snprintf(l2, sizeof(l2), "Vo:%.2fV Sat:%02d", calcVoltage, sat);
  } else if (!sensorOk) {
    snprintf(l1, sizeof(l1), "SENSOR DEBU ERR");
    snprintf(l2, sizeof(l2), "Cek kabel Vo");
  } else if (MODE_KALIBRASI) {
    snprintf(l1, sizeof(l1), "KALIBRASI Vo:%.2f", calcVoltage);
    snprintf(l2, sizeof(l2), "Med:%.3f n:%d", medianKal, nRiwayat);
  } else if (fixOk) {
    toggleCounter++;
    if (toggleCounter >= 2) { toggleCounter = 0; displayToggle = !displayToggle; }
    int hourWib = (gps.time.hour() + 7) % 24;
    if (!displayToggle) {
      snprintf(l1, sizeof(l1), "%02d:%02d PM:%03.0f %s", hourWib, gps.time.minute(), dustDensity, cloudStatus.c_str());
      snprintf(l2, sizeof(l2), "%.4f,%.4f", gps.location.lat(), gps.location.lng());
    } else {
      snprintf(l1, sizeof(l1), "T:%.1fC H:%.0f%%", temperature, humidity);
      snprintf(l2, sizeof(l2), "PM:%.0fug Sat:%02d", dustDensity, sat);
    }
  } else {
    snprintf(l1, sizeof(l1), "PM:%.0f T:%.1fC", dustDensity, temperature);
    snprintf(l2, sizeof(l2), "GPS Sat:%02d Lock..", sat);
  }
  tampilLCD(l1, l2);

  // 4. Simpan ke antrean lalu kirim
#if !MODE_KALIBRASI
  if (isWarmingUp) {
    Serial.println(" -> [Tidak dikirim] Sensor masih warmup");
  } else if (!sensorOk) {
    Serial.println(" -> [Tidak dikirim] Vo di luar rentang valid");
  } else if (!fixOk) {
    Serial.println(" -> [Tidak dikirim] GPS belum lolos (satelit/HDOP/umur fix)");
  } else {
    masukAntrean(gps.location.lat(), gps.location.lng(), sat,
                 temperature, humidity, calcVoltage, dustDensity);
  }

  if (qCount > 0) {
    if (WiFi.status() == WL_CONNECTED) {
      kirimAntrean(3);
    } else {
      cloudStatus = "NoWiFi";
      Serial.printf(" -> [Menunggu WiFi] %s | antrean: %d\n", wifiText(), qCount);
#if !PAKAI_ANTREAN
      qHead = 0; qCount = 0;
#endif
    }
  }
#endif
}