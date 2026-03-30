# 💪 FitSense - Gym Heart Rate Monitor

Real-time heart rate monitoring & workout tracking untuk gym menggunakan sensor Coospo BLE, MQTT, InfluxDB, dan Docker.

---

## 📋 Requirements

### Hardware

| Item                 | Keterangan               |
| -------------------- | ------------------------ |
| Coospo BLE HR Sensor | H6 / H808S / HW706       |
| Bluetooth Adapter    | Built-in atau USB dongle |
| PC / Laptop          | Windows 10/11            |

### Software

| Software       | Versi  | Download                                       |
| -------------- | ------ | ---------------------------------------------- |
| Docker Desktop | Latest | https://www.docker.com/products/docker-desktop |
| Python         | 3.8+   | https://www.python.org/downloads               |
| Git (opsional) | Latest | https://git-scm.com                            |

### Python Dependencies

```
bleak==0.21.1
paho-mqtt==1.6.1
```

---

## 🏗️ Arsitektur

```
┌──────────────────┐
│  Coospo BLE HR   │  (Sensor fisik)
└────────┬─────────┘
         │ Bluetooth Low Energy
         ▼
┌──────────────────┐
│ coospo_gateway   │  Python (jalan di Windows host)
│     .py          │  - Scan & connect BLE
└────────┬─────────┘  - Parse BPM data
         │ MQTT publish → gym/u1/hr
         ▼
┌──────────────────────────────────────────────────┐
│                  DOCKER COMPOSE                   │
│                                                   │
│  ┌─────────────┐   ┌─────────────┐               │
│  │ MQTT Broker │   │  InfluxDB   │               │
│  │ :1883       │   │  :8086      │               │
│  └──────┬──────┘   └──────▲──────┘               │
│         │ subscribe        │ write                │
│         ▼                  │                      │
│  ┌──────────────────────────────┐                 │
│  │       API Server             │                 │
│  │  Node.js + Express           │                 │
│  │  + Socket.IO + MQTT client   │                 │
│  │  :3001                       │                 │
│  └──────────────┬───────────────┘                 │
│                 │ WebSocket                        │
│                 ▼                                  │
│  ┌──────────────────────────────┐                 │
│  │       Web Dashboard          │                 │
│  │  Nginx + Static HTML/JS      │                 │
│  │  :8080                       │                 │
│  └──────────────────────────────┘                 │
└──────────────────────────────────────────────────┘
```

---

## 🚀 Setup & Installation

### Step 1 — Install Python Dependencies

```bash
pip install -r requirements.txt
```

### Step 2 — Start Docker Services

```bash
docker-compose up -d
```

Tunggu ±15 detik sampai semua services ready, terutama InfluxDB.

### Step 3 — Verify Services Running

```bash
docker-compose ps
```

Output yang diharapkan:

```
NAME           STATUS          PORTS
gym-influxdb   Up              0.0.0.0:8086->8086/tcp
gym-mqtt       Up              0.0.0.0:1883->1883/tcp
gym-api        Up              0.0.0.0:3001->3001/tcp
gym-web        Up              0.0.0.0:8080->80/tcp
```

### Step 4 — Connect Sensor Coospo

Pastikan sensor ON (LED berkedip), lalu:

```bash
python coospo_gateway.py
```

### Step 5 — Buka Dashboard

| Dashboard           | URL                   |
| ------------------- | --------------------- |
| Web Monitor         | http://localhost:8080 |
| InfluxDB (Database) | http://localhost:8086 |

---

## 🌐 Services & Ports

| Service       | Port | Akses                 | Keterangan              |
| ------------- | ---- | --------------------- | ----------------------- |
| Web Dashboard | 8080 | http://localhost:8080 | UI monitoring real-time |
| API Server    | 3001 | http://localhost:3001 | REST API + Socket.IO    |
| InfluxDB      | 8086 | http://localhost:8086 | Database + Dashboard    |
| MQTT Broker   | 1883 | localhost:1883        | Message broker          |

---

## ✨ Fitur Lengkap

### 1. Real-time Heart Rate Monitoring

- BPM ditampilkan real-time tanpa refresh halaman
- Update setiap detik dari sensor
- Animasi heartbeat saat sensor online
- Auto-detect offline jika tidak ada data > 5 detik
- Status badge ONLINE / OFFLINE

### 2. Heart Rate Chart

- Grafik line chart real-time
- Menampilkan 30 data points terakhir
- Average BPM calculation otomatis
- Warna merah sesuai tema medical

### 3. Status Cards (4 cards)

- Heart Rate — BPM real-time
- Member ID — Info member aktif
- Current Set — Set counter workout
- Reps — Reps counter

### 4. Workout Event Logging

- Form input: Member ID, Exercise, Set, Reps
- Tombol "Post Set" — submit event ke API
- Tombol "Rep +1" — increment reps cepat
- Auto-increment set setelah post
- HR otomatis tercatat saat submit

### 5. Activity Log

- Menampilkan 10 event terakhir
- Timestamp, exercise, set, reps, HR
- Update real-time via Socket.IO

### 6. Database (InfluxDB)

- Semua data HR tersimpan otomatis real-time
- Semua workout events tersimpan
- Data persistent (tidak hilang saat restart)
- Built-in dashboard untuk visualisasi
- Query historical data kapan saja
- Export data ke CSV

### 7. InfluxDB Dashboard

- Buat custom charts & graphs
- Gauge untuk current BPM
- Line chart untuk HR history
- Table untuk workout events
- Pie chart untuk HR zones
- Auto-refresh setiap 10 detik
- Alert untuk HR abnormal

### 8. REST API Endpoints

