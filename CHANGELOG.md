# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [1.0.0] - 2024-03-10

### Added

#### Core Features

- BLE heart rate sensor integration (Coospo H6/H808S)
- Real-time heart rate monitoring via MQTT
- WebSocket-based real-time dashboard
- Workout event tracking (set/reps)
- REST API for event submission
- Offline detection (5-second timeout)

#### Components

- Python BLE gateway (`coospo_gateway.py`)
  - Bleak library for BLE communication
  - MQTT client for publishing data
  - Heart rate data parsing
  - Auto-reconnect on disconnect
- MQTT Broker (Eclipse Mosquitto)
  - Anonymous access for development
  - Topic pattern: `gym/{memberId}/hr`
  - Port 1883 exposed
- API Server (Node.js + Express)
  - Socket.IO WebSocket server
  - MQTT subscriber
  - REST API endpoints
  - Input validation
  - Health check endpoint
  - Offline member cleanup
- Web Dashboard (HTML + JavaScript)
  - Real-time BPM display
  - Heart rate chart (Chart.js)
  - Online/offline status indicator
  - Workout event form
  - Event log (last 10 events)
  - Responsive design

#### Docker Setup

- Docker Compose orchestration
- Three services: MQTT, API, Web
- Bridge network configuration
- Volume mounting for configs
- Port mapping for all services

#### Testing Tools

- MQTT simulator (`test_mqtt_simulator.py`)
  - Realistic BPM simulation
  - Exercise spike simulation
  - No physical sensor required

#### Scripts

- `start.bat` - Quick start for Windows
- `stop.bat` - Quick stop for Windows

#### Documentation

- `README.md` - Main documentation with quick start
- `API_DOCUMENTATION.md` - Complete API reference
- `ARCHITECTURE.md` - System architecture diagrams
- `DEPLOYMENT.md` - Production deployment guide
- `TESTING.md` - Testing guide and test cases
- `TROUBLESHOOTING.md` - Detailed troubleshooting
- `QUICK_REFERENCE.md` - Quick reference card
- `PROJECT_SUMMARY.md` - Project overview
- `CHANGELOG.md` - This file

#### Configuration

- Environment variable support
- Configurable member IDs
- Configurable MQTT topics
- Configurable ports

#### Validation

- Required field validation (memberId, exercise)
- Data type validation (set, reps must be integers)
- Input sanitization

#### Features

- Auto-increment set after post
- Rep +1 button for quick increment
- Heartbeat animation when online
- Smooth chart updates
- Connection status indicator
- Timestamp tracking

### Technical Details

#### Dependencies

- Python: bleak 0.21.1, paho-mqtt 1.6.1
- Node.js: express 4.18.2, socket.io 4.6.1, mqtt 5.3.5, cors 2.8.5
- Frontend: Socket.IO Client 4.6.1, Chart.js 4.4.0
- Infrastructure: Docker, Docker Compose v3.8

#### Ports

- 1883: MQTT Broker
- 3001: API Server
- 8080: Web Dashboard

#### Data Format

- MQTT: `{"memberId":"u1","bpm":84,"ts":1710000000}`
- Event: `{"memberId":"u1","exercise":"Squat","set":1,"reps":10,"hr":120,"ts":1710000000}`

### Security

- CORS enabled for local development
- Anonymous MQTT access (development only)
- Input validation on API
- No authentication (development only)

### Known Limitations

- Single member optimized
- No data persistence
- No authentication
- Development-only security
- Windows host required for BLE gateway

### Notes

- Tested on Windows 10/11
- Requires Docker Desktop
- Requires Python 3.8+
- Requires Bluetooth adapter for real sensor

---

## [Unreleased]

### Planned Features

- Database integration (PostgreSQL/MongoDB)
- User authentication (JWT)
- Multi-member support
- Heart rate zones analysis
- Workout history and analytics
- Mobile app (React Native)
- Push notifications
- Export data (CSV/JSON)
- Real-time leaderboard
- AI workout recommendations
- Integration with fitness trackers
- MQTT authentication
- SSL/TLS encryption
- Rate limiting
- Automated tests (Jest, Cypress)
- CI/CD pipeline
- Kubernetes deployment
- Monitoring and alerting
- Admin dashboard

### Future Improvements

- Performance optimization
- Better error handling
- Logging improvements
- Code refactoring
- Unit tests
- Integration tests
- E2E tests
- Load testing
- Security hardening
- Documentation improvements

---

## Version History

| Version | Date       | Description                            |
| ------- | ---------- | -------------------------------------- |
| 1.0.0   | 2024-03-10 | Initial release with all core features |

---

## Upgrade Guide

### From Development to Production

1. **Enable MQTT Authentication:**

   ```bash
   mosquitto_passwd -c passwd gym_user
   ```

2. **Update docker-compose.yml:**

   ```yaml
   environment:
     - MQTT_USERNAME=gym_user
     - MQTT_PASSWORD=secure_password
   ```

3. **Enable SSL/TLS:**
   - Generate certificates
   - Update Mosquitto config
   - Update API connection string

4. **Add Database:**
   - Install PostgreSQL/MongoDB
   - Update API to use database
   - Migrate data if needed

5. **Setup Reverse Proxy:**
   - Install Nginx
   - Configure SSL
   - Setup domain

See [DEPLOYMENT.md](DEPLOYMENT.md) for detailed instructions.

---

## Breaking Changes

None yet (initial release).

---

## Deprecations

None yet (initial release).

---

## Contributors

- Initial development: 2024

---

## Support

For issues and questions:

- Check [TROUBLESHOOTING.md](TROUBLESHOOTING.md)
- Review [API_DOCUMENTATION.md](API_DOCUMENTATION.md)
- Check Docker logs: `docker-compose logs`
- Open GitHub issue

---

**Last Updated:** 2024-03-10
