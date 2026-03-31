# 📱 Mobile Integration Concept

## FitSense HR — Mobile to Server Flow

---

## 🎯 Overview

Flow baru: Coospo sensor tidak lagi terhubung langsung ke PC via Python gateway,
melainkan terhubung ke **aplikasi mobile** (iOS/Android), kemudian mobile app
mengirimkan data HR ke server FitSense secara real-time.

---

## 🔄 Flow Perbandingan

### Flow Lama (Direct BLE)

```
Coospo Sensor
    │ BLE
    ▼
coospo_gateway.py  (Python di Windows)
    │ MQTT
    ▼
MQTT Broker → API → InfluxDB
                  → Web Dashboard
```

### Flow Baru (Via Mobile App)

```
Coospo Sensor
    │ BLE
    ▼
Mobile App  (iOS / Android)
    │ HTTP POST  atau  WebSocket
    ▼
API Server  (FitSense)
    │
    ├──→ InfluxDB  (simpan data)
    │
    └──→ Web Dashboard  (real-time via Socket.IO)
```

---

## 🏗️ Arsitektur Baru

```
┌─────────────────────────────────────────────────────────────┐
│                     MOBILE DEVICE                           │
│                                                             │
│  ┌──────────────┐    BLE     ┌──────────────────────────┐  │
│  │ Coospo Sensor│ ─────────► │   Mobile App             │  │
│  │  (H6/H808S)  │            │   (iOS / Android)        │  │
│  └──────────────┘            │                          │  │
│                              │  - Connect BLE           │  │
│                              │  - Read HR data          │  │
│                              │  - Send to FitSense API  │  │
│                              └────────────┬─────────────┘  │
└───────────────────────────────────────────┼─────────────────┘
                                            │
                              HTTP POST /api/mobile/hr
                              atau WebSocket
                                            │
                                            ▼
┌─────────────────────────────────────────────────────────────┐
│                    FITSENSE SERVER (Docker)                  │
│                                                             │
│  ┌──────────────────────────────────────────────────────┐  │
│  │                   API Server :3001                    │  │
│  │                                                       │  │
│  │  POST /api/mobile/hr  ◄── dari Mobile App            │  │
│  │  POST /api/mobile/batch  ◄── batch data              │  │
│  │  WS  /mobile  ◄── WebSocket persistent               │  │
│  │                                                       │  │
│  │  ┌─────────────────┐   ┌──────────────────────────┐  │  │
│  │  │   MQTT Broker   │   │       InfluxDB           │  │  │
│  │  │   (internal)    │   │   (persistent storage)   │  │  │
│  │  └─────────────────┘   └──────────────────────────┘  │  │
│  │                                                       │  │
│  │  Socket.IO broadcast → Web Dashboard                 │  │
│  └──────────────────────────────────────────────────────┘  │
│                                                             │
│  ┌──────────────────────────────────────────────────────┐  │
│  │              Web Dashboard :8080                      │  │
│  │         (real-time monitoring untuk gym staff)        │  │
│  └──────────────────────────────────────────────────────┘  │
│                                                             │
│  ┌──────────────────────────────────────────────────────┐  │
│  │              InfluxDB Dashboard :8086                 │  │
│  │              (analytics & historical data)            │  │
│  └──────────────────────────────────────────────────────┘  │
└─────────────────────────────────────────────────────────────┘
```

---

## 📡 Metode Koneksi Mobile → Server

### Opsi 1: HTTP POST (Simple, Recommended untuk MVP)

```
Mobile App → POST /api/mobile/hr → API Server
```

- ✅ Simple, semua platform support
- ✅ Tidak perlu maintain koneksi
- ⚠️ Latency sedikit lebih tinggi (~100-200ms)
- ⚠️ Overhead per request

**Payload:**

```json
POST /api/mobile/hr
{
  "memberId": "u1",
  "bpm": 84,
  "ts": 1710000000,
  "deviceId": "coospo-h6-xxxx",
  "source": "mobile"
}
```

---

### Opsi 2: WebSocket (Real-time, Recommended untuk Production)

```
Mobile App ←→ WebSocket /mobile ←→ API Server
```

- ✅ Koneksi persistent, latency rendah (~10-50ms)
- ✅ Bi-directional (server bisa kirim command ke mobile)
- ✅ Efisien untuk data stream
- ⚠️ Perlu handle reconnect

