# File-Based Storage (Simple Cache)

## 💾 Simpan Data ke File (Tanpa Database)

Solusi simple untuk menyimpan data heart rate dan workout events ke file lokal.

## 🎯 Konsep

```
Data Stream → API Server → Write to JSON/CSV File
                    ↓
              Socket.IO → Web Dashboard
```

## 📁 File Structure

```
data/
├── heart_rate/
│   ├── u1_2024-03-06.json
│   ├── u1_2024-03-07.json
│   └── u2_2024-03-06.json
├── workout_events/
│   ├── u1_2024-03-06.json
│   └── u2_2024-03-06.json
└── cache/
    └── latest_hr.json
```

## 🚀 Implementation

### 1. Update API Server (api/index.js)

```javascript
const express = require("express");
const http = require("http");
const { Server } = require("socket.io");
const mqtt = require("mqtt");
const cors = require("cors");
const fs = require("fs").promises;
const path = require("path");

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

// Data directories
const DATA_DIR = path.join(__dirname, "data");
const HR_DIR = path.join(DATA_DIR, "heart_rate");
const WORKOUT_DIR = path.join(DATA_DIR, "workout_events");
const CACHE_DIR = path.join(DATA_DIR, "cache");

// Create directories if not exist
async function initDirectories() {
  try {
    await fs.mkdir(DATA_DIR, { recursive: true });
    await fs.mkdir(HR_DIR, { recursive: true });
    await fs.mkdir(WORKOUT_DIR, { recursive: true });
    await fs.mkdir(CACHE_DIR, { recursive: true });
    console.log("✓ Data directories initialized");
  } catch (error) {
    console.error("✗ Error creating directories:", error);
  }
}

initDirectories();

// Store latest HR data per member (in-memory cache)
const memberData = new Map();

// Helper: Get today's date string
function getTodayString() {
  const now = new Date();
  return now.toISOString().split("T")[0]; // YYYY-MM-DD
}

// Helper: Get file path for heart rate data
function getHRFilePath(memberId, date = null) {
  const dateStr = date || getTodayString();
  return path.join(HR_DIR, `${memberId}_${dateStr}.json`);
}

// Helper: Get file path for workout events
function getWorkoutFilePath(memberId, date = null) {
  const dateStr = date || getTodayString();
  return path.join(WORKOUT_DIR, `${memberId}_${dateStr}.json`);
}

// Helper: Append data to JSON file
async function appendToJSONFile(filePath, data) {
  try {
    let existingData = [];

    // Read existing data if file exists
    try {
      const fileContent = await fs.readFile(filePath, "utf8");
      existingData = JSON.parse(fileContent);
    } catch (error) {
      // File doesn't exist or empty, start with empty array
    }

    // Append new data
    existingData.push(data);

    // Write back to file
    await fs.writeFile(filePath, JSON.stringify(existingData, null, 2));

    return true;
  } catch (error) {
    console.error("✗ Error writing to file:", error);
    return false;
  }
}

// Helper: Save latest HR to cache
async function saveLatestHRCache(data) {
  try {
    const cachePath = path.join(CACHE_DIR, "latest_hr.json");

    // Read existing cache
    let cache = {};
    try {
      const cacheContent = await fs.readFile(cachePath, "utf8");
      cache = JSON.parse(cacheContent);
    } catch (error) {
      // Cache doesn't exist
    }

    // Update cache for this member
    cache[data.memberId] = {
      bpm: data.bpm,
      ts: data.ts,
      lastUpdate: Date.now(),
    };

    // Write cache
    await fs.writeFile(cachePath, JSON.stringify(cache, null, 2));
  } catch (error) {
    console.error("✗ Error saving cache:", error);
  }
}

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

    // Save to file
    const hrData = {
      memberId,
      bpm,
      timestamp: new Date(ts * 1000).toISOString(),
      ts,
    };

    const filePath = getHRFilePath(memberId);
    await appendToJSONFile(filePath, hrData);

    // Save to cache
    await saveLatestHRCache(data);

    // Broadcast to all connected web clients
    io.emit("hr", data);

    console.log(
      `📊 HR Update: ${memberId} = ${bpm} BPM (saved to ${path.basename(filePath)})`,
    );
  } catch (error) {
    console.error("✗ Error processing MQTT message:", error);
  }
});

mqttClient.on("error", (error) => {
  console.error("✗ MQTT Error:", error);
});

// Socket.IO connection
io.on("connection", async (socket) => {
  console.log("🔌 Web client connected:", socket.id);

  // Send current data from memory
  memberData.forEach((data) => {
    socket.emit("hr", data);
  });

  // If no data in memory, try to load from cache
  if (memberData.size === 0) {
    try {
      const cachePath = path.join(CACHE_DIR, "latest_hr.json");
      const cacheContent = await fs.readFile(cachePath, "utf8");
      const cache = JSON.parse(cacheContent);

      Object.entries(cache).forEach(([memberId, data]) => {
        socket.emit("hr", {
          memberId,
          bpm: data.bpm,
          ts: data.ts,
        });
      });
    } catch (error) {
      // No cache available
    }
  }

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
      timestamp: new Date(ts || Date.now()).toISOString(),
      ts: ts || Date.now(),
      receivedAt: new Date().toISOString(),
    };

    // Save to file
    const filePath = getWorkoutFilePath(memberId);
    await appendToJSONFile(filePath, event);

    console.log(
      `🏋️ Workout Event saved to ${path.basename(filePath)}:`,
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

// Get heart rate history from file
app.get("/api/history/:memberId", async (req, res) => {
  try {
    const { memberId } = req.params;
    const { date } = req.query;

    const filePath = getHRFilePath(memberId, date);

    try {
      const fileContent = await fs.readFile(filePath, "utf8");
      const data = JSON.parse(fileContent);

      res.json({
        memberId,
        date: date || getTodayString(),
        count: data.length,
        data,
      });
    } catch (error) {
      res.json({
        memberId,
        date: date || getTodayString(),
        count: 0,
        data: [],
        message: "No data found for this date",
      });
    }
  } catch (error) {
    console.error("✗ Error reading history:", error);
    res.status(500).json({ error: "Internal server error" });
  }
});

// Get workout events from file
app.get("/api/workouts/:memberId", async (req, res) => {
  try {
    const { memberId } = req.params;
    const { date } = req.query;

    const filePath = getWorkoutFilePath(memberId, date);

    try {
      const fileContent = await fs.readFile(filePath, "utf8");
      const data = JSON.parse(fileContent);

      res.json({
        memberId,
        date: date || getTodayString(),
        count: data.length,
        data,
      });
    } catch (error) {
      res.json({
        memberId,
        date: date || getTodayString(),
        count: 0,
        data: [],
        message: "No workouts found for this date",
      });
    }
  } catch (error) {
    console.error("✗ Error reading workouts:", error);
    res.status(500).json({ error: "Internal server error" });
  }
});

// Get statistics from today's file
app.get("/api/stats/:memberId", async (req, res) => {
  try {
    const { memberId } = req.params;
    const filePath = getHRFilePath(memberId);

    try {
      const fileContent = await fs.readFile(filePath, "utf8");
      const data = JSON.parse(fileContent);

      if (data.length === 0) {
        return res.json({
          memberId,
          date: getTodayString(),
          stats: null,
          message: "No data available",
        });
      }

      const bpmValues = data.map((d) => d.bpm);
      const avgBpm = Math.round(
        bpmValues.reduce((a, b) => a + b, 0) / bpmValues.length,
      );
      const maxBpm = Math.max(...bpmValues);
      const minBpm = Math.min(...bpmValues);

      res.json({
        memberId,
        date: getTodayString(),
        stats: {
          avg_bpm: avgBpm,
          max_bpm: maxBpm,
          min_bpm: minBpm,
          total_readings: data.length,
        },
      });
    } catch (error) {
      res.json({
        memberId,
        date: getTodayString(),
        stats: null,
        message: "No data found",
      });
    }
  } catch (error) {
    console.error("✗ Error calculating stats:", error);
    res.status(500).json({ error: "Internal server error" });
  }
});

// List available dates for a member
app.get("/api/dates/:memberId", async (req, res) => {
  try {
    const { memberId } = req.params;

    const files = await fs.readdir(HR_DIR);
    const memberFiles = files.filter(
      (f) => f.startsWith(`${memberId}_`) && f.endsWith(".json"),
    );
    const dates = memberFiles.map((f) =>
      f.replace(`${memberId}_`, "").replace(".json", ""),
    );

    res.json({
      memberId,
      dates: dates.sort().reverse(),
    });
  } catch (error) {
    console.error("✗ Error listing dates:", error);
    res.status(500).json({ error: "Internal server error" });
  }
});

// Export data as CSV
app.get("/api/export/:memberId", async (req, res) => {
  try {
    const { memberId } = req.params;
    const { date, type = "hr" } = req.query;

    const filePath =
      type === "hr"
        ? getHRFilePath(memberId, date)
        : getWorkoutFilePath(memberId, date);

    const fileContent = await fs.readFile(filePath, "utf8");
    const data = JSON.parse(fileContent);

    // Convert to CSV
    let csv = "";
    if (type === "hr") {
      csv = "Timestamp,BPM\n";
      data.forEach((d) => {
        csv += `${d.timestamp},${d.bpm}\n`;
      });
    } else {
      csv = "Timestamp,Exercise,Set,Reps,Heart Rate\n";
      data.forEach((d) => {
        csv += `${d.timestamp},${d.exercise},${d.set},${d.reps},${d.hr || ""}\n`;
      });
    }

    res.setHeader("Content-Type", "text/csv");
    res.setHeader(
      "Content-Disposition",
      `attachment; filename="${memberId}_${date || getTodayString()}_${type}.csv"`,
    );
    res.send(csv);
  } catch (error) {
    console.error("✗ Error exporting data:", error);
    res.status(500).json({ error: "Export failed" });
  }
});

// Health check endpoint
app.get("/health", (req, res) => {
  res.json({
    status: "ok",
    mqtt: mqttClient.connected ? "connected" : "disconnected",
    storage: "file-based",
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

server.listen(PORT, () => {
  console.log(`🚀 API Server running on port ${PORT}`);
  console.log(`   Health check: http://localhost:${PORT}/health`);
  console.log(`   Storage: File-based (${DATA_DIR})`);
  console.log(`   Socket.IO: http://localhost:${PORT}`);
});
```

### 2. Update Dockerfile (api/Dockerfile)

```dockerfile
FROM node:18-alpine

