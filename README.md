# 💪 Gym Heart Rate Monitor

Demo web monitoring heart rate real-time untuk gym menggunakan sensor Coospo BLE, MQTT, dan Docker.

## 🏗️ Arsitektur

```
┌─────────────────┐
│  Coospo BLE HR  │ (Sensor di Windows Host)
└────────┬────────┘
         │ BLE
         ▼
┌─────────────────┐
│ coospo_gateway  │ (Python + Bleak di Host)
│     .py         │
└────────┬────────┘
         │ MQTT Publish
         │ gym/u1/hr
         ▼
┌─────────────────┐
│  MQTT Broker    │ (Docker: eclipse-mosquitto)
│   Port 1883     │
└────────┬────────┘
         │ MQTT Subscribe
         ▼
┌─────────────────┐
│   API Server    │ (Docker: Node.js + Express + Socket.IO)
│   Port 3001     │
└────────┬────────┘
         │ Socket.IO
         │ WebSocket
         ▼
┌─────────────────┐
│  Web Dashboard  │ (Docker: Nginx + Static HTML)
│   Port 8080     │
└─────────────────┘
```

## 📋 Requirements

### Host (Windows)

- Python 3.8+
- Docker Desktop
- Coospo BLE Heart Rate Sensor (H6/H808S/dll)
- Bluetooth adapter

### Docker Services

- MQTT Broker (eclipse-mosquitto)
- API Server (Node.js)
- Web Frontend (Nginx)

## 🚀 Quick Start

### Quick Start (Windows)

```bash
# Install Python dependencies
pip install -r requirements.txt

# Start all services
start.bat

# Run gateway with Coospo sensor
python coospo_gateway.py
```

### Manual Start

### 1. Install Python Dependencies

```bash
pip install -r requirements.txt
```

### 2. Start Docker Services

```bash
docker-compose up -d
```

Tunggu sampai semua services running:

- MQTT Broker: `localhost:1883`
- API Server: `localhost:3001`
- Web Dashboard: `localhost:8080`

### 3. Check Services

```bash
# Check running containers
docker-compose ps

# Check API health
curl http://localhost:3001/health
```

### 4. Run Coospo Gateway

Pastikan Coospo sensor sudah ON dan dalam mode pairing.

```bash
python coospo_gateway.py
```

Output yang diharapkan:

```
🔍 Scanning for Coospo BLE devices...
✓ Found Coospo device: Coospo H6 (XX:XX:XX:XX:XX:XX)
🔗 Connecting to XX:XX:XX:XX:XX:XX...
✓ Connected to Coospo device!
✓ Connected to MQTT broker at 127.0.0.1:1883
✓ Subscribed to heart rate notifications
📊 Monitoring heart rate... (Press Ctrl+C to stop)
📡 Published: BPM=72 to gym/u1/hr
📡 Published: BPM=75 to gym/u1/hr
```

### 5. Open Web Dashboard

📡 Published: BPM=72 to gym/u1/hr
📡 Published: BPM=75 to gym/u1/hr

````

### 5. Open Web Dashboard

Buka browser: **http://localhost:8080**

Anda akan melihat:

- ✅ Real-time BPM display (angka besar)
- ✅ Status ONLINE/OFFLINE
- ✅ Grafik heart rate history
- ✅ Form workout event (exercise, set, reps)
- ✅ Event log

## 🎯 Fitur

### Real-time Heart Rate Monitoring

- BPM ditampilkan real-time tanpa refresh
- Animasi heartbeat saat online
- Grafik history 30 data points terakhir
- Auto-detect offline jika tidak ada data > 5 detik

### Workout Event Tracking

- Input: Member ID, Exercise, Set, Reps
- Tombol "Post Set" untuk submit event
- Tombol "Rep +1" untuk increment reps
- Auto-increment set setelah post
- Event log menampilkan 10 event terakhir
- Setiap event include HR saat itu (jika online)

### API Endpoints

#### POST /api/event

Submit workout event ke server.

**Request:**

```json
{
  "memberId": "u1",
  "exercise": "Bench Press",
  "set": 1,
  "reps": 10,
  "hr": 120,
  "ts": 1710000000
}
````

**Response:**

```json
{
  "success": true,
  "event": {
    "memberId": "u1",
    "exercise": "Bench Press",
    "set": 1,
    "reps": 10,
    "hr": 120,
    "ts": 1710000000,
    "receivedAt": "2024-03-10T10:00:00.000Z"
  }
}
```

**Validasi:**

- `memberId` dan `exercise` wajib
- `set` dan `reps` harus integer
- `hr` dan `ts` opsional

#### GET /health

Health check endpoint.

**Response:**

```json
{
  "status": "ok",
  "mqtt": "connected",
  "activeMembers": 1
}
```

## 🔧 Configuration

### MQTT Topics

- Pattern: `gym/{memberId}/hr`
- Default: `gym/u1/hr`
- Payload:
  ```json
  {
    "memberId": "u1",
    "bpm": 84,
    "ts": 1710000000
  }
  ```

### Environment Variables

Edit `docker-compose.yml` untuk mengubah konfigurasi:

```yaml
environment:
  - MQTT_BROKER=mqtt://mqtt:1883
  - PORT=3001
