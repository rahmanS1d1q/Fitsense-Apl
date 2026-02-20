const express = require("express");
const http = require("http");
const { Server } = require("socket.io");
const mqtt = require("mqtt");
const cors = require("cors");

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

// Store latest HR data per member
const memberData = new Map();

// Connect to MQTT broker
console.log(`🔗 Connecting to MQTT broker: ${MQTT_BROKER}`);
const mqttClient = mqtt.connect(MQTT_BROKER);

mqttClient.on("connect", () => {
  console.log("✓ Connected to MQTT broker");

  // Subscribe to all member heart rate topics
  mqttClient.subscribe("gym/+/hr", (err) => {
    if (err) {
      console.error("✗ Failed to subscribe to MQTT topics:", err);
    } else {
      console.log("✓ Subscribed to gym/+/hr");
    }
  });
});

mqttClient.on("message", (topic, message) => {
  try {
    const data = JSON.parse(message.toString());
    const { memberId, bpm, ts } = data;

    // Store latest data
    memberData.set(memberId, {
      memberId,
      bpm,
      ts,
      lastUpdate: Date.now(),
    });

    // Broadcast to all connected web clients
    io.emit("hr", data);

    console.log(`📊 HR Update: ${memberId} = ${bpm} BPM`);
  } catch (error) {
    console.error("✗ Error parsing MQTT message:", error);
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
app.post("/api/event", (req, res) => {
  try {
    const { memberId, exercise, set, reps, hr, ts } = req.body;

    // Validasi input
    if (!memberId || !exercise) {
      return res.status(400).json({
        error: "memberId and exercise are required",
      });
    }

    // Validasi set dan reps harus integer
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

    // Log event (dalam production, simpan ke database)
    console.log("🏋️ Workout Event:", JSON.stringify(event, null, 2));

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

// Health check endpoint
app.get("/health", (req, res) => {
  res.json({
    status: "ok",
    mqtt: mqttClient.connected ? "connected" : "disconnected",
    activeMembers: memberData.size,
  });
});

// Cleanup stale data (offline detection)
setInterval(() => {
  const now = Date.now();
  const OFFLINE_THRESHOLD = 5000; // 5 seconds

  memberData.forEach((data, memberId) => {
    if (now - data.lastUpdate > OFFLINE_THRESHOLD) {
      // Emit offline status
      io.emit("hr", {
        memberId,
        bpm: 0,
        ts: Math.floor(now / 1000),
        status: "offline",
      });

      // Remove from active members
      memberData.delete(memberId);
      console.log(`⚠ Member ${memberId} went offline`);
    }
  });
}, 2000);

server.listen(PORT, () => {
  console.log(`🚀 API Server running on port ${PORT}`);
  console.log(`   Health check: http://localhost:${PORT}/health`);
  console.log(`   Socket.IO: http://localhost:${PORT}`);
});
