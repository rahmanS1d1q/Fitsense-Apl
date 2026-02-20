# Architecture Documentation

## System Overview

```
┌─────────────────────────────────────────────────────────────────┐
│                         WINDOWS HOST                             │
│                                                                   │
│  ┌──────────────────┐                                            │
│  │  Coospo BLE HR   │  Bluetooth Low Energy                      │
│  │  Sensor (H6)     │  Service: 180D                             │
│  │                  │  Characteristic: 2A37                      │
│  └────────┬─────────┘                                            │
│           │ BLE                                                   │
│           ▼                                                       │
│  ┌──────────────────┐                                            │
│  │ coospo_gateway   │  Python + Bleak                            │
│  │     .py          │  - Scan & connect to BLE                   │
│  │                  │  - Parse HR data                           │
│  │                  │  - Publish to MQTT                         │
│  └────────┬─────────┘                                            │
│           │ MQTT Publish                                         │
│           │ Topic: gym/u1/hr                                     │
│           │ Payload: {"memberId":"u1","bpm":84,"ts":1710000000} │
│           ▼                                                       │
│  ┌─────────────────────────────────────────────────────────┐    │
│  │              DOCKER ENVIRONMENT                          │    │
│  │                                                           │    │
│  │  ┌─────────────────────────────────────────────────┐    │    │
│  │  │  MQTT Broker (eclipse-mosquitto)                │    │    │
│  │  │  Port: 1883                                      │    │    │
│  │  │  - Receive messages from gateway                │    │    │
│  │  │  - Distribute to subscribers                    │    │    │
│  │  └──────────────────┬──────────────────────────────┘    │    │
│  │                     │ MQTT Subscribe                     │    │
│  │                     │ Topic: gym/+/hr                    │    │
│  │                     ▼                                     │    │
│  │  ┌─────────────────────────────────────────────────┐    │    │
│  │  │  API Server (Node.js + Express)                 │    │    │
│  │  │  Port: 3001                                      │    │    │
│  │  │                                                  │    │    │
│  │  │  Components:                                     │    │    │
│  │  │  - MQTT Client (subscribe to HR data)           │    │    │
│  │  │  - Socket.IO Server (WebSocket)                 │    │    │
│  │  │  - REST API (POST /api/event)                   │    │    │
│  │  │  - Event Logger                                  │    │    │
│  │  │  - Offline Detection (5s timeout)               │    │    │
│  │  └──────────────────┬──────────────────────────────┘    │    │
│  │                     │ Socket.IO / HTTP                   │    │
│  │                     │ Events: hr, workout-event          │    │
│  │                     ▼                                     │    │
│  │  ┌─────────────────────────────────────────────────┐    │    │
│  │  │  Web Frontend (Nginx + Static HTML)             │    │    │
│  │  │  Port: 8080                                      │    │    │
│  │  │                                                  │    │    │
│  │  │  Features:                                       │    │    │
│  │  │  - Real-time BPM display                        │    │    │
│  │  │  - Heart rate chart (Chart.js)                  │    │    │
│  │  │  - Online/Offline status                        │    │    │
│  │  │  - Workout event form                           │    │    │
│  │  │  - Event log (last 10 events)                   │    │    │
│  │  └─────────────────────────────────────────────────┘    │    │
│  │                                                           │    │
│  └───────────────────────────────────────────────────────────┘    │
│                                                                   │
└─────────────────────────────────────────────────────────────────┘
```

## Data Flow

### 1. Heart Rate Data Flow

```
Coospo Sensor
    │
    │ (BLE notification every ~1 second)
    │ Raw bytes: [flags, hr_value, ...]
    ▼
Python Gateway (coospo_gateway.py)
    │
    │ Parse BLE data
    │ Extract BPM value
    │ Create JSON payload
    ▼
MQTT Broker (port 1883)
    │
    │ Topic: gym/{memberId}/hr
    │ QoS: 0 (fire and forget)
    ▼
API Server (MQTT Client)
    │
    │ Subscribe to gym/+/hr
    │ Store latest data in memory
    │ Check for offline (>5s)
    ▼
Socket.IO Broadcast
    │
    │ Event: 'hr'
    │ Payload: {memberId, bpm, ts}
    ▼
Web Dashboard (Socket.IO Client)
    │
    │ Update BPM display
    │ Update chart
    │ Update status (online/offline)
    └─> User sees real-time BPM
```

### 2. Workout Event Flow