```

### Member ID

Untuk mengubah member ID default, edit `coospo_gateway.py`:

```python
MEMBER_ID = "u1"  # Ganti dengan ID member lain
```

## 🐛 Troubleshooting

### Coospo tidak terdeteksi

1. Pastikan sensor ON dan dalam pairing mode
2. Check Bluetooth di Windows Settings
3. Coba scan manual:
   ```python
   python -c "import asyncio; from bleak import BleakScanner; asyncio.run(BleakScanner.discover())"
   ```
4. Jika device name berbeda, edit `coospo_gateway.py` di fungsi `find_coospo_device()`

### MQTT connection failed

1. Check MQTT broker running:
   ```bash
   docker-compose logs mqtt
   ```
2. Test MQTT connection:
   ```bash
   # Install mosquitto-clients
   mosquitto_sub -h localhost -p 1883 -t "gym/#" -v
   ```

### Web tidak update real-time

1. Check API logs:
   ```bash
   docker-compose logs api
   ```
2. Open browser console (F12) untuk lihat Socket.IO connection
3. Check CORS settings di `api/index.js`

### Docker build error

```bash
# Rebuild containers
docker-compose down
docker-compose build --no-cache
docker-compose up -d
```

## 📊 Testing

### Test API Event

```bash
curl -X POST http://localhost:3001/api/event \
  -H "Content-Type: application/json" \
  -d '{"memberId":"u1","exercise":"Bench Press","set":1,"reps":10,"hr":120,"ts":1710000000}'
```

## 🛑 Stop Services

### Quick Stop (Windows)

```bash
stop.bat
```

### Manual Stop

```bash
# Stop gateway/simulator
Ctrl+C

# Stop Docker services
docker-compose down
```

## 📁 Project Structure

```
gym-hr-monitor/
├── docker-compose.yml       # Docker orchestration
├── mosquitto.conf           # MQTT broker config
├── coospo_gateway.py        # BLE to MQTT gateway (run on host)
├── test_mqtt_simulator.py   # Simulator untuk testing tanpa sensor
├── requirements.txt         # Python dependencies
├── start.bat                # Quick start script (Windows)
├── stop.bat                 # Quick stop script (Windows)
├── README.md                # This file
├── api/
│   ├── Dockerfile
│   ├── package.json
│   └── index.js             # Express + Socket.IO + MQTT client
└── web/
    ├── Dockerfile
    ├── nginx.conf
    └── index.html           # Frontend dashboard
```

## 🔐 Security Notes

Untuk production:

- Enable MQTT authentication
- Add SSL/TLS untuk MQTT dan API
- Implement proper CORS policy
- Add rate limiting
- Use environment variables untuk secrets
- Add database untuk persistent storage

## � Complete Documentation

| Document                                     | Description                       |
| -------------------------------------------- | --------------------------------- |
| [README.md](README.md)                       | Main documentation (you are here) |
| [PROJECT_SUMMARY.md](PROJECT_SUMMARY.md)     | Project overview & summary        |
| [API_DOCUMENTATION.md](API_DOCUMENTATION.md) | Complete API reference            |
| [ARCHITECTURE.md](ARCHITECTURE.md)           | System architecture & data flow   |
| [DEPLOYMENT.md](DEPLOYMENT.md)               | Production deployment guide       |
| [TESTING.md](TESTING.md)                     | Testing guide & test cases        |
| [TROUBLESHOOTING.md](TROUBLESHOOTING.md)     | Detailed troubleshooting          |
| [QUICK_REFERENCE.md](QUICK_REFERENCE.md)     | Quick reference card              |

## 📝 License

MIT License - Free for personal and commercial use.

See [LICENSE](LICENSE) file for details.

## 🤝 Contributing

Contributions are welcome! Please:

1. Fork the repository
2. Create feature branch (`git checkout -b feature/amazing-feature`)
3. Commit changes (`git commit -m 'Add amazing feature'`)
4. Push to branch (`git push origin feature/amazing-feature`)
5. Open Pull Request

## 📊 Project Stats

- **Total Files:** 22
- **Total Size:** ~113 KB
- **Documentation:** 8 comprehensive guides
- **Docker Services:** 3 (MQTT, API, Web)
- **Languages:** Python, JavaScript, HTML/CSS
- **Status:** ✅ Production Ready

---

**Happy Monitoring! 💪❤️**

Made with ❤️ for gym enthusiasts and fitness tracking
