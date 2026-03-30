# Database Implementation - PostgreSQL + TimescaleDB

## 🐘 PostgreSQL + TimescaleDB Alternative

Jika Anda lebih familiar dengan SQL dan ingin relational database.

## 🚀 Quick Start

### 1. docker-compose.yml with PostgreSQL

```yaml
version: "3.8"

services:
  mqtt:
    image: eclipse-mosquitto:2
    container_name: gym-mqtt
    ports:
      - "1883:1883"
    volumes:
      - ./mosquitto.conf:/mosquitto/config/mosquitto.conf
    networks:
      - gym-network

  postgres:
    image: timescale/timescaledb:latest-pg15
    container_name: gym-postgres
    ports:
      - "5432:5432"
    environment:
      - POSTGRES_DB=gym_hr
      - POSTGRES_USER=gym_admin
      - POSTGRES_PASSWORD=gym_password
    volumes:
      - postgres-data:/var/lib/postgresql/data
      - ./init.sql:/docker-entrypoint-initdb.d/init.sql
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
      - DATABASE_URL=postgresql://gym_admin:gym_password@postgres:5432/gym_hr
    depends_on:
      - mqtt
      - postgres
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
  postgres-data:

networks:
  gym-network:
    driver: bridge
```

### 2. Database Schema (init.sql)

```sql
-- Enable TimescaleDB extension
CREATE EXTENSION IF NOT EXISTS timescaledb;

-- Members table
CREATE TABLE members (
    id SERIAL PRIMARY KEY,
    member_id VARCHAR(50) UNIQUE NOT NULL,
    name VARCHAR(100),
    email VARCHAR(100),
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Heart rate data table (hypertable)
CREATE TABLE heart_rate_data (
    time TIMESTAMPTZ NOT NULL,
    member_id VARCHAR(50) NOT NULL,
    bpm INTEGER NOT NULL,
    sensor_id VARCHAR(50),
    quality VARCHAR(20),
    FOREIGN KEY (member_id) REFERENCES members(member_id)
);

-- Convert to hypertable (TimescaleDB)
SELECT create_hypertable('heart_rate_data', 'time');

-- Create index for faster queries
CREATE INDEX idx_heart_rate_member_time ON heart_rate_data (member_id, time DESC);

-- Workout events table
CREATE TABLE workout_events (
    id SERIAL PRIMARY KEY,
    time TIMESTAMPTZ NOT NULL,
    member_id VARCHAR(50) NOT NULL,
    exercise VARCHAR(100) NOT NULL,
    set_number INTEGER,
    reps INTEGER,
    heart_rate INTEGER,
    duration_seconds INTEGER,
    notes TEXT,
    FOREIGN KEY (member_id) REFERENCES members(member_id)
);

-- Create index
CREATE INDEX idx_workout_events_member_time ON workout_events (member_id, time DESC);

-- Insert default member
INSERT INTO members (member_id, name, email)
VALUES ('u1', 'User 1', 'user1@gym.com')
ON CONFLICT (member_id) DO NOTHING;

-- Create continuous aggregate for hourly averages
CREATE MATERIALIZED VIEW heart_rate_hourly
WITH (timescaledb.continuous) AS
SELECT
    time_bucket('1 hour', time) AS bucket,
    member_id,
    AVG(bpm) as avg_bpm,
    MAX(bpm) as max_bpm,
    MIN(bpm) as min_bpm,
    COUNT(*) as data_points
FROM heart_rate_data
GROUP BY bucket, member_id;

-- Refresh policy (auto-update every hour)
SELECT add_continuous_aggregate_policy('heart_rate_hourly',
    start_offset => INTERVAL '3 hours',
    end_offset => INTERVAL '1 hour',
    schedule_interval => INTERVAL '1 hour');

-- Retention policy (auto-delete data older than 90 days)
SELECT add_retention_policy('heart_rate_data', INTERVAL '90 days');
```

### 3. API Server with PostgreSQL (api/index.js)

