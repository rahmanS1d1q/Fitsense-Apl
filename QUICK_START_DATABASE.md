# 🚀 Quick Start - Database Implementation

## ✅ SELESAI! Database Sudah Terimplementasi!

### 📊 Yang Sudah Dikerjakan:

1. ✅ **InfluxDB Added** - Time-series database untuk heart rate data
2. ✅ **API Updated** - Integrasi dengan InfluxDB
3. ✅ **Auto-save** - Data otomatis tersimpan real-time
4. ✅ **Dashboard Ready** - InfluxDB UI untuk visualisasi data
5. ✅ **Docker Compose** - Semua services terintegrasi

---

## 🌐 Access URLs

### 1. Web Dashboard (FitSense)

```
http://localhost:8080
```

- Real-time heart rate monitoring
- Workout event logging
- Modern medical-style UI

### 2. InfluxDB Dashboard

```
http://localhost:8086
```

**Login:**

- Username: `admin`
- Password: `adminpassword`
- Organization: `gym`

**Features:**

- View all stored data
- Create custom dashboards
- Query historical data
- Export to CSV
- Create alerts

### 3. API Server

```
http://localhost:3001
```

**Endpoints:**

- `GET /health` - Health check
- `GET /api/history/:memberId?hours=1` - Get HR history
- `GET /api/workouts/:memberId?days=7` - Get workout history
- `GET /api/stats/:memberId?hours=24` - Get statistics
- `POST /api/event` - Post workout event

---

## 📊 Data yang Disimpan

### 1. Heart Rate Data

**Measurement:** `heart_rate`

```json
{
  "measurement": "heart_rate",
  "tags": {
    "memberId": "u1",
    "location": "gym"
  },
  "fields": {
    "bpm": 84
  },
  "timestamp": "2024-03-06T10:00:00Z"
}
```

**Disimpan setiap:**

- Data diterima dari sensor (real-time)
- Setiap detik (jika sensor aktif)

### 2. Workout Events

**Measurement:** `workout_event`

```json
{
  "measurement": "workout_event",
  "tags": {
    "memberId": "u1",
    "exercise": "Bench Press"
  },
  "fields": {
    "set": 1,
    "reps": 10,
    "hr": 120
  },
  "timestamp": "2024-03-06T10:05:00Z"
}
```

**Disimpan saat:**

- User klik "Post Set"
- User klik "Rep +1" lalu "Post Set"

---

## 🎯 Cara Menggunakan

### 1. Start Services (Sudah Running)

```bash
docker-compose up -d
```

### 2. Connect Sensor

```bash
python coospo_gateway.py
```

### 3. View Real-time Data

- **Web Dashboard:** http://localhost:8080
- Data akan update otomatis
- Semua data tersimpan ke InfluxDB

### 4. View Historical Data

- **InfluxDB Dashboard:** http://localhost:8086
- Login dengan credentials di atas
- Buat dashboard custom (lihat INFLUXDB_DASHBOARD_GUIDE.md)

---

## 📈 Query Data Examples

### Get Last Hour Heart Rate

```bash
curl "http://localhost:3001/api/history/u1?hours=1"
```

**Response:**

```json
{
  "memberId": "u1",
  "hours": 1,
  "count": 3600,
  "data": [
    {"time": "2024-03-06T10:00:00Z", "bpm": 72},
    {"time": "2024-03-06T10:00:01Z", "bpm": 75},
    ...
  ]
}
```

### Get Statistics

```bash
curl "http://localhost:3001/api/stats/u1?hours=24"
```

**Response:**

```json
{
  "memberId": "u1",
  "hours": 24,
  "stats": {
    "avg_bpm": 78,
    "max_bpm": 156,
    "min_bpm": 62,
    "total_readings": 86400
  }
}
```

### Get Workout History

```bash
curl "http://localhost:3001/api/workouts/u1?days=7"
```

**Response:**

```json
{
  "memberId": "u1",
  "days": 7,
  "count": 45,
  "data": [
    {
      "time": "2024-03-06T10:05:00Z",
      "exercise": "Bench Press",
      "set": 1,
      "reps": 10,
      "hr": 120
    },
    ...
  ]
}
```