WORKDIR /app

COPY package*.json ./
RUN npm install

COPY . .

# Create data directory
RUN mkdir -p /app/data/heart_rate /app/data/workout_events /app/data/cache

# Volume for persistent data
VOLUME ["/app/data"]

EXPOSE 3001

CMD ["node", "index.js"]
```

### 3. Update docker-compose.yml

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

  api:
    build: ./api
    container_name: gym-api
    ports:
      - "3001:3001"
    environment:
      - MQTT_BROKER=mqtt://mqtt:1883
      - PORT=3001
    volumes:
      - ./data:/app/data # Mount data directory to host
    depends_on:
      - mqtt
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

networks:
  gym-network:
    driver: bridge
```

## 📊 File Format Examples

### Heart Rate Data (u1_2024-03-06.json)

```json
[
  {
    "memberId": "u1",
    "bpm": 72,
    "timestamp": "2024-03-06T10:00:00.000Z",
    "ts": 1709719200
  },
  {
    "memberId": "u1",
    "bpm": 75,
    "timestamp": "2024-03-06T10:00:01.000Z",
    "ts": 1709719201
  }
]
```

### Workout Events (u1_2024-03-06.json)

```json
[
  {
    "memberId": "u1",
    "exercise": "Bench Press",
    "set": 1,
    "reps": 10,
    "hr": 120,
    "timestamp": "2024-03-06T10:05:00.000Z",
    "ts": 1709719500,
    "receivedAt": "2024-03-06T10:05:00.123Z"
  }
]
```