```javascript
const express = require("express");
const http = require("http");
const { Server } = require("socket.io");
const mqtt = require("mqtt");
const cors = require("cors");
const { Pool } = require("pg");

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
const DATABASE_URL =
  process.env.DATABASE_URL ||
  "postgresql://gym_admin:gym_password@postgres:5432/gym_hr";

// PostgreSQL connection pool
const pool = new Pool({
  connectionString: DATABASE_URL,
});

// Test database connection
pool.query("SELECT NOW()", (err, res) => {
  if (err) {
    console.error("✗ Database connection error:", err);
  } else {
    console.log("✓ Connected to PostgreSQL database");
  }
});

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

    // Save to PostgreSQL
    const query = `
      INSERT INTO heart_rate_data (time, member_id, bpm)
      VALUES (to_timestamp($1), $2, $3)
    `;

    await pool.query(query, [ts, memberId, bpm]);

    // Broadcast to all connected web clients
    io.emit("hr", data);

    console.log(`📊 HR Update: ${memberId} = ${bpm} BPM (saved to PostgreSQL)`);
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

    // Save to PostgreSQL
    const query = `
      INSERT INTO workout_events (time, member_id, exercise, set_number, reps, heart_rate)
      VALUES (to_timestamp($1 / 1000), $2, $3, $4, $5, $6)
      RETURNING id
    `;

    const result = await pool.query(query, [
      event.ts,
      event.memberId,
      event.exercise,
      event.set,
      event.reps,
      event.hr,
    ]);

    event.id = result.rows[0].id;

    console.log(
      "🏋️ Workout Event saved to PostgreSQL:",
      JSON.stringify(event, null, 2),
    );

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
      SELECT 
        time,
        bpm
      FROM heart_rate_data
      WHERE member_id = $1
        AND time > NOW() - INTERVAL '${hours} hours'
      ORDER BY time ASC
    `;

    const result = await pool.query(query, [memberId]);

    res.json({
      memberId,
      hours,
      count: result.rows.length,
      data: result.rows,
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
      SELECT 
        id,
        time,
        exercise,
        set_number as set,
        reps,
        heart_rate as hr
      FROM workout_events
      WHERE member_id = $1
        AND time > NOW() - INTERVAL '${days} days'
      ORDER BY time DESC
      LIMIT 100
    `;

    const result = await pool.query(query, [memberId]);

    res.json({
      memberId,
      days,
      count: result.rows.length,
      data: result.rows,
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

    const query = `
      SELECT 
        AVG(bpm) as avg_bpm,
        MAX(bpm) as max_bpm,
        MIN(bpm) as min_bpm,
        COUNT(*) as total_readings
      FROM heart_rate_data
      WHERE member_id = $1
        AND time > NOW() - INTERVAL '24 hours'
    `;

    const result = await pool.query(query, [memberId]);

    res.json({
      memberId,
      period: "24 hours",
      stats: result.rows[0],
    });
  } catch (error) {
    console.error("✗ Error querying stats:", error);
    res.status(500).json({ error: "Internal server error" });
  }
});

// Health check endpoint
app.get("/health", (req, res) => {
  res.json({
    status: "ok",
    mqtt: mqttClient.connected ? "connected" : "disconnected",
    database: "connected",
    activeMembers: memberData.size,
  });
});

// Cleanup stale data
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
  console.log(`   Database: PostgreSQL + TimescaleDB`);
});
```

### 4. Update package.json

```json
{
  "name": "gym-hr-api",
  "version": "2.0.0",
  "description": "Gym Heart Rate Monitoring API with PostgreSQL",
  "main": "index.js",
  "scripts": {
    "start": "node index.js"
  },
  "dependencies": {
    "express": "^4.18.2",
    "socket.io": "^4.6.1",
    "mqtt": "^5.3.5",
    "cors": "^2.8.5",
    "pg": "^8.11.3"
  }
}
```

## 📊 Useful SQL Queries

### Get average BPM per hour

```sql
SELECT
    time_bucket('1 hour', time) AS hour,
    AVG(bpm) as avg_bpm,
    MAX(bpm) as max_bpm,
    MIN(bpm) as min_bpm
FROM heart_rate_data
WHERE member_id = 'u1'
    AND time > NOW() - INTERVAL '24 hours'
GROUP BY hour
ORDER BY hour;
```

### Get workout summary

```sql
SELECT
    exercise,
    COUNT(*) as total_sets,
    SUM(reps) as total_reps,
    AVG(heart_rate) as avg_hr
FROM workout_events
WHERE member_id = 'u1'
    AND time > NOW() - INTERVAL '7 days'
GROUP BY exercise
ORDER BY total_sets DESC;
```

### Get heart rate zones

```sql
SELECT
    CASE
        WHEN bpm < 100 THEN 'Rest'
        WHEN bpm BETWEEN 100 AND 120 THEN 'Light'
        WHEN bpm BETWEEN 121 AND 140 THEN 'Moderate'
        WHEN bpm BETWEEN 141 AND 160 THEN 'Hard'
        ELSE 'Maximum'
    END as zone,
    COUNT(*) as count,
    ROUND(COUNT(*) * 100.0 / SUM(COUNT(*)) OVER (), 2) as percentage
FROM heart_rate_data
WHERE member_id = 'u1'
    AND time > NOW() - INTERVAL '1 hour'
GROUP BY zone
ORDER BY
    CASE zone
        WHEN 'Rest' THEN 1
        WHEN 'Light' THEN 2
        WHEN 'Moderate' THEN 3
        WHEN 'Hard' THEN 4
        WHEN 'Maximum' THEN 5
    END;
```

## 🎯 Benefits

1. **SQL Familiar**: Easy untuk developer yang sudah kenal SQL
2. **ACID Compliance**: Data consistency guaranteed
3. **Relational Data**: Easy join dengan member info, workout plans, etc
4. **TimescaleDB**: Optimized untuk time-series data
5. **Mature Ecosystem**: Banyak tools & libraries

## 📈 Performance Tips

1. Use connection pooling
2. Create proper indexes
3. Use continuous aggregates
4. Setup retention policies
5. Regular VACUUM and ANALYZE
