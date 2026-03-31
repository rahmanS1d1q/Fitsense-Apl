const express = require("express");
const http = require("http");
const { Server } = require("socket.io");
const mqtt = require("mqtt");
const cors = require("cors");
const { InfluxDB, Point } = require("@influxdata/influxdb-client");

const app = express();
const server = http.createServer(app);
const io = new Server(server, {
  cors: { origin: "*", methods: ["GET", "POST"] },
});

app.use(cors());
app.use(express.json());

const PORT = process.env.PORT || 3001;
const MQTT_BROKER = process.env.MQTT_BROKER || "mqtt://mqtt:1883";
const MOBILE_API_KEY = process.env.MOBILE_API_KEY || "fitsense-mobile-2024";

// InfluxDB
const INFLUXDB_URL = process.env.INFLUXDB_URL || "http://influxdb:8086";
const INFLUXDB_TOKEN =
  process.env.INFLUXDB_TOKEN || "my-super-secret-auth-token";
const INFLUXDB_ORG = process.env.INFLUXDB_ORG || "gym";
const INFLUXDB_BUCKET = process.env.INFLUXDB_BUCKET || "heart_rate";

const influxDB = new InfluxDB({ url: INFLUXDB_URL, token: INFLUXDB_TOKEN });
const writeApi = influxDB.getWriteApi(INFLUXDB_ORG, INFLUXDB_BUCKET);
const queryApi = influxDB.getQueryApi(INFLUXDB_ORG);
writeApi.useDefaultTags({ location: "gym" });

// In-memory state
const memberData = new Map();

// ─────────────────────────────────────────────
// Helper: save HR point to InfluxDB + broadcast
// ─────────────────────────────────────────────
async function processHRData(data, source = "unknown") {
  const { memberId, bpm, ts } = data;

  memberData.set(memberId, { memberId, bpm, ts, lastUpdate: Date.now() });

  const point = new Point("heart_rate")
    .tag("memberId", memberId)
    .tag("source", source)
    .intField("bpm", bpm)
    .timestamp(new Date(ts * 1000));

  writeApi.writePoint(point);
  await writeApi.flush();

  io.emit("hr", { memberId, bpm, ts, source });
  console.log(`📊 HR [${source}] ${memberId} = ${bpm} BPM`);
}

// ─────────────────────────────────────────────
// Middleware: validate mobile API key
// ─────────────────────────────────────────────
function mobileAuth(req, res, next) {
  const key = req.headers["x-api-key"];
  if (!key || key !== MOBILE_API_KEY) {
    return res.status(401).json({ error: "Invalid or missing API key" });
  }
  next();
}

// ─────────────────────────────────────────────
// MQTT (existing BLE gateway flow)
// ─────────────────────────────────────────────
console.log(`🔗 Connecting to MQTT broker: ${MQTT_BROKER}`);
const mqttClient = mqtt.connect(MQTT_BROKER);

mqttClient.on("connect", () => {
  console.log("✓ Connected to MQTT broker");
  mqttClient.subscribe("gym/+/hr", (err) => {
    if (!err) console.log("✓ Subscribed to gym/+/hr");
  });
});

mqttClient.on("message", async (topic, message) => {
  try {
    const data = JSON.parse(message.toString());
    await processHRData(data, "ble-gateway");
  } catch (e) {
    console.error("✗ MQTT parse error:", e.message);
  }
});

mqttClient.on("error", (e) => console.error("✗ MQTT Error:", e.message));

// ─────────────────────────────────────────────
// Socket.IO
// ─────────────────────────────────────────────
io.on("connection", (socket) => {
  console.log("🔌 Web client connected:", socket.id);
  memberData.forEach((data) => socket.emit("hr", data));
  socket.on("disconnect", () =>
    console.log("🔌 Web client disconnected:", socket.id),
  );
});

// ─────────────────────────────────────────────
// MOBILE ENDPOINTS
// ─────────────────────────────────────────────

