#include <Arduino.h>
#include <WiFi.h>
#include <WiFiClientSecure.h>
#include <HTTPClient.h>
#include <ESP32QRCodeReader.h>
#include <esp_system.h>
#include <time.h>
#include "secrets.h"

// AI Thinker board with PSRAM. Read README.md before installing the decoder.
ESP32QRCodeReader reader(CAMERA_MODEL_AI_THINKER, FRAMESIZE_VGA);

// ISRG Root X1 (Let's Encrypt), used by the current ngrok-free.dev HTTPS
// endpoint. Keep TLS verification enabled; do not replace this with setInsecure().
static const char NGROK_ROOT_CA[] PROGMEM = R"ROOT_CA(
-----BEGIN CERTIFICATE-----
MIIFazCCA1OgAwIBAgIRAIIQz7DSQONZRGPgu2OCiwAwDQYJKoZIhvcNAQELBQAw
TzELMAkGA1UEBhMCVVMxKTAnBgNVBAoTIEludGVybmV0IFNlY3VyaXR5IFJlc2Vh
cmNoIEdyb3VwMRUwEwYDVQQDEwxJU1JHIFJvb3QgWDEwHhcNMTUwNjA0MTEwNDM4
WhcNMzUwNjA0MTEwNDM4WjBPMQswCQYDVQQGEwJVUzEpMCcGA1UEChMgSW50ZXJu
ZXQgU2VjdXJpdHkgUmVzZWFyY2ggR3JvdXAxFTATBgNVBAMTDElTUkcgUm9vdCBY
MTCCAiIwDQYJKoZIhvcNAQEBBQADggIPADCCAgoCggIBAK3oJHP0FDfzm54rVygc
h77ct984kIxuPOZXoHj3dcKi/vVqbvYATyjb3miGbESTtrFj/RQSa78f0uoxmyF+
0TM8ukj13Xnfs7j/EvEhmkvBioZxaUpmZmyPfjxwv60pIgbz5MDmgK7iS4+3mX6U
A5/TR5d8mUgjU+g4rk8Kb4Mu0UlXjIB0ttov0DiNewNwIRt18jA8+o+u3dpjq+sW
T8KOEUt+zwvo/7V3LvSye0rgTBIlDHCNAymg4VMk7BPZ7hm/ELNKjD+Jo2FR3qyH
B5T0Y3HsLuJvW5iB4YlcNHlsdu87kGJ55tukmi8mxdAQ4Q7e2RCOFvu396j3x+UC
B5iPNgiV5+I3lg02dZ77DnKxHZu8A/lJBdiB3QW0KtZB6awBdpUKD9jf1b0SHzUv
KBds0pjBqAlkd25HN7rOrFleaJ1/ctaJxQZBKT5ZPt0m9STJEadao0xAH0ahmbWn
OlFuhjuefXKnEgV4We0+UXgVCwOPjdAvBbI+e0ocS3MFEvzG6uBQE3xDk3SzynTn
jh8BCNAw1FtxNrQHusEwMFxIt4I7mKZ9YIqioymCzLq9gwQbooMDQaHWBfEbwrbw
qHyGO0aoSCqI3Haadr8faqU9GY/rOPNk3sgrDQoo//fb4hVC1CLQJ13hef4Y53CI
rU7m2Ys6xt0nUW7/vGT1M0NPAgMBAAGjQjBAMA4GA1UdDwEB/wQEAwIBBjAPBgNV
HRMBAf8EBTADAQH/MB0GA1UdDgQWBBR5tFnme7bl5AFzgAiIyBpY9umbbjANBgkq
hkiG9w0BAQsFAAOCAgEAVR9YqbyyqFDQDLHYGmkgJykIrGF1XIpu+ILlaS/V9lZL
ubhzEFnTIZd+50xx+7LSYK05qAvqFyFWhfFQDlnrzuBZ6brJFe+GnY+EgPbk6ZGQ
3BebYhtF8GaV0nxvwuo77x/Py9auJ/GpsMiu/X1+mvoiBOv/2X/qkSsisRcOj/KK
NFtY2PwByVS5uCbMiogziUwthDyC3+6WVwW6LLv3xLfHTjuCvjHIInNzktHCgKQ5
ORAzI4JMPJ+GslWYHb4phowim57iaztXOoJwTdwJx4nLCgdNbOhdjsnvzqvHu7Ur
TkXWStAmzOVyyghqpZXjFaH3pO3JLF+l+/+sKAIuvtd7u+Nxe5AW0wdeRlN8NwdC
jNPElpzVmbUq4JUagEiuTDkHzsxHpFKVK7q4+63SM1N95R1NbdWhscdCb+ZAJzVc
oyi3B43njTOQ5yOf+1CceWxG1bQVs5ZufpsMljq4Ui0/1lvh+wjChP4kqKOJ2qxq
4RgqsahDYVvTH9w7jXbyLeiNdd8XM2w9U/t7y0Ff/9yi0GE44Za4rF2LN9d11TPA
mRGunUHBcnWEvgJBQl9nJEiU0Zsnvgc/ubhPgXRR4Xq37Z0j4r7g1SgEEzwxA57d
emyPxgcYxn/eR44/KJ4EBs+lVDR3veyJm+kXQ99b21/+jh5Xos1AnX5iItreGCc=
-----END CERTIFICATE-----
)ROOT_CA";