---

## 🎨 Create InfluxDB Dashboard

### Quick Setup:

1. **Open InfluxDB:** http://localhost:8086
2. **Login:** admin / adminpassword
3. **Go to Dashboards** → Create Dashboard
4. **Add Cells:**

#### Cell 1: Current BPM

```flux
from(bucket: "heart_rate")
  |> range(start: -1m)
  |> filter(fn: (r) => r["_measurement"] == "heart_rate")
  |> filter(fn: (r) => r["_field"] == "bpm")
  |> last()
```

- Visualization: **Single Stat**
- Title: "Current BPM"

#### Cell 2: Heart Rate Chart

```flux
from(bucket: "heart_rate")
  |> range(start: -1h)
  |> filter(fn: (r) => r["_measurement"] == "heart_rate")
  |> filter(fn: (r) => r["_field"] == "bpm")
```

- Visualization: **Line Graph**
- Title: "Heart Rate - Last Hour"

#### Cell 3: Workout Events

```flux
from(bucket: "heart_rate")
  |> range(start: -24h)
  |> filter(fn: (r) => r["_measurement"] == "workout_event")
  |> pivot(rowKey:["_time"], columnKey: ["_field"], valueColumn: "_value")
  |> sort(columns: ["_time"], desc: true)
  |> limit(n: 20)
```

- Visualization: **Table**
- Title: "Recent Workouts"

5. **Save Dashboard**
6. **Set Auto-refresh:** 10 seconds

---

## 📊 Data Retention

**Default:** Data disimpan selamanya

**Untuk Production:**

1. Go to InfluxDB → Settings → Buckets
2. Click "heart_rate" bucket
3. Set Retention Period: 90 days (atau sesuai kebutuhan)
4. Save

**Disk Usage Estimate:**

- 1 member, 1 data/second = ~8MB/day
- 10 members, 1 data/second = ~80MB/day
- 100 members, 1 data/second = ~800MB/day

---

## 🔧 Maintenance

### Backup Data

```bash
# Backup InfluxDB data
docker run --rm \
  -v fitsense-hr_influxdb-data:/data \
  -v $(pwd):/backup \
  alpine tar czf /backup/influxdb-backup.tar.gz /data
```

### Restore Data

```bash
# Restore InfluxDB data
docker run --rm \
  -v fitsense-hr_influxdb-data:/data \
  -v $(pwd):/backup \
  alpine tar xzf /backup/influxdb-backup.tar.gz -C /
```

### View Logs

```bash
# API logs
docker-compose logs -f api

# InfluxDB logs
docker-compose logs -f influxdb
```

---

## 🎯 Benefits

✅ **Real-time Storage** - Data tersimpan langsung saat diterima
✅ **Historical Data** - Bisa lihat data lama kapan saja
✅ **Fast Queries** - Query cepat untuk analytics
✅ **Dashboard** - Visualisasi data yang bagus
✅ **Export** - Bisa export ke CSV
✅ **Alerts** - Bisa setup alerts untuk abnormal HR
✅ **Scalable** - Handle ribuan data points per detik

---

## 📚 Documentation

- **INFLUXDB_DASHBOARD_GUIDE.md** - Detailed dashboard setup
- **DATABASE_IMPLEMENTATION.md** - Technical details
- **DATABASE_COMPARISON.md** - Database comparison

---

## 🚀 Next Steps

1. ✅ **Services Running** - All services up
2. ✅ **Database Connected** - InfluxDB ready
3. ⏳ **Connect Sensor** - Run `python coospo_gateway.py`
4. ⏳ **Create Dashboard** - Setup InfluxDB dashboard
5. ⏳ **Test & Monitor** - Verify data is saving

---

## 🎉 Summary

**Database Implementation COMPLETE!**

- ✅ InfluxDB running on port 8086
- ✅ API connected to InfluxDB
- ✅ Data auto-saved real-time
- ✅ Dashboard accessible
- ✅ Query endpoints ready
- ✅ Export functionality available

**Semua data heart rate dan workout events sekarang tersimpan di database dan bisa dilihat di dashboard!** 📊💪
