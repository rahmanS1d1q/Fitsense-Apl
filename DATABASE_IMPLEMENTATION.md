# Database Implementation Guide - InfluxDB

## 📊 Architecture Overview

```
┌─────────────────┐
│  Coospo Sensor  │
└────────┬────────┘
         │ BLE
         ▼
┌─────────────────┐
│ Python Gateway  │
└────────┬────────┘
         │ MQTT
         ▼
┌─────────────────┐
│  MQTT Broker    │
└────────┬────────┘
         │
         ▼
┌─────────────────┐      ┌──────────────┐
│   API Server    │─────>│  InfluxDB    │
│  (Node.js)      │      │ (Time-Series)│
└────────┬────────┘      └──────────────┘
         │
         │ Socket.IO
         ▼
┌─────────────────┐
│  Web Dashboard  │
└─────────────────┘
```

## 🚀 Quick Start

### 1. Add InfluxDB to docker-compose.yml

```yaml
version: "3.8"

services:
  mqtt:
    image: eclipse-mosquitto:2
    container_name: gym-mqtt
    ports:
      - "1883:1883"
      - "9001:9001"
    volumes:
      - ./mosquitto.conf:/mosquitto/config/mosquitto.conf
    networks:
      - gym-network

  influxdb:
    image: influxdb:2.7-alpine
    container_name: gym-influxdb
    ports:
      - "8086:8086"
    environment:
      - DOCKER_INFLUXDB_INIT_MODE=setup
      - DOCKER_INFLUXDB_INIT_USERNAME=admin
      - DOCKER_INFLUXDB_INIT_PASSWORD=adminpassword
      - DOCKER_INFLUXDB_INIT_ORG=gym
      - DOCKER_INFLUXDB_INIT_BUCKET=heart_rate
      - DOCKER_INFLUXDB_INIT_ADMIN_TOKEN=my-super-secret-auth-token
    volumes:
      - influxdb-data:/var/lib/influxdb2
      - influxdb-config:/etc/influxdb2
    networks:
      - gym-network

  api:
    build: ./api
    container_name: gym-api
    ports:
      - "3001:3001"
    environment:
      - MQTT_BROKER=mqtt://mqtt:1883
      - PORT=3001
      - INFLUXDB_URL=http://influxdb:8086
      - INFLUXDB_TOKEN=my-super-secret-auth-token
      - INFLUXDB_ORG=gym
      - INFLUXDB_BUCKET=heart_rate
    depends_on:
      - mqtt
      - influxdb
    networks:
      - gym-network

  web:
    build: ./web
    container_name: gym-web
    ports:
      - "8080:80"
    depends_on:
      - api
    networks:
      - gym-network

volumes:
  influxdb-data:
  influxdb-config:

networks:
  gym-network:
    driver: bridge
```

### 2. Update API Server (api/index.js)