**Flow:**

```
Mobile connect → ws://server:3001/mobile
Mobile send   → { type: "hr", memberId: "u1", bpm: 84, ts: ... }
Server receive → save to InfluxDB + broadcast to Web Dashboard
```

---

### Opsi 3: MQTT via WebSocket (Advanced)

```
Mobile App → MQTT over WebSocket :9001 → MQTT Broker → API Server
```

- ✅ Same protocol dengan gateway Python
- ✅ QoS support (guaranteed delivery)
- ✅ Offline buffering
- ⚠️ Perlu MQTT client library di mobile

**Topic:** `gym/{memberId}/hr`

---

## 🔐 Authentication

### API Key (Simple)

```
Header: X-API-Key: fitsense-mobile-key-xxxx
```

### JWT Token (Production)

```
Header: Authorization: Bearer eyJhbGciOiJIUzI1NiIs...
```

**Flow:**

```
Mobile App → POST /api/auth/login { memberId, pin }
Server     → { token: "jwt...", expiresIn: 3600 }
Mobile App → POST /api/mobile/hr + Authorization: Bearer jwt...
```

---

## 📦 API Endpoints (Mobile)

### 1. Register / Login

```
POST /api/mobile/auth
Body: { memberId, pin }
Response: { token, memberId, expiresIn }
```

### 2. Send HR Data (Single)

```
POST /api/mobile/hr
Header: X-API-Key: xxx  atau  Authorization: Bearer jwt
Body: {
  memberId: "u1",
  bpm: 84,
  ts: 1710000000,
  deviceId: "coospo-h6-xxxx",
  source: "mobile"
}
Response: { success: true }
```

### 3. Send HR Data (Batch — untuk offline sync)

```
POST /api/mobile/batch
Header: X-API-Key: xxx
Body: {
  memberId: "u1",
  data: [
    { bpm: 84, ts: 1710000000 },
    { bpm: 86, ts: 1710000001 },
    { bpm: 82, ts: 1710000002 }
  ]
}
Response: { success: true, saved: 3 }
```

### 4. WebSocket Connection

```
ws://localhost:3001
Namespace: /mobile

Events (Mobile → Server):
  hr_data: { memberId, bpm, ts, deviceId }
  disconnect_sensor: { memberId }

Events (Server → Mobile):
  ack: { received: true, ts }
  command: { type: "stop" | "start" }
```

### 5. Get Member Status

```
GET /api/mobile/status/:memberId
Response: {
  memberId: "u1",
  isMonitoring: true,
  lastBpm: 84,
  sessionStart: "2024-03-06T10:00:00Z"
}
```

---

## 📱 Mobile App Requirements

### Yang Perlu Diimplementasikan di Mobile App:

```
1. BLE Connection
   - Scan Coospo device
   - Connect ke Heart Rate Service (0x180D)
   - Subscribe ke HR Characteristic (0x2A37)
   - Parse BPM value

2. Data Sending
   - HTTP POST ke /api/mobile/hr setiap detik
   - ATAU WebSocket persistent connection
   - Handle reconnect otomatis
   - Buffer data saat offline (batch sync)

3. Authentication
   - Simpan API key atau JWT token
   - Attach ke setiap request

4. UI (minimal)
   - Tampilkan BPM real-time
   - Status koneksi sensor
   - Status koneksi server
```

### Recommended Tech Stack Mobile:

| Platform       | Framework             | BLE Library                          |
| -------------- | --------------------- | ------------------------------------ |
| iOS            | Swift / React Native  | CoreBluetooth / react-native-ble-plx |
| Android        | Kotlin / React Native | Android BLE / react-native-ble-plx   |
| Cross-platform | Flutter               | flutter_blue_plus                    |
| Cross-platform | React Native          | react-native-ble-plx                 |

---

## 🔄 Data Flow Detail

```
1. User pakai sensor Coospo di gym
2. Buka Mobile App → scan & connect ke Coospo via BLE
3. Mobile App baca BPM setiap detik
4. Mobile App kirim ke FitSense API:
   POST /api/mobile/hr
   { memberId: "u1", bpm: 84, ts: 1710000000 }

5. API Server terima data:
   a. Validasi request (API key / JWT)
   b. Simpan ke InfluxDB
   c. Broadcast ke Web Dashboard via Socket.IO
   d. Return { success: true }

6. Web Dashboard (di gym monitor / TV):
   - Tampilkan BPM real-time
   - Update chart
   - Status ONLINE

7. Gym staff bisa pantau semua member
   dari Web Dashboard
```

