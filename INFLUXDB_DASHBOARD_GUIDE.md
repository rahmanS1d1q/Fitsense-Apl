# InfluxDB Dashboard Guide

## 🎯 Akses InfluxDB Dashboard

### URL Dashboard

```
http://localhost:8086
```

### Login Credentials

```
Username: admin
Password: adminpassword
Organization: gym
```

---

## 🚀 Setup Dashboard (First Time)

### 1. Start Services

```bash
docker-compose down
docker-compose up -d
```

### 2. Wait for InfluxDB to Initialize

```bash
# Wait 10-15 seconds for InfluxDB to setup
docker-compose logs influxdb
```

### 3. Open Dashboard

```
http://localhost:8086
```

### 4. Login

- Username: `admin`
- Password: `adminpassword`

---

## 📊 Create Dashboard

### Step 1: Navigate to Dashboards

1. Click **Dashboards** di sidebar kiri
2. Click **Create Dashboard** button
3. Click **Add Cell**

### Step 2: Create Heart Rate Chart

**Query untuk Real-time Heart Rate:**

```flux
from(bucket: "heart_rate")
  |> range(start: -1h)
  |> filter(fn: (r) => r["_measurement"] == "heart_rate")
  |> filter(fn: (r) => r["_field"] == "bpm")
  |> aggregateWindow(every: 10s, fn: mean, createEmpty: false)
```

**Visualization:**

- Type: **Line Graph**
- Title: "Heart Rate - Last Hour"
- Y-Axis: BPM
- X-Axis: Time

### Step 3: Create Average BPM Gauge

**Query:**

```flux
from(bucket: "heart_rate")
  |> range(start: -5m)
  |> filter(fn: (r) => r["_measurement"] == "heart_rate")
  |> filter(fn: (r) => r["_field"] == "bpm")
  |> mean()
```

**Visualization:**

- Type: **Gauge**
- Title: "Average BPM (5 min)"
- Min: 0
- Max: 200
- Thresholds:
  - 0-60: Blue (Rest)
  - 60-100: Green (Normal)
  - 100-140: Yellow (Exercise)
  - 140-200: Red (Intense)

### Step 4: Create Current BPM Single Stat

**Query:**

```flux
from(bucket: "heart_rate")
  |> range(start: -1m)
  |> filter(fn: (r) => r["_measurement"] == "heart_rate")
  |> filter(fn: (r) => r["_field"] == "bpm")
  |> last()
```

**Visualization:**

- Type: **Single Stat**
- Title: "Current BPM"
- Prefix: ""
- Suffix: " BPM"

### Step 5: Create Workout Events Table

**Query:**

```flux
from(bucket: "heart_rate")
  |> range(start: -24h)
  |> filter(fn: (r) => r["_measurement"] == "workout_event")
  |> pivot(rowKey:["_time"], columnKey: ["_field"], valueColumn: "_value")
  |> sort(columns: ["_time"], desc: true)
  |> limit(n: 20)
```

**Visualization:**

- Type: **Table**
- Title: "Recent Workouts"
- Columns: Time, Exercise, Set, Reps, HR

### Step 6: Create Heart Rate Zones

**Query:**

```flux
from(bucket: "heart_rate")
  |> range(start: -1h)
  |> filter(fn: (r) => r["_measurement"] == "heart_rate")
  |> filter(fn: (r) => r["_field"] == "bpm")
  |> map(fn: (r) => ({
      r with
      zone: if r._value < 100 then "Rest"
            else if r._value < 120 then "Light"
            else if r._value < 140 then "Moderate"
            else if r._value < 160 then "Hard"
            else "Maximum"
    }))
  |> group(columns: ["zone"])
  |> count()
```

**Visualization:**

- Type: **Pie Chart**
- Title: "Heart Rate Zones (1 hour)"

---

## 🎨 Dashboard Layout Example

```
┌─────────────────────────────────────────────────────────┐
│  FitSense Heart Rate Dashboard                          │
├──────────────┬──────────────┬──────────────────────────┤
│ Current BPM  │  Avg BPM     │  Max BPM (24h)          │
│    84        │    78        │    156                   │
│  Single Stat │  Gauge       │  Single Stat            │
├──────────────┴──────────────┴──────────────────────────┤
│  Heart Rate - Last Hour                                │
│  [Line Graph showing BPM over time]                    │
│                                                         │
├─────────────────────────────┬───────────────────────────┤
│  Heart Rate Zones           │  Recent Workouts         │
│  [Pie Chart]                │  [Table]                 │
│  - Rest: 20%                │  Time | Exercise | Set   │
│  - Light: 30%               │  10:00 | Squat | 3       │
│  - Moderate: 40%            │  09:45 | Bench | 2       │
│  - Hard: 10%                │  ...                     │
└─────────────────────────────┴───────────────────────────┘
```

---

## 📈 Useful Queries

### 1. Average BPM per Member

