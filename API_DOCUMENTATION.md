# API Documentation

## Base URL

```
http://localhost:3001
```

## Endpoints

### 1. Health Check

Check API server status and MQTT connection.

**Endpoint:** `GET /health`

**Response:**

```json
{
  "status": "ok",
  "mqtt": "connected",
  "activeMembers": 1
}
```

**Status Codes:**

- `200 OK` - Server is healthy

---

### 2. Post Workout Event

Submit a workout event (set completion, rep count, etc.)

**Endpoint:** `POST /api/event`

**Headers:**

```
Content-Type: application/json
```

**Request Body:**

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

**Parameters:**

| Field    | Type    | Required | Description                                     |
| -------- | ------- | -------- | ----------------------------------------------- |
| memberId | string  | Yes      | Member identifier                               |
| exercise | string  | Yes      | Exercise name                                   |
| set      | integer | No       | Set number (must be integer)                    |
| reps     | integer | No       | Repetition count (must be integer)              |
| hr       | integer | No       | Heart rate at time of event                     |
| ts       | integer | No       | Unix timestamp (auto-generated if not provided) |

**Response (Success):**

```json
{
  "success": true,
  "event": {
    "memberId": "u1",
    "exercise": "Bench Press",
    "set": 1,
    "reps": 10,
    "hr": 120,
    "ts": 1710000000,
    "receivedAt": "2024-03-10T10:00:00.000Z"
  }
}
```

**Response (Error - Missing Required Fields):**

```json
{
  "error": "memberId and exercise are required"
}
```

**Response (Error - Invalid Data Type):**

```json
{
  "error": "set must be an integer"
}
```

**Status Codes:**

- `200 OK` - Event posted successfully
- `400 Bad Request` - Validation error
- `500 Internal Server Error` - Server error

**Example cURL:**

```bash
curl -X POST http://localhost:3001/api/event \
  -H "Content-Type: application/json" \
  -d '{
    "memberId": "u1",
    "exercise": "Bench Press",
    "set": 1,
    "reps": 10,
    "hr": 120,
    "ts": 1710000000
  }'
```

---

## WebSocket Events (Socket.IO)

### Connection

**URL:** `http://localhost:3001`

**Client Example:**

```javascript
const socket = io("http://localhost:3001");

socket.on("connect", () => {
  console.log("Connected to server");
});

socket.on("disconnect", () => {
  console.log("Disconnected from server");
});
```

---

### Event: `hr` (Heart Rate Update)

Emitted when new heart rate data is received from MQTT.

**Payload:**

```json
{
  "memberId": "u1",
  "bpm": 84,
  "ts": 1710000000
}
```

**Offline Status:**

```json
{
  "memberId": "u1",
  "bpm": 0,
  "ts": 1710000000,
  "status": "offline"
}
```

**Client Example:**

```javascript
socket.on("hr", (data) => {
  console.log("Heart Rate Update:", data);

  if (data.status === "offline") {
    console.log(`Member ${data.memberId} is offline`);
  } else {
    console.log(`Member ${data.memberId}: ${data.bpm} BPM`);
  }
});
```

---

### Event: `workout-event` (Workout Event Broadcast)

Emitted when a workout event is posted via `/api/event`.

**Payload:**

```json
{
  "memberId": "u1",
  "exercise": "Bench Press",
  "set": 1,
  "reps": 10,
  "hr": 120,
  "ts": 1710000000,
  "receivedAt": "2024-03-10T10:00:00.000Z"
}
```

**Client Example:**

```javascript
socket.on("workout-event", (event) => {
  console.log("Workout Event:", event);
  console.log(
    `${event.memberId} completed ${event.exercise} - Set ${event.set}, Reps ${event.reps}`,
  );
});
```

---

## MQTT Topics

### Subscribe: `gym/+/hr`

The API server subscribes to all member heart rate topics.

**Topic Pattern:** `gym/{memberId}/hr`

**Example Topics:**

- `gym/u1/hr`
- `gym/u2/hr`
- `gym/member123/hr`

**Payload Format:**

```json
{
  "memberId": "u1",
  "bpm": 84,
  "ts": 1710000000
}
```

---

## Error Handling

### Validation Errors

The API validates all input data:

1. **Required Fields:** `memberId` and `exercise` must be provided
2. **Data Types:** `set` and `reps` must be integers
3. **Range Validation:** BPM should be between 0-250 (not enforced but recommended)

### MQTT Connection

If MQTT broker is disconnected:

- API continues to run
- `/health` endpoint shows `mqtt: "disconnected"`
- No heart rate updates will be broadcast
- Workout events still work

### Offline Detection

Members are marked offline if:

- No heart rate data received for > 5 seconds
- Automatic cleanup runs every 2 seconds
- Offline event is broadcast to all clients

---

## Rate Limiting

Currently no rate limiting is implemented. For production:

- Implement rate limiting per IP/member
- Add request throttling for `/api/event`
- Consider WebSocket connection limits

---

## CORS Configuration

Current configuration allows all origins:

```javascript
cors: {
  origin: "*",
  methods: ["GET", "POST"]
}
```

For production, restrict to specific domains:

```javascript
cors: {
  origin: "https://yourdomain.com",
  methods: ["GET", "POST"]
}
```

---

## Testing

### Test Heart Rate Update

```bash
# Publish MQTT message
mosquitto_pub -h localhost -p 1883 -t "gym/u1/hr" \
  -m '{"memberId":"u1","bpm":85,"ts":1710000000}'
```

### Test Workout Event

```bash
# POST event
curl -X POST http://localhost:3001/api/event \
  -H "Content-Type: application/json" \
  -d '{"memberId":"u1","exercise":"Squat","set":2,"reps":12,"hr":135}'
```

### Test WebSocket Connection

```html
<script src="https://cdn.socket.io/4.6.1/socket.io.min.js"></script>
<script>
  const socket = io("http://localhost:3001");

  socket.on("connect", () => console.log("Connected"));
  socket.on("hr", (data) => console.log("HR:", data));
  socket.on("workout-event", (event) => console.log("Event:", event));
</script>
```

---

## Monitoring & Logs

### View API Logs

```bash
# Docker logs
docker-compose logs -f api

# Specific number of lines
docker-compose logs --tail=100 api
```

### Log Format

```
✓ Connected to MQTT broker
✓ Subscribed to gym/+/hr
📊 HR Update: u1 = 84 BPM
🏋️ Workout Event: {
  "memberId": "u1",
  "exercise": "Bench Press",
  "set": 1,
  "reps": 10,
  "hr": 120,
  "ts": 1710000000,
  "receivedAt": "2024-03-10T10:00:00.000Z"
}
🔌 Web client connected: abc123
⚠ Member u1 went offline
```

---

## Future Enhancements

1. **Authentication:** Add JWT or API key authentication
2. **Database:** Store events in PostgreSQL/MongoDB
3. **Analytics:** Aggregate workout statistics
4. **Multi-gym:** Support multiple gym locations
5. **Notifications:** Push notifications for milestones
6. **Export:** Export workout data to CSV/JSON
7. **Real-time Leaderboard:** Compare members' performance
