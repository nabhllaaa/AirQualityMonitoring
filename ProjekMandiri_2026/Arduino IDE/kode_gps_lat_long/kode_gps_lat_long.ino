#include <WiFi.h>
#include <HTTPClient.h>
#include <Wire.h>
#include <LiquidCrystal_I2C.h>
#include <TinyGPS++.h>
#include <DHT.h>

// ==========================================
// KONTROL WIFI & SUPABASE
// ==========================================
const char* WIFI_SSID     = "Krisaturnus";
const char* WIFI_PASSWORD = "1sampe8000";

const char* SUPABASE_URL  = "https://tvoicnwwvjqdfknfwhmj.supabase.co/rest/v1/airrespira_logs";
const char* SUPABASE_KEY  = "sb_publishable_pp6T6a_nFDWeKYtidPh2Rw_vxe6tscM";

// ==========================================
// HARDWARE PIN DEFINITION (ESP32)
// ==========================================
#define GPS_RX 26   // GPIO26 <- TX GPS
#define GPS_TX 25   // GPIO25 -> RX GPS
#define GPS_BAUD 9600

#define PIN_LED 32  // Pin 3 GP2Y (Active LOW)
#define PIN_VO  34  // Pin 5 GP2Y (Analog VP)

#define DHTPIN  4   // Pin DATA DHT22 -> GPIO4
#define DHTTYPE DHT22

// ==========================================
// KALIBRASI & TIMING SENSOR GP2Y1010AU0F
// ==========================================
const int samplingTime = 280;
const int deltaTime    = 40;
const int sleepTime    = 9680;

const float VOC_BASELINE     = 1.10f;  // Baseline tegangan udara bersih (V)
const float SENSITIVITY      = 0.005f; // 0.5V per 100 ug/m3 (Datasheet)
const float VOLTAGE_DIVIDER  = 1.0f;   // Ubah ke 1.5f jika memakai pembagi tegangan 10k + 20k ohm
const unsigned long WARMUP_MS = 15000; // Tunggu 15 detik agar kapasitor stabil

LiquidCrystal_I2C lcd(0x27, 16, 2);
TinyGPSPlus gps;
DHT dht(DHTPIN, DHTTYPE);

float calcVoltage = 0;
float dustDensity = 0;
float humidity    = 0;
float temperature = 0;
String cloudStatus = "WAIT"; // Status push terakhir tampil di LCD

const char* wifiText() {
  switch (WiFi.status()) {
    case WL_CONNECTED:       return "TERSAMBUNG";
    case WL_NO_SSID_AVAIL:   return "HOTSPOT TIDAK TERLIHAT (mati / 5GHz / jauh)";
    case WL_CONNECT_FAILED:  return "GAGAL SAMBUNG (cek password)";
    case WL_DISCONNECTED:    return "BELUM TERSAMBUNG";
    default:                 return "MENCOBA...";
  }
}

void setup() {
  Serial.begin(115200);
  delay(500);
  Serial.println();
  Serial.println("=== AirRespirA boot ===");

  Serial2.begin(GPS_BAUD, SERIAL_8N1, GPS_RX, GPS_TX);
  dht.begin();

  pinMode(PIN_LED, OUTPUT);
  digitalWrite(PIN_LED, HIGH);

  lcd.init();
  lcd.backlight();
  lcd.clear();
  lcd.setCursor(0, 0);
  lcd.print(" AirRespirA IoT ");
  lcd.setCursor(0, 1);
  lcd.print(" Warming Up...  ");

  // Inisialisasi Wi-Fi dengan AutoReconnect & nonaktifkan modem sleep agar stabil saat pakai PB
  WiFi.mode(WIFI_STA);
  WiFi.setSleep(false);
  WiFi.setAutoReconnect(true);
  WiFi.begin(WIFI_SSID, WIFI_PASSWORD);
  Serial.printf("WiFi: menyambung ke \"%s\"...\n", WIFI_SSID);
}

void sendToSupabase(String timestampWib, double lat, double lng, int sat, float temp, float hum, float vo, float pm) {
  if (WiFi.status() != WL_CONNECTED) {
    cloudStatus = "NoWiFi";
    return;
  }

  HTTPClient http;
  http.begin(SUPABASE_URL);

  // Timeout 5 detik agar aman saat menggunakan jaringan seluler/hotspot di luar ruangan
  http.setTimeout(5000);

  http.addHeader("Content-Type", "application/json");
  http.addHeader("apikey", SUPABASE_KEY);
  http.addHeader("Authorization", String("Bearer ") + SUPABASE_KEY);
  http.addHeader("Prefer", "return=minimal");

  char jsonPayload[256];
  snprintf(jsonPayload, sizeof(jsonPayload),
    "{\"timestamp_wib\":\"%s\",\"latitude\":%.6f,\"longitude\":%.6f,\"satellites\":%d,\"temperature\":%.1f,\"humidity\":%.1f,\"vo_volt\":%.3f,\"pm25\":%.1f}",
    timestampWib.c_str(), lat, lng, sat, temp, hum, vo, pm);

  int httpResponseCode = http.POST(jsonPayload);

  if (httpResponseCode == 201 || httpResponseCode == 200) {
    cloudStatus = "OK";
    Serial.println(" -> [Cloud Push OK]");
  } else {
    cloudStatus = "E" + String(httpResponseCode);
    Serial.printf(" -> [Cloud Push Fail: %d]\n", httpResponseCode);
  }

  http.end();
}