String previousToken;
String previousRequestId;
bool previousFinished = false;
bool scannerReady = false;
bool clockConfigured = false;
unsigned long lastAttempt = 0;
unsigned long lastWifiReconnect = 0;
unsigned long lastClockSync = 0;

const unsigned long REQUEST_RETRY_MS = 2000;
const unsigned long WIFI_RECONNECT_MS = 10000;
const unsigned long CLOCK_SYNC_RETRY_MS = 30000;
const time_t MIN_VALID_EPOCH = 1700000000;

String requestId() {
  char value[33];
  snprintf(value, sizeof(value), "%08lx%08lx%08lx%08lx",
    (unsigned long)esp_random(), (unsigned long)esp_random(),
    (unsigned long)esp_random(), (unsigned long)esp_random());
  return String(value);
}

void setup() {
  Serial.begin(115200);
  WiFi.mode(WIFI_STA);
  WiFi.setAutoReconnect(true);
  WiFi.begin(WIFI_SSID, WIFI_PASSWORD);
  lastWifiReconnect = millis();

  // Start the camera even when the network is down. The loop keeps retrying
  // Wi-Fi and NTP, and never sends a request until HTTPS certificate checks
  // can use a synchronized clock.
  if (reader.setup() != SETUP_OK) {
    Serial.println("Camera or PSRAM setup failed.");
    return;
  }
  reader.beginOnCore(1);
  scannerReady = true;
  Serial.println("Scanner ready.");
}

bool secureConnectionReady() {
  if (WiFi.status() != WL_CONNECTED) {
    if (millis() - lastWifiReconnect >= WIFI_RECONNECT_MS) {
      lastWifiReconnect = millis();
      WiFi.reconnect();
      Serial.println("WiFi disconnected; reconnecting.");
    }
    return false;
  }

  if (time(nullptr) >= MIN_VALID_EPOCH) return true;

  if (!clockConfigured || millis() - lastClockSync >= CLOCK_SYNC_RETRY_MS) {
    configTime(0, 0, "pool.ntp.org", "time.nist.gov");
    clockConfigured = true;
    lastClockSync = millis();
    Serial.println("Waiting for network time before HTTPS check-in.");
  }
  return false;
}

void loop() {
  if (!scannerReady || !reader.begun) { delay(250); return; }
  const bool connectionReady = secureConnectionReady();
  QRCodeData data;
  if (!reader.receiveQrCode(&data, 100) || !data.valid || data.payloadLen <= 0 || data.payloadLen >= sizeof(data.payload)) return;
  String token;
  token.reserve(data.payloadLen);
  // FitPulse QR tokens are JWTs: only these characters can enter the JSON body.
  for (int index = 0; index < data.payloadLen; index++) {
    char value = (char)data.payload[index];
    if (!isalnum((unsigned char)value) && value != '-' && value != '_' && value != '.') return;
    token += value;
  }
  if (token != previousToken) {
    previousToken = token;
    previousRequestId = requestId();
    previousFinished = false;
  }
  if (previousFinished || millis() - lastAttempt < REQUEST_RETRY_MS) return;
  lastAttempt = millis();
  if (!connectionReady) return;
  if (!String(API_URL).startsWith("https://")) { Serial.println("HTTPS is required."); return; }
  WiFiClientSecure client;
  client.setCACert(NGROK_ROOT_CA); // Never use setInsecure().
  HTTPClient http;
  http.setTimeout(8000);
  if (!http.begin(client, API_URL)) return;
  http.addHeader("Content-Type", "application/json");
  http.addHeader("X-Scanner-Key", SCANNER_KEY);
  String body = "{\"qrToken\":\"" + token + "\",\"requestId\":\"" + previousRequestId + "\",\"deviceId\":\"" + DEVICE_ID + "\"}";
  int status = http.POST(body);
  String response = http.getString();
  http.end();
  if ((status == 201 || status == 200) && response.indexOf("\"allowed\":true") >= 0) {
    previousFinished = true;
    Serial.println("MEMBER VERIFIED - check-in recorded.");
    // Connect your indicator here. A door/relay requires a separate reviewed design.
  } else if (status >= 400 && status < 500 && status != 429) {
    previousFinished = true;
    Serial.printf("ACCESS DENIED - HTTP %d. Ask the front desk.\n", status);
  } else {
    Serial.println("Server unavailable; access stays denied. Retrying the same request ID.");
  }
}