```
Web Dashboard (User Action)
    │
    │ User fills form:
    │ - Member ID
    │ - Exercise
    │ - Set, Reps
    │
    │ Click "Post Set" or "Rep +1"
    ▼
HTTP POST Request
    │
    │ POST /api/event
    │ Content-Type: application/json
    │ Body: {memberId, exercise, set, reps, hr, ts}
    ▼
API Server (Express)
    │
    │ Validate input:
    │ - Required fields
    │ - Data types (integers)
    │
    │ Add timestamp
    │ Log to console
    ▼
Socket.IO Broadcast
    │
    │ Event: 'workout-event'
    │ Payload: {memberId, exercise, set, reps, hr, ts, receivedAt}
    ▼
All Connected Clients
    │
    │ Update event log
    │ Show notification
    └─> User sees event in log
```

## Component Details

### 1. Coospo Gateway (Python)

**File:** `coospo_gateway.py`

**Dependencies:**

- `bleak` - BLE communication
- `paho-mqtt` - MQTT client

**Functions:**

- `find_coospo_device()` - Scan for BLE devices
- `parse_heart_rate()` - Parse BLE characteristic data
- `notification_handler()` - Handle BLE notifications
- `connect_and_monitor()` - Main loop

**Configuration:**

```python
MEMBER_ID = "u1"
MQTT_BROKER = "127.0.0.1"
MQTT_PORT = 1883
MQTT_TOPIC = f"gym/{MEMBER_ID}/hr"
HR_SERVICE_UUID = "0000180d-0000-1000-8000-00805f9b34fb"
HR_CHARACTERISTIC_UUID = "00002a37-0000-1000-8000-00805f9b34fb"
```

### 2. MQTT Broker (Mosquitto)

**Image:** `eclipse-mosquitto:2`

**Configuration:** `mosquitto.conf`

```
listener 1883
allow_anonymous true
persistence false
```

**Ports:**

- 1883 - MQTT protocol
- 9001 - WebSocket (not used)

**Topics:**

- `gym/{memberId}/hr` - Heart rate data
- Pattern: `gym/+/hr` - Subscribe to all members

### 3. API Server (Node.js)

**File:** `api/index.js`

**Dependencies:**

- `express` - HTTP server
- `socket.io` - WebSocket server
- `mqtt` - MQTT client
- `cors` - CORS middleware

**Endpoints:**

- `GET /health` - Health check
- `POST /api/event` - Submit workout event

**Socket.IO Events:**

- `connect` - Client connected
- `disconnect` - Client disconnected
- `hr` - Heart rate update (emit)
- `workout-event` - Workout event (emit)

**Background Tasks:**

- MQTT message handler
- Offline detection (every 2s)
- Data cleanup

**Data Storage:**

```javascript
memberData = Map {
  "u1" => {
    memberId: "u1",
    bpm: 84,
    ts: 1710000000,
    lastUpdate: 1710000000000
  }
}
```

### 4. Web Frontend (HTML + JavaScript)

**File:** `web/index.html`

**Libraries:**

- Socket.IO Client 4.6.1
- Chart.js 4.4.0

**Components:**

- BPM Display (large number)
- Status Badge (online/offline)
- Heart Rate Chart (line chart, 30 points)
- Workout Form (member, exercise, set, reps)
- Event Log (last 10 events)

**State Management:**

```javascript
{
  currentBPM: 0,
  currentMemberId: "u1",
  isOnline: false,
  lastUpdateTime: 0,
  hrHistory: []
}
```

## Network Architecture

### Docker Network

```
gym-network (bridge)
    │
    ├─ mqtt (container)
    │   └─ Internal: mqtt:1883
    │   └─ External: localhost:1883
    │
    ├─ api (container)
    │   └─ Internal: api:3001
    │   └─ External: localhost:3001
    │   └─ Connects to: mqtt:1883
    │
    └─ web (container)
        └─ Internal: web:80
        └─ External: localhost:8080
        └─ Connects to: localhost:3001 (from browser)
```

### Port Mapping

| Service      | Internal Port | External Port | Protocol       |
| ------------ | ------------- | ------------- | -------------- |
| MQTT Broker  | 1883          | 1883          | MQTT           |
| API Server   | 3001          | 3001          | HTTP/WebSocket |
| Web Frontend | 80            | 8080          | HTTP           |

### Communication Protocols