void loop() {
  // 1. Stream data GPS nonstop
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

  if (!nowConnected && millis() - lastWifiRetry >= 20000) {
    lastWifiRetry = millis();
    Serial.println("WiFi: coba sambung ulang...");
    WiFi.disconnect();
    WiFi.begin(WIFI_SSID, WIFI_PASSWORD);
  }

  // 2. Siklus Utama Tiap 5 Detik (Baca Sensor SAAT WIFI DIAM -> Update LCD -> Baru Kirim Cloud)
  static unsigned long lastCycle = 0;
  static bool displayToggle = false;

  if (millis() - lastCycle >= 5000) {
    lastCycle = millis();

    delay(50); // Pastikan jalur tegangan tenang sebelum baca analog

    // Trimmed Mean 25 Sampel GP2Y (buang 5 terendah & 5 tertinggi)
    const int sampleCount = 25;
    float samples[sampleCount];

    for (int i = 0; i < sampleCount; i++) {
      digitalWrite(PIN_LED, LOW);
      delayMicroseconds(samplingTime);
      samples[i] = analogReadMilliVolts(PIN_VO);
      delayMicroseconds(deltaTime);
      digitalWrite(PIN_LED, HIGH);
      delayMicroseconds(sleepTime);
    }

    for (int i = 0; i < sampleCount - 1; i++) {
      for (int j = i + 1; j < sampleCount; j++) {
        if (samples[j] < samples[i]) {
          float temp = samples[i];
          samples[i] = samples[j];
          samples[j] = temp;
        }
      }
    }

    float totalMv = 0;
    for (int i = 5; i < sampleCount - 5; i++) {
      totalMv += samples[i];
    }
    float avgMv = totalMv / (sampleCount - 10);
    calcVoltage = (avgMv / 1000.0f) * VOLTAGE_DIVIDER;

    if (calcVoltage >= VOC_BASELINE) {
      dustDensity = (calcVoltage - VOC_BASELINE) / SENSITIVITY;
    } else {
      dustDensity = 0.0f;
    }

    humidity = dht.readHumidity();
    temperature = dht.readTemperature();
    if (isnan(humidity) || isnan(temperature)) {
      humidity = 0.0;
      temperature = 0.0;
    }

    bool isWarmingUp = (millis() < WARMUP_MS);

    // Log serial tiap 5 detik (menampilkan angka koordinat Lat & Lng saat GPS sudah lock)
    if (gps.location.isValid()) {
      Serial.printf("Vo:%.3f PM:%.1f T:%.1f H:%.0f Sat:%d Lat:%.6f Lng:%.6f%s\n",
                    calcVoltage, dustDensity, temperature, humidity,
                    (int)gps.satellites.value(),
                    gps.location.lat(), gps.location.lng(),
                    isWarmingUp ? " [WARMUP]" : "");
    } else {
      Serial.printf("Vo:%.3f PM:%.1f T:%.1f H:%.0f Sat:%d GPS:lock...%s\n",
                    calcVoltage, dustDensity, temperature, humidity,
                    (int)gps.satellites.value(),
                    isWarmingUp ? " [WARMUP]" : "");
    }

    // Update LCD
    char line1[32];
    char line2[32];

    if (isWarmingUp) {
      int sisaDetik = (WARMUP_MS - millis()) / 1000 + 1;
      snprintf(line1, sizeof(line1), "Stabilisasi: %ds", sisaDetik);
      snprintf(line2, sizeof(line2), "Vo:%.2fV Sat:%02d", calcVoltage, (int)gps.satellites.value());
    } else if (gps.location.isValid()) {
      static int toggleCounter = 0;
      toggleCounter++;
      if (toggleCounter >= 2) {
        toggleCounter = 0;
        displayToggle = !displayToggle;
      }

      int hourWib = (gps.time.hour() + 7) % 24;

      if (!displayToggle) {
        snprintf(line1, sizeof(line1), "%02d:%02d PM:%03.0f %s", hourWib, gps.time.minute(), dustDensity, cloudStatus.c_str());
        snprintf(line2, sizeof(line2), "%.4f,%.4f", gps.location.lat(), gps.location.lng());
      } else {
        snprintf(line1, sizeof(line1), "T:%.1fC H:%.0f%%", temperature, humidity);
        snprintf(line2, sizeof(line2), "PM:%.0fug Sat:%02d", dustDensity, (int)gps.satellites.value());
      }
    } else {
      snprintf(line1, sizeof(line1), "PM:%.0f T:%.1fC", dustDensity, temperature);
      snprintf(line2, sizeof(line2), "GPS Sat:%02d Lock..", (int)gps.satellites.value());
    }

    lcd.setCursor(0, 0);
    lcd.print("                ");
    lcd.setCursor(0, 0);
    lcd.print(line1);

    lcd.setCursor(0, 1);
    lcd.print("                ");
    lcd.setCursor(0, 1);
    lcd.print(line2);

    // 3. Push ke Supabase SETELAH baca sensor & update LCD selesai
    if (isWarmingUp) {
      Serial.println(" -> [Tidak dikirim] Sensor masih warmup");
    } else if (WiFi.status() != WL_CONNECTED) {
      cloudStatus = "NoWiFi";
      Serial.printf(" -> [Tidak dikirim] WiFi: %s | SSID: %s\n", wifiText(), WIFI_SSID);
    } else if (!gps.location.isValid()) {
      Serial.println(" -> [Tidak dikirim] GPS belum valid");
    } else {
      int hourWib = (gps.time.hour() + 7) % 24;
      char timeBuf[16];
      snprintf(timeBuf, sizeof(timeBuf), "%02d:%02d:%02d", hourWib, gps.time.minute(), gps.time.second());

      sendToSupabase(String(timeBuf), gps.location.lat(), gps.location.lng(),
                     gps.satellites.value(), temperature, humidity, calcVoltage, dustDensity);
    }
  }
}