/**
 * POST /api/mobile/hr
 * Terima satu data HR dari mobile app (real-time)
 *
 * Headers: X-API-Key: fitsense-mobile-2024
 * Body: { memberId, bpm, ts, deviceId?, source? }
 */
app.post("/api/mobile/hr", mobileAuth, async (req, res) => {
  try {
    const { memberId, bpm, ts, deviceId } = req.body;

    if (!memberId || bpm === undefined) {
      return res.status(400).json({ error: "memberId and bpm are required" });
    }
    if (!Number.isInteger(bpm) || bpm < 0 || bpm > 300) {
      return res
        .status(400)
        .json({ error: "bpm must be an integer between 0-300" });
    }

    const payload = {
      memberId,
      bpm,
      ts: ts || Math.floor(Date.now() / 1000),
      deviceId: deviceId || "mobile-unknown",
    };

    await processHRData(payload, "mobile");

    res.json({ success: true, received: { memberId, bpm, ts: payload.ts } });
  } catch (e) {
    console.error("✗ /api/mobile/hr error:", e.message);
    res.status(500).json({ error: "Internal server error" });
  }
});

/**
 * POST /api/mobile/batch
 * Terima batch data HR (untuk offline sync)
 *
 * Body: { memberId, deviceId?, data: [{ bpm, ts }, ...] }
 */
app.post("/api/mobile/batch", mobileAuth, async (req, res) => {
  try {
    const { memberId, deviceId, data } = req.body;

    if (!memberId || !Array.isArray(data) || data.length === 0) {
      return res
        .status(400)
        .json({ error: "memberId and data[] are required" });
    }
    if (data.length > 1000) {
      return res.status(400).json({ error: "Max 1000 data points per batch" });
    }

    let saved = 0;
    for (const item of data) {
      if (!Number.isInteger(item.bpm) || item.bpm < 0 || item.bpm > 300)
        continue;

      const point = new Point("heart_rate")
        .tag("memberId", memberId)
        .tag("source", "mobile-batch")
        .tag("deviceId", deviceId || "unknown")
        .intField("bpm", item.bpm)
        .timestamp(new Date(item.ts * 1000));

      writeApi.writePoint(point);
      saved++;
    }

    await writeApi.flush();

    // Broadcast latest BPM dari batch
    const latest = data[data.length - 1];
    if (latest) {
      io.emit("hr", {
        memberId,
        bpm: latest.bpm,
        ts: latest.ts,
        source: "mobile-batch",
      });
    }

    console.log(
      `📦 Batch [mobile] ${memberId}: ${saved}/${data.length} points saved`,
    );
    res.json({ success: true, saved, total: data.length });
  } catch (e) {
    console.error("✗ /api/mobile/batch error:", e.message);
    res.status(500).json({ error: "Internal server error" });
  }
});

/**
 * GET /api/mobile/status/:memberId
 * Cek status monitoring member
 */
app.get("/api/mobile/status/:memberId", mobileAuth, (req, res) => {
  const { memberId } = req.params;
  const data = memberData.get(memberId);

  if (!data) {
    return res.json({ memberId, isMonitoring: false, lastBpm: null });
  }

  const isOnline = Date.now() - data.lastUpdate < 5000;
  res.json({
    memberId,
    isMonitoring: isOnline,
    lastBpm: data.bpm,
    lastUpdate: new Date(data.lastUpdate).toISOString(),
  });
});

/**
 * GET /api/mobile/info
 * Info koneksi untuk mobile app (server IP, API key hint, dll)
 */
app.get("/api/mobile/info", (req, res) => {
  res.json({
    server: "FitSense HR Monitor",
    version: "2.0.0",
    endpoints: {
      singleHR: "POST /api/mobile/hr",
      batchHR: "POST /api/mobile/batch",
      status: "GET /api/mobile/status/:memberId",
    },
    auth: "X-API-Key header required",
    mqttTopic: "gym/{memberId}/hr",
    mqttPort: 1883,
  });
});