---

## 🌐 Network Considerations

### Local Network (Same WiFi)

```
Mobile App → http://192.168.1.x:3001/api/mobile/hr
```

- ✅ Latency sangat rendah
- ✅ Tidak perlu internet
- ⚠️ Mobile dan server harus di WiFi yang sama

### Internet / Cloud

```
Mobile App → https://fitsense.yourdomain.com/api/mobile/hr
```

- ✅ Bisa dari mana saja
- ✅ Mobile tidak perlu di WiFi yang sama
- ⚠️ Perlu deploy ke cloud server
- ⚠️ Perlu SSL certificate

### Untuk Demo / Testing (Recommended)

```
Mobile App → http://192.168.1.7:3001/api/mobile/hr
```

Cari IP lokal server:

```bash
ipconfig  # Windows
```

---

## 📊 Sequence Diagram

```
Mobile App          API Server          InfluxDB        Web Dashboard
    │                    │                   │                │
    │── POST /mobile/hr ─►│                   │                │
    │   {memberId, bpm}   │                   │                │
    │                    │── write point ────►│                │
    │                    │   heart_rate       │                │
    │                    │                   │                │
    │                    │── Socket.IO emit ──────────────────►│
    │                    │   event: 'hr'      │                │
    │                    │   {memberId, bpm}  │                │
    │◄── {success: true} ─│                   │                │
    │                    │                   │                │
    │  (1 detik kemudian) │                   │                │
    │── POST /mobile/hr ─►│                   │                │
    │   {memberId, bpm+1} │                   │                │
    │                    │── write point ────►│                │
    │                    │── Socket.IO emit ──────────────────►│
    │◄── {success: true} ─│                   │                │
```

---

## 🚀 Implementation Priority

### Phase 1 (MVP — Sekarang)

- [x] POST /api/mobile/hr endpoint
- [x] API Key authentication
- [x] Broadcast ke Web Dashboard
- [x] Save ke InfluxDB

### Phase 2 (Enhancement)

- [ ] WebSocket /mobile namespace
- [ ] Batch upload endpoint
- [ ] JWT authentication
- [ ] Member management

### Phase 3 (Production)

- [ ] Rate limiting
- [ ] SSL/TLS
- [ ] Cloud deployment
- [ ] Push notifications

---

## 🔑 API Key untuk Mobile

Default API key untuk testing:

```
X-API-Key: fitsense-mobile-2024
```

Ganti di `api/index.js`:

```javascript
const MOBILE_API_KEY = process.env.MOBILE_API_KEY || "fitsense-mobile-2024";
```

---

## 📝 Contoh Implementasi Mobile (Pseudocode)

### React Native / Flutter

```javascript
// 1. Connect BLE
const device = await BleManager.connectToDevice(COOSPO_ID);
await device.discoverAllServicesAndCharacteristics();

// 2. Subscribe HR notifications
device.monitorCharacteristicForService(
  "0000180d-...", // HR Service
  "00002a37-...", // HR Characteristic
  (error, characteristic) => {
    const bpm = parseBPM(characteristic.value);
    sendToFitSense(bpm);
  },
);

// 3. Send to FitSense
async function sendToFitSense(bpm) {
  await fetch("http://SERVER_IP:3001/api/mobile/hr", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-API-Key": "fitsense-mobile-2024",
    },
    body: JSON.stringify({
      memberId: "u1",
      bpm: bpm,
      ts: Math.floor(Date.now() / 1000),
      source: "mobile",
    }),
  });
}
```

---

## ✅ Summary

| Aspek     | Detail                                    |
| --------- | ----------------------------------------- |
| Protocol  | HTTP POST (MVP) / WebSocket (Production)  |
| Auth      | API Key (MVP) / JWT (Production)          |
| Endpoint  | POST /api/mobile/hr                       |
| Latency   | ~100-200ms (HTTP) / ~10-50ms (WS)         |
| Storage   | InfluxDB (real-time write)                |
| Broadcast | Socket.IO → Web Dashboard                 |
| Network   | Local WiFi (demo) / Internet (production) |