1. **BLE (Bluetooth Low Energy)**
   - Gateway ↔ Coospo Sensor
   - Protocol: GATT (Generic Attribute Profile)
   - Service: Heart Rate (0x180D)
   - Characteristic: Heart Rate Measurement (0x2A37)

2. **MQTT (Message Queuing Telemetry Transport)**
   - Gateway → MQTT Broker
   - MQTT Broker → API Server
   - Protocol: MQTT v3.1.1
   - QoS: 0 (at most once)

3. **WebSocket (Socket.IO)**
   - API Server ↔ Web Dashboard
   - Protocol: WebSocket over HTTP
   - Fallback: Long polling

4. **HTTP/REST**
   - Web Dashboard → API Server
   - Protocol: HTTP/1.1
   - Method: POST
   - Content-Type: application/json

## Security Considerations

### Current Implementation (Development)

- ✅ CORS: Allow all origins
- ✅ MQTT: Anonymous access
- ✅ No authentication
- ✅ No encryption
- ✅ No rate limiting

### Production Recommendations

1. **MQTT Security:**

   ```
   - Enable authentication (username/password)
   - Use TLS/SSL (port 8883)
   - Implement ACL (Access Control List)
   ```

2. **API Security:**

   ```
   - Add JWT authentication
   - Implement rate limiting
   - Use HTTPS
   - Validate all inputs
   - Sanitize outputs
   ```

3. **Web Security:**

   ```
   - Content Security Policy (CSP)
   - HTTPS only
   - Secure cookies
   - XSS protection
   ```

4. **Network Security:**
   ```
   - Firewall rules
   - VPN for remote access
   - Network segmentation
   ```

## Scalability

### Current Limitations

- Single MQTT broker (no clustering)
- In-memory data storage (no persistence)
- No load balancing
- No horizontal scaling

### Scaling Strategies

1. **Horizontal Scaling:**

   ```
   - Multiple API instances behind load balancer
   - Redis for shared state
   - MQTT broker clustering
   ```

2. **Vertical Scaling:**

   ```
   - Increase container resources
   - Optimize code performance
   - Database indexing
   ```

3. **Data Persistence:**
   ```
   - PostgreSQL for workout events
   - InfluxDB for time-series HR data
   - Redis for caching
   ```

## Monitoring & Observability

### Logs

- **Gateway:** Console output (stdout)
- **MQTT:** Docker logs
- **API:** Console output + Docker logs
- **Web:** Browser console

### Metrics (Future)

- Heart rate data points per second
- API request latency
- WebSocket connection count
- MQTT message throughput
- Error rates

### Health Checks

- API: `GET /health`
- MQTT: Connection status
- Web: Socket.IO connection status

## Deployment

### Development (Current)

```bash
docker-compose up -d
python coospo_gateway.py
```

### Production (Recommended)

```bash
# Use production docker-compose
docker-compose -f docker-compose.prod.yml up -d

# Use systemd for gateway
systemctl start coospo-gateway

# Use reverse proxy (nginx)
nginx -c /etc/nginx/nginx.conf
```

## Technology Stack

| Layer                | Technology        | Version |
| -------------------- | ----------------- | ------- |
| BLE Communication    | Bleak             | 0.21.1  |
| MQTT Client (Python) | paho-mqtt         | 1.6.1   |
| MQTT Broker          | Eclipse Mosquitto | 2.x     |
| API Runtime          | Node.js           | 18      |
| API Framework        | Express           | 4.18.2  |
| WebSocket            | Socket.IO         | 4.6.1   |
| MQTT Client (Node)   | MQTT.js           | 5.3.5   |
| Web Server           | Nginx             | Alpine  |
| Charting             | Chart.js          | 4.4.0   |
| Container            | Docker            | Latest  |
| Orchestration        | Docker Compose    | v3.8    |

## Future Enhancements

1. **Database Integration**
   - Store workout history
   - User profiles
   - Analytics

2. **Multi-Member Support**
   - Multiple sensors simultaneously
   - Member management
   - Leaderboards

3. **Advanced Analytics**
   - Heart rate zones
   - Workout intensity
   - Recovery metrics
   - Progress tracking

4. **Mobile App**
   - React Native
   - Push notifications
   - Offline support

5. **AI/ML Features**
   - Workout recommendations
   - Anomaly detection
   - Predictive analytics

6. **Integration**
   - Gym management systems
   - Fitness trackers (Strava, Garmin)
   - Calendar sync
