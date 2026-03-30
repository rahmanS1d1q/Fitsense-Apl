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

    // Flush writes (batch every 1 second)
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
        |> limit(n: 100)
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

// Get statistics
app.get("/api/stats/:memberId", async (req, res) => {
  try {
    const { memberId } = req.params;
    const { hours = 24 } = req.query;

    const query = `
      from(bucket: "${INFLUXDB_BUCKET}")
        |> range(start: -${hours}h)
        |> filter(fn: (r) => r["_measurement"] == "heart_rate")
        |> filter(fn: (r) => r["memberId"] == "${memberId}")
        |> filter(fn: (r) => r["_field"] == "bpm")
    `;

    const bpmValues = [];

    await queryApi.queryRows(query, {
      next(row, tableMeta) {
        const o = tableMeta.toObject(row);
        bpmValues.push(o._value);
      },
      error(error) {
        console.error("Query error:", error);
        res.status(500).json({ error: "Query failed" });
      },
      complete() {
        if (bpmValues.length === 0) {
          return res.json({
            memberId,
            hours,
            stats: null,
            message: "No data available",
          });
        }

        const avg = Math.round(
          bpmValues.reduce((a, b) => a + b, 0) / bpmValues.length,
        );
        const max = Math.max(...bpmValues);
        const min = Math.min(...bpmValues);

        res.json({
          memberId,
          hours,
          stats: {
            avg_bpm: avg,
            max_bpm: max,
            min_bpm: min,
            total_readings: bpmValues.length,
          },
        });
      },
    });
  } catch (error) {
    console.error("✗ Error calculating stats:", error);
    res.status(500).json({ error: "Internal server error" });
  }
});

// Health check endpoint
app.get("/health", (req, res) => {
  res.json({
    status: "ok",
    mqtt: mqttClient.connected ? "connected" : "disconnected",
    influxdb: "connected",
    influxdb_url: INFLUXDB_URL,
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
  try {
    await writeApi.close();
  } catch (error) {
    console.error("Error closing InfluxDB write API:", error);
  }
  server.close(() => {
    console.log("HTTP server closed");
  });
});

server.listen(PORT, () => {
  console.log(`🚀 API Server running on port ${PORT}`);
  console.log(`   Health check: http://localhost:${PORT}/health`);
  console.log(`   Socket.IO: http://localhost:${PORT}`);
  console.log(`   InfluxDB: ${INFLUXDB_URL}`);
  console.log(`   InfluxDB Dashboard: http://localhost:8086`);
});