| Method | Endpoint                | Keterangan           |
| ------ | ----------------------- | -------------------- |
| GET    | /health                 | Health check         |
| POST   | /api/event              | Submit workout event |
| GET    | /api/history/:memberId  | HR history           |
| GET    | /api/stats/:memberId    | Statistik HR         |
| GET    | /api/workouts/:memberId | Workout history      |

### 9. BLE Gateway (Python)

- Auto-scan Coospo device
- Auto-connect saat device ditemukan
- Parse BLE Heart Rate characteristic (0x2A37)
- Publish ke MQTT setiap detik
- Topic: `gym/{memberId}/hr`

---

## 📊 Data Format

### MQTT Payload (Heart Rate)

```json
{
  "memberId": "u1",
  "bpm": 84,
  "ts": 1710000000
}
```

### Workout Event Payload

```json
{
  "memberId": "u1",
  "exercise": "Bench Press",
  "set": 1,
  "reps": 10,
  "hr": 120,
  "ts": 1710000000
}
```

---

## �️ Database (InfluxDB)

### Login

```
URL      : http://localhost:8086
Username : admin
Password : adminpassword
Org      : gym
Bucket   : heart_rate
Token    : my-super-secret-auth-token
```

### Query Data via API

```bash
# HR history 1 jam terakhir
curl "http://localhost:3001/api/history/u1?hours=1"

# Statistik 24 jam
curl "http://localhost:3001/api/stats/u1?hours=24"

# Workout history 7 hari
curl "http://localhost:3001/api/workouts/u1?days=7"
```

### Flux Query (di InfluxDB UI)

```flux
// Lihat semua HR data
from(bucket: "heart_rate")
  |> range(start: -1h)
  |> filter(fn: (r) => r["_measurement"] == "heart_rate")
  |> filter(fn: (r) => r["_field"] == "bpm")
```

---

## 🔧 Konfigurasi

### Ganti Member ID

Edit `coospo_gateway.py`:

```python
MEMBER_ID = "u1"  # ganti sesuai kebutuhan
```

### Ganti Port

Edit `docker-compose.yml`:

```yaml
ports:
  - "8080:80" # Web
  - "3001:3001" # API
  - "8086:8086" # InfluxDB
  - "1883:1883" # MQTT
```

### Ganti InfluxDB Credentials

Edit `docker-compose.yml` bagian `influxdb`:

```yaml
environment:
  - DOCKER_INFLUXDB_INIT_USERNAME=admin
  - DOCKER_INFLUXDB_INIT_PASSWORD=adminpassword
  - DOCKER_INFLUXDB_INIT_ADMIN_TOKEN=my-super-secret-auth-token
```

Dan update bagian `api`:

```yaml
environment:
  - INFLUXDB_TOKEN=my-super-secret-auth-token
```

---

## 🛑 Stop & Start

```bash
# Start semua services
docker-compose up -d

# Stop semua services
docker-compose down

# Restart service tertentu
docker-compose restart api

# Lihat logs
docker-compose logs -f api
docker-compose logs -f influxdb
```

---

## � Troubleshooting

### Sensor tidak terdeteksi

1. Pastikan sensor ON (LED berkedip)
2. Pastikan Bluetooth Windows aktif
3. Coba scan manual:
   ```bash
   python -c "import asyncio; from bleak import BleakScanner; asyncio.run(BleakScanner.discover())"
   ```

### MQTT connection refused

```bash
# Restart MQTT broker
docker-compose down
docker-compose up -d
```

### Web tidak bisa dibuka

```bash
# Force recreate web container
docker-compose up -d --force-recreate web
```

### InfluxDB tidak menyimpan data

```bash
# Check API logs
docker-compose logs api | grep -i influx

# Check health
curl http://localhost:3001/health
```

---

## 📁 Struktur Project

```
fitsense-hr/
├── docker-compose.yml       # Docker orchestration
├── mosquitto.conf           # MQTT broker config
├── coospo_gateway.py        # BLE → MQTT gateway
├── requirements.txt         # Python dependencies
├── start.bat                # Quick start Windows
├── stop.bat                 # Quick stop Windows
│
├── api/
│   ├── Dockerfile
│   ├── package.json
│   └── index.js             # Express + Socket.IO + MQTT + InfluxDB
│
└── web/
    ├── Dockerfile
    ├── nginx.conf
    └── index.html           # FitSense Dashboard UI
```

---

## 📚 Dokumentasi Tambahan

| File                        | Isi                           |
| --------------------------- | ----------------------------- |
| INFLUXDB_DASHBOARD_GUIDE.md | Cara setup dashboard InfluxDB |
| QUICK_START_DATABASE.md     | Quick start database          |
| QUICK_REFERENCE.md          | Command reference             |
| TROUBLESHOOTING.md          | Troubleshooting lengkap       |
| ARCHITECTURE.md             | Arsitektur sistem             |

---

## 🔐 Security (Production)

- Ganti default InfluxDB password & token
- Enable MQTT authentication
- Gunakan HTTPS
- Setup firewall rules
- Batasi CORS ke domain tertentu

---

## � Estimasi Resource

| Komponen    | CPU       | RAM        | Storage/hari |
| ----------- | --------- | ---------- | ------------ |
| MQTT Broker | < 1%      | 50MB       | -            |
| API Server  | < 5%      | 100MB      | -            |
| InfluxDB    | < 10%     | 300MB      | ~8MB/member  |
| Web (Nginx) | < 1%      | 30MB       | -            |
| **Total**   | **< 20%** | **~500MB** | **~8MB**     |

---

**Happy Monitoring! 💪❤️**
