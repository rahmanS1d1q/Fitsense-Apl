# Quick Reference Card

## 🚀 Quick Commands

### Start Everything

```bash
# Windows Quick Start
start.bat

# Manual Start
pip install -r requirements.txt
docker-compose up -d
python coospo_gateway.py
```

### Stop Everything

```bash
# Windows Quick Stop
stop.bat

# Manual Stop
Ctrl+C  # Stop Python script
docker-compose down
```

### Check Status

```bash
docker-compose ps
curl http://localhost:3001/health
```

---

## 🌐 URLs

| Service       | URL                          | Description  |
| ------------- | ---------------------------- | ------------ |
| Web Dashboard | http://localhost:8080        | Main UI      |
| API Server    | http://localhost:3001        | REST API     |
| API Health    | http://localhost:3001/health | Health check |
| MQTT Broker   | localhost:1883               | MQTT broker  |

---

## 📡 MQTT

### Topics

```
gym/{memberId}/hr
```

### Publish Test Message

```bash
mosquitto_pub -h localhost -p 1883 -t "gym/u1/hr" \
  -m '{"memberId":"u1","bpm":85,"ts":1710000000}'
```

### Subscribe to All Topics

```bash
mosquitto_sub -h localhost -p 1883 -t "gym/#" -v
```

---

## 🔌 API Endpoints

### POST /api/event

```bash
curl -X POST http://localhost:3001/api/event \
  -H "Content-Type: application/json" \
  -d '{"memberId":"u1","exercise":"Squat","set":1,"reps":10,"hr":120}'
```

### GET /health

```bash
curl http://localhost:3001/health
```

---

## 🐍 Python Scripts

### Real Sensor (Coospo)

```bash
python coospo_gateway.py
```

---

## 🐳 Docker Commands

### View Logs

```bash
# All services
docker-compose logs -f

# Specific service
docker-compose logs -f api
docker-compose logs -f mqtt
docker-compose logs -f web

# Last 50 lines
docker-compose logs --tail=50 api
```

### Restart Services

```bash
# All services
docker-compose restart

# Specific service
docker-compose restart api
```

### Rebuild

```bash
docker-compose down
docker-compose build --no-cache
docker-compose up -d
```

### Clean Up

```bash
docker-compose down -v
docker system prune -a
```

---

## 🔍 Debugging

### Check MQTT Messages

```bash
mosquitto_sub -h localhost -p 1883 -t "gym/#" -v
```

### Check API Logs

```bash
docker-compose logs -f api | findstr "HR Update"
docker-compose logs -f api | findstr "Workout Event"
```

### Check Container Status

```bash
docker-compose ps
docker stats
```

### Test BLE Scanner

```python
python -c "import asyncio; from bleak import BleakScanner; asyncio.run(BleakScanner.discover())"
```

---

## 📊 Web Dashboard Features

### Real-time Display

- ✅ BPM (large number)
- ✅ Online/Offline status
- ✅ Heart rate chart (30 points)
- ✅ Member ID

### Workout Form

- Member ID (default: u1)
- Exercise (dropdown)
- Set number
- Reps count
- Buttons: "Post Set", "Rep +1"

### Event Log

- Last 10 events
- Shows: time, member, exercise, set, reps, HR

---

## 🔧 Configuration

### Change Member ID

Edit `coospo_gateway.py`:

```python
MEMBER_ID = "u1"  # Change this
```

### Change Ports

Edit `docker-compose.yml`:

```yaml
ports:
  - "1883:1883" # MQTT
  - "3001:3001" # API
  - "8080:80" # Web
```

### Change MQTT Broker

Edit `coospo_gateway.py`:

```python
MQTT_BROKER = "127.0.0.1"
MQTT_PORT = 1883
```

---

## 📝 Data Formats

### MQTT Payload

```json
{
  "memberId": "u1",
  "bpm": 84,
  "ts": 1710000000
}
```

### Workout Event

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

## ⚠️ Common Issues

| Problem                | Solution                                        |
| ---------------------- | ----------------------------------------------- |
| Port already in use    | Change ports in docker-compose.yml              |
| MQTT connection failed | Check broker: `docker-compose logs mqtt`        |
| BLE device not found   | Check device is ON, try pairing first           |
| Dashboard not updating | Check browser console (F12)                     |
| API returns 400        | Check request format, set/reps must be integers |

---

## 📚 Documentation Files

| File                 | Description              |
| -------------------- | ------------------------ |
| README.md            | Main documentation       |
| API_DOCUMENTATION.md | API reference            |
| TROUBLESHOOTING.md   | Detailed troubleshooting |
| QUICK_REFERENCE.md   | This file                |

---

## 🎯 Testing Checklist

- [ ] Docker services running (`docker-compose ps`)
- [ ] API health check OK (`curl localhost:3001/health`)
- [ ] MQTT broker accessible (`mosquitto_sub -h localhost -p 1883 -t "gym/#"`)
- [ ] Gateway publishing data
- [ ] Web dashboard shows BPM
- [ ] Status shows "ONLINE"
- [ ] Chart updating
- [ ] POST event works
- [ ] Event log shows entries

---

## 💡 Tips

1. **Check logs** - Most issues visible in logs
2. **Browser console** - F12 shows WebSocket errors
3. **MQTT Explorer** - Visualize MQTT messages
4. **Restart order** - MQTT → API → Web
5. **Port conflicts** - Check with `netstat -ano | findstr :PORT`

---

## 🔗 Useful Links

- Bleak Documentation: https://bleak.readthedocs.io/
- Socket.IO Client: https://socket.io/docs/v4/client-api/
- MQTT.js: https://github.com/mqttjs/MQTT.js
- Eclipse Mosquitto: https://mosquitto.org/
- Chart.js: https://www.chartjs.org/

---

**Last Updated:** 2024
**Version:** 1.0.0