```javascript
const express = require("express");
const http = require("http");
const { Server } = require("socket.io");
const mqtt = require("mqtt");
const cors = require("cors");
const { InfluxDB, Point } = require("@influxdata/influxdb-client");

const app = express();
const server = http.createServer(app);
const io = new Server(server, {
  cors: {
    origin: "*",
    methods: ["GET", "POST"],
  },
});

app.use(cors());
app.use(express.json());

const PORT = process.env.PORT || 3001;
const MQTT_BROKER = process.env.MQTT_BROKER || "mqtt://mqtt:1883";

// InfluxDB Configuration
const INFLUXDB_URL = process.env.INFLUXDB_URL || "http://influxdb:8086";
const INFLUXDB_TOKEN =
  process.env.INFLUXDB_TOKEN || "my-super-secret-auth-token";
const INFLUXDB_ORG = process.env.INFLUXDB_ORG || "gym";
const INFLUXDB_BUCKET = process.env.INFLUXDB_BUCKET || "heart_rate";

// Initialize InfluxDB client
const influxDB = new InfluxDB({ url: INFLUXDB_URL, token: INFLUXDB_TOKEN });
const writeApi = influxDB.getWriteApi(INFLUXDB_ORG, INFLUXDB_BUCKET);
const queryApi = influxDB.getQueryApi(INFLUXDB_ORG);

// Configure write options
writeApi.useDefaultTags({ location: "gym" });

// Store latest HR data per member
const memberData = new Map();

// Connect to MQTT broker
console.log(`🔗 Connecting to MQTT broker: ${MQTT_BROKER}`);
const mqttClient = mqtt.connect(MQTT_BROKER);

mqttClient.on("connect", () => {
  console.log("✓ Connected to MQTT broker");

  mqttClient.subscribe("gym/+/hr", (err) => {
    if (err) {
      console.error("✗ Failed to subscribe to MQTT topics:", err);
    } else {
      console.log("✓ Subscribed to gym/+/hr");
    }
  });
});

mqttClient.on("message", async (topic, message) => {
  try {
    const data = JSON.parse(message.toString());
    const { memberId, bpm, ts } = data;

    // Store latest data in memory
    memberData.set(memberId, {
      memberId,
      bpm,
      ts,
      lastUpdate: Date.now(),
    });

    // Write to InfluxDB
    const point = new Point("heart_rate")
      .tag("memberId", memberId)
      .intField("bpm", bpm)
      .timestamp(new Date(ts * 1000));

    writeApi.writePoint(point);

    // Flush every 1 second (batch writes)
    await writeApi.flush();

    // Broadcast to all connected web clients
    io.emit("hr", data);

    console.log(`📊 HR Update: ${memberId} = ${bpm} BPM (saved to InfluxDB)`);
  } catch (error) {
    console.error("✗ Error processing MQTT message:", error);
  }
});

mqttClient.on("error", (error) => {
  console.error("✗ MQTT Error:", error);
});

// Socket.IO connection
io.on("connection", (socket) => {
  console.log("🔌 Web client connected:", socket.id);

  // Send current data to newly connected client
  memberData.forEach((data) => {
    socket.emit("hr", data);
  });

  socket.on("disconnect", () => {
    console.log("🔌 Web client disconnected:", socket.id);
  });
});

// API endpoint untuk workout events
app.post("/api/event", async (req, res) => {
  try {
    const { memberId, exercise, set, reps, hr, ts } = req.body;

    // Validasi input
    if (!memberId || !exercise) {
      return res.status(400).json({
        error: "memberId and exercise are required",
      });
    }

    if (set !== undefined && !Number.isInteger(set)) {
      return res.status(400).json({
        error: "set must be an integer",
      });
    }

    if (reps !== undefined && !Number.isInteger(reps)) {
      return res.status(400).json({
        error: "reps must be an integer",
      });
    }

    const event = {
      memberId,
      exercise,
      set: set || 0,
      reps: reps || 0,
      hr: hr || null,
      ts: ts || Date.now(),
      receivedAt: new Date().toISOString(),
    };

    // Save to InfluxDB
    const point = new Point("workout_event")
      .tag("memberId", memberId)
      .tag("exercise", exercise)
      .intField("set", event.set)
      .intField("reps", event.reps)
      .intField("hr", event.hr || 0)
      .timestamp(new Date(event.ts));

    writeApi.writePoint(point);
    await writeApi.flush();

    console.log(
      "🏋️ Workout Event saved to InfluxDB:",
      JSON.stringify(event, null, 2),
    );

    // Broadcast event ke semua clients
    io.emit("workout-event", event);

    res.json({
      success: true,
      event,
    });
  } catch (error) {
    console.error("✗ Error processing event:", error);
    res.status(500).json({
      error: "Internal server error",
    });
  }
});

// Get heart rate history
app.get("/api/history/:memberId", async (req, res) => {
  try {
    const { memberId } = req.params;
    const { hours = 1 } = req.query;

    const query = `
      from(bucket: "${INFLUXDB_BUCKET}")
        |> range(start: -${hours}h)
        |> filter(fn: (r) => r["_measurement"] == "heart_rate")
        |> filter(fn: (r) => r["memberId"] == "${memberId}")
        |> filter(fn: (r) => r["_field"] == "bpm")
        |> sort(columns: ["_time"], desc: false)
    `;

    const data = [];

    await queryApi.queryRows(query, {
      next(row, tableMeta) {
        const o = tableMeta.toObject(row);
        data.push({
          time: o._time,
          bpm: o._value,
        });
      },
      error(error) {
        console.error("Query error:", error);
        res.status(500).json({ error: "Query failed" });
      },
      complete() {
        res.json({
          memberId,
          hours,
          count: data.length,
          data,
        });
      },
    });
  } catch (error) {
    console.error("✗ Error querying history:", error);
    res.status(500).json({ error: "Internal server error" });
  }
});

// Get workout events history
app.get("/api/workouts/:memberId", async (req, res) => {
  try {
    const { memberId } = req.params;
    const { days = 7 } = req.query;

    const query = `
      from(bucket: "${INFLUXDB_BUCKET}")
        |> range(start: -${days}d)
        |> filter(fn: (r) => r["_measurement"] == "workout_event")
        |> filter(fn: (r) => r["memberId"] == "${memberId}")
        |> pivot(rowKey:["_time"], columnKey: ["_field"], valueColumn: "_value")
        |> sort(columns: ["_time"], desc: true)
    `;

    const data = [];

    await queryApi.queryRows(query, {
      next(row, tableMeta) {
        const o = tableMeta.toObject(row);
        data.push({
          time: o._time,
          exercise: o.exercise,
          set: o.set,
          reps: o.reps,
          hr: o.hr,
        });
      },
      error(error) {
        console.error("Query error:", error);
        res.status(500).json({ error: "Query failed" });
      },
      complete() {
        res.json({
          memberId,
          days,
          count: data.length,
          data,
        });
      },
    });
  } catch (error) {
    console.error("✗ Error querying workouts:", error);
    res.status(500).json({ error: "Internal server error" });
  }
});

// Health check endpoint
app.get("/health", (req, res) => {
  res.json({
    status: "ok",
    mqtt: mqttClient.connected ? "connected" : "disconnected",
    influxdb: "connected",
    activeMembers: memberData.size,
  });
});

// Cleanup stale data (offline detection)
setInterval(() => {
  const now = Date.now();
  const OFFLINE_THRESHOLD = 5000;

  memberData.forEach((data, memberId) => {
    if (now - data.lastUpdate > OFFLINE_THRESHOLD) {
      io.emit("hr", {
        memberId,
        bpm: 0,
        ts: Math.floor(now / 1000),
        status: "offline",
      });

      memberData.delete(memberId);
      console.log(`⚠ Member ${memberId} went offline`);
    }
  });
}, 2000);

// Graceful shutdown
process.on("SIGTERM", async () => {
  console.log("SIGTERM signal received: closing HTTP server");
  await writeApi.close();
  server.close(() => {
    console.log("HTTP server closed");
  });
});

server.listen(PORT, () => {
  console.log(`🚀 API Server running on port ${PORT}`);
  console.log(`   Health check: http://localhost:${PORT}/health`);
  console.log(`   Socket.IO: http://localhost:${PORT}`);
  console.log(`   InfluxDB: ${INFLUXDB_URL}`);
});
```

### 3. Update package.json

```json
{
  "name": "gym-hr-api",
  "version": "2.0.0",
  "description": "Gym Heart Rate Monitoring API with InfluxDB",
  "main": "index.js",
  "scripts": {
    "start": "node index.js"
  },
  "dependencies": {
    "express": "^4.18.2",
    "socket.io": "^4.6.1",
    "mqtt": "^5.3.5",
    "cors": "^2.8.5",
    "@influxdata/influxdb-client": "^1.33.2"
  }
}
```

## 📊 Data Schema

### Heart Rate Measurement

```
Measurement: heart_rate
Tags:
  - memberId: string
  - location: string (default: "gym")