// ─────────────────────────────────────────────
// EXISTING ENDPOINTS (workout events, history, stats)
// ─────────────────────────────────────────────

app.post("/api/event", async (req, res) => {
  try {
    const { memberId, exercise, set, reps, hr, ts } = req.body;

    if (!memberId || !exercise) {
      return res
        .status(400)
        .json({ error: "memberId and exercise are required" });
    }
    if (set !== undefined && !Number.isInteger(set)) {
      return res.status(400).json({ error: "set must be an integer" });
    }
    if (reps !== undefined && !Number.isInteger(reps)) {
      return res.status(400).json({ error: "reps must be an integer" });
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

    const point = new Point("workout_event")
      .tag("memberId", memberId)
      .tag("exercise", exercise)
      .intField("set", event.set)
      .intField("reps", event.reps)
      .intField("hr", event.hr || 0)
      .timestamp(new Date(event.ts));

    writeApi.writePoint(point);
    await writeApi.flush();

    console.log("🏋️ Workout Event:", JSON.stringify(event));
    io.emit("workout-event", event);
    res.json({ success: true, event });
  } catch (e) {
    console.error("✗ /api/event error:", e.message);
    res.status(500).json({ error: "Internal server error" });
  }
});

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
      next(row, meta) {
        const o = meta.toObject(row);
        data.push({ time: o._time, bpm: o._value, source: o.source });
      },
      error(e) {
        res.status(500).json({ error: "Query failed" });
      },
      complete() {
        res.json({ memberId, hours, count: data.length, data });
      },
    });
  } catch (e) {
    res.status(500).json({ error: "Internal server error" });
  }
});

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
      next(row, meta) {
        const o = meta.toObject(row);
        data.push({
          time: o._time,
          exercise: o.exercise,
          set: o.set,
          reps: o.reps,
          hr: o.hr,
        });
      },
      error(e) {
        res.status(500).json({ error: "Query failed" });
      },
      complete() {
        res.json({ memberId, days, count: data.length, data });
      },
    });
  } catch (e) {
    res.status(500).json({ error: "Internal server error" });
  }
});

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
    const vals = [];
    await queryApi.queryRows(query, {
      next(row, meta) {
        vals.push(meta.toObject(row)._value);
      },
      error(e) {
        res.status(500).json({ error: "Query failed" });
      },
      complete() {
        if (!vals.length) return res.json({ memberId, hours, stats: null });
        res.json({
          memberId,
          hours,
          stats: {
            avg_bpm: Math.round(vals.reduce((a, b) => a + b, 0) / vals.length),
            max_bpm: Math.max(...vals),
            min_bpm: Math.min(...vals),
            total_readings: vals.length,
          },
        });
      },
    });
  } catch (e) {
    res.status(500).json({ error: "Internal server error" });
  }
});

app.get("/health", (req, res) => {
  res.json({
    status: "ok",
    mqtt: mqttClient.connected ? "connected" : "disconnected",
    influxdb: "connected",
    activeMembers: memberData.size,
    mobileEndpoints: {
      singleHR: "POST /api/mobile/hr",
      batchHR: "POST /api/mobile/batch",
      status: "GET /api/mobile/status/:memberId",
      info: "GET /api/mobile/info",
    },
  });
});

// ─────────────────────────────────────────────
// Offline detection
// ─────────────────────────────────────────────
setInterval(() => {
  const now = Date.now();
  memberData.forEach((data, memberId) => {
    if (now - data.lastUpdate > 5000) {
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

process.on("SIGTERM", async () => {
  await writeApi.close().catch(() => {});
  server.close();
});

server.listen(PORT, () => {
  console.log(`🚀 API Server running on port ${PORT}`);
  console.log(`   Health:          http://localhost:${PORT}/health`);
  console.log(`   Mobile info:     http://localhost:${PORT}/api/mobile/info`);
  console.log(`   Mobile API key:  ${MOBILE_API_KEY}`);
  console.log(`   InfluxDB:        ${INFLUXDB_URL}`);
});