```flux
from(bucket: "heart_rate")
  |> range(start: -24h)
  |> filter(fn: (r) => r["_measurement"] == "heart_rate")
  |> filter(fn: (r) => r["_field"] == "bpm")
  |> group(columns: ["memberId"])
  |> mean()
```

### 2. BPM Trend (5-minute averages)

```flux
from(bucket: "heart_rate")
  |> range(start: -6h)
  |> filter(fn: (r) => r["_measurement"] == "heart_rate")
  |> filter(fn: (r) => r["_field"] == "bpm")
  |> aggregateWindow(every: 5m, fn: mean)
```

### 3. Workout Summary

```flux
from(bucket: "heart_rate")
  |> range(start: -7d)
  |> filter(fn: (r) => r["_measurement"] == "workout_event")
  |> group(columns: ["exercise"])
  |> count()
```

### 4. Peak Heart Rate per Workout

```flux
from(bucket: "heart_rate")
  |> range(start: -24h)
  |> filter(fn: (r) => r["_measurement"] == "workout_event")
  |> filter(fn: (r) => r["_field"] == "hr")
  |> group(columns: ["exercise"])
  |> max()
```

### 5. Data Points per Hour

```flux
from(bucket: "heart_rate")
  |> range(start: -24h)
  |> filter(fn: (r) => r["_measurement"] == "heart_rate")
  |> aggregateWindow(every: 1h, fn: count)
```

---

## 🔔 Create Alerts

### Alert: High Heart Rate

1. Go to **Alerts** → **Create**
2. Name: "High Heart Rate Alert"
3. Query:

```flux
from(bucket: "heart_rate")
  |> range(start: -5m)
  |> filter(fn: (r) => r["_measurement"] == "heart_rate")
  |> filter(fn: (r) => r["_field"] == "bpm")
  |> mean()
  |> map(fn: (r) => ({r with _level: if r._value > 180 then "crit" else "ok"}))
```

4. Condition: `_level == "crit"`
5. Message: "Heart rate above 180 BPM!"

### Alert: No Data Received

1. Name: "Sensor Offline"
2. Query:

```flux
from(bucket: "heart_rate")
  |> range(start: -1m)
  |> filter(fn: (r) => r["_measurement"] == "heart_rate")
  |> count()
  |> map(fn: (r) => ({r with _level: if r._value == 0 then "warn" else "ok"}))
```

3. Condition: `_level == "warn"`
4. Message: "No heart rate data received in last minute"

---

## 📊 Export Data

### Export to CSV

1. Go to **Data Explorer**
2. Run your query
3. Click **CSV** button
4. Download file

### Export via API

```bash
# Export last hour of data
curl -G 'http://localhost:8086/api/v2/query' \
  -H 'Authorization: Token my-super-secret-auth-token' \
  -H 'Accept: application/csv' \
  --data-urlencode 'org=gym' \
  --data-urlencode 'query=from(bucket:"heart_rate") |> range(start: -1h)' \
  > export.csv
```

---

## 🔧 Data Management

### Retention Policy

Set automatic data deletion:

1. Go to **Settings** → **Buckets**
2. Click **heart_rate** bucket
3. Set **Retention Period**: 90 days
4. Click **Save**

### Downsampling

Create task untuk aggregate data:

1. Go to **Tasks** → **Create Task**
2. Name: "Hourly Aggregation"
3. Schedule: Every 1 hour
4. Script:

```flux
option task = {
  name: "Hourly Aggregation",
  every: 1h
}

from(bucket: "heart_rate")
  |> range(start: -1h)
  |> filter(fn: (r) => r["_measurement"] == "heart_rate")
  |> aggregateWindow(every: 1h, fn: mean)
  |> to(bucket: "heart_rate_hourly")
```

---

## 🎯 Dashboard Best Practices

1. **Auto-refresh**: Set dashboard to refresh every 10 seconds
2. **Time Range**: Use relative time ranges (-1h, -24h, -7d)
3. **Variables**: Create variables for memberId to filter data
4. **Annotations**: Add annotations untuk workout sessions
5. **Themes**: Use dark theme untuk better visibility

---

## 📱 Mobile Access

InfluxDB dashboard responsive dan bisa diakses dari mobile:

```
http://YOUR_SERVER_IP:8086
```

---

## 🔐 Security (Production)

1. **Change default password**
2. **Use HTTPS**
3. **Create read-only tokens** untuk dashboard
4. **Enable authentication**
5. **Setup firewall rules**

---

## 📚 Resources

- InfluxDB Docs: https://docs.influxdata.com/
- Flux Language: https://docs.influxdata.com/flux/
- Dashboard Examples: https://github.com/influxdata/community-templates

---

## 🎉 Quick Start Checklist

- [ ] Start Docker services
- [ ] Open http://localhost:8086
- [ ] Login (admin/adminpassword)
- [ ] Create dashboard
- [ ] Add heart rate chart
- [ ] Add gauge for current BPM
- [ ] Add workout events table
- [ ] Set auto-refresh (10s)
- [ ] Save dashboard

**Dashboard siap digunakan!** 📊