Fields:
  - bpm: integer
Timestamp: nanosecond precision
```

### Workout Event Measurement

```
Measurement: workout_event
Tags:
  - memberId: string
  - exercise: string
Fields:
  - set: integer
  - reps: integer
  - hr: integer
Timestamp: nanosecond precision
```

## 🔍 Query Examples

### Get last hour of heart rate data

```flux
from(bucket: "heart_rate")
  |> range(start: -1h)
  |> filter(fn: (r) => r["_measurement"] == "heart_rate")
  |> filter(fn: (r) => r["memberId"] == "u1")
  |> filter(fn: (r) => r["_field"] == "bpm")
```

### Get average BPM per 5 minutes

```flux
from(bucket: "heart_rate")
  |> range(start: -1h)
  |> filter(fn: (r) => r["_measurement"] == "heart_rate")
  |> filter(fn: (r) => r["memberId"] == "u1")
  |> aggregateWindow(every: 5m, fn: mean)
```

### Get workout summary

```flux
from(bucket: "heart_rate")
  |> range(start: -7d)
  |> filter(fn: (r) => r["_measurement"] == "workout_event")
  |> filter(fn: (r) => r["memberId"] == "u1")
  |> group(columns: ["exercise"])
  |> count()
```

## 🎯 Benefits

1. **Real-time Storage**: Data disimpan langsung saat diterima
2. **Time-Series Optimized**: Query cepat untuk data historis
3. **Automatic Downsampling**: Bisa setup retention policies
4. **Scalable**: Handle ribuan data points per detik
5. **Analytics Ready**: Easy untuk buat dashboard & reports

## 📈 Next Steps

1. Setup Grafana untuk visualisasi
2. Implement retention policies (auto-delete old data)
3. Add data aggregation (hourly/daily averages)
4. Export data untuk ML/AI analysis
5. Add alerts untuk abnormal heart rate

## 🔐 Security

- Change default InfluxDB token
- Use environment variables
- Enable authentication
- Setup SSL/TLS for production