### Cache (latest_hr.json)

```json
{
  "u1": {
    "bpm": 75,
    "ts": 1709719201,
    "lastUpdate": 1709719201000
  },
  "u2": {
    "bpm": 82,
    "ts": 1709719205,
    "lastUpdate": 1709719205000
  }
}
```

## 🎯 Benefits

✅ **No Database Required** - Simple file storage
✅ **Easy Backup** - Just copy data folder
✅ **Human Readable** - JSON format
✅ **Version Control** - Can commit to git (small files)
✅ **Easy Export** - CSV export built-in
✅ **Low Resource** - No database overhead

## ⚠️ Limitations

❌ **Not for High Scale** - Slow untuk banyak data
❌ **No Concurrent Writes** - File locking issues
❌ **No Complex Queries** - Must read entire file
❌ **Manual Cleanup** - Old files must be deleted manually

## 📈 When to Upgrade

Upgrade ke database when:

- More than 10 members
- More than 1000 data points per day
- Need complex queries
- Need real-time analytics
- Multiple API instances

## 🔧 Maintenance

### Cleanup Old Files

```bash
# Delete files older than 30 days
find ./data/heart_rate -name "*.json" -mtime +30 -delete
find ./data/workout_events -name "*.json" -mtime +30 -delete
```

### Backup

```bash
# Backup all data
tar -czf backup_$(date +%Y%m%d).tar.gz data/
```

### Restore

```bash
# Restore from backup
tar -xzf backup_20240306.tar.gz
```
