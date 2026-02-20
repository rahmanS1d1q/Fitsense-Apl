# Troubleshooting Guide

## Common Issues & Solutions

### 1. Docker Issues

#### Problem: Docker containers won't start

**Symptoms:**

```
Error response from daemon: driver failed programming external connectivity
```

**Solutions:**

1. Check if ports are already in use:

   ```bash
   netstat -ano | findstr :1883
   netstat -ano | findstr :3001
   netstat -ano | findstr :8080
   ```

2. Stop conflicting services or change ports in `docker-compose.yml`

3. Restart Docker Desktop

4. Clean up old containers:
   ```bash
   docker-compose down
   docker system prune -a
   docker-compose up -d
   ```

#### Problem: Container keeps restarting

**Check logs:**

```bash
docker-compose logs api
docker-compose logs mqtt
docker-compose logs web
```

**Common causes:**

- MQTT broker not ready when API starts (wait 5-10 seconds)
- Port conflicts
- Missing dependencies

---

### 2. MQTT Connection Issues

#### Problem: Gateway can't connect to MQTT broker

**Symptoms:**

```
✗ Failed to connect to MQTT broker, return code 1
```

**Solutions:**

1. Check MQTT broker is running:

   ```bash
   docker-compose ps mqtt
   ```

2. Test MQTT connection:

   ```bash
   # Install mosquitto-clients
   mosquitto_sub -h localhost -p 1883 -t "test" -v
   ```

3. Check firewall settings (allow port 1883)

4. Verify `mosquitto.conf` has correct settings:
   ```
   listener 1883
   allow_anonymous true
   ```

#### Problem: API can't connect to MQTT

**Check API logs:**

```bash
docker-compose logs api | findstr MQTT
```

**Solutions:**

1. MQTT broker must be accessible from Docker network
2. Use hostname `mqtt` (not `localhost`) in API
3. Restart services in order:
   ```bash
   docker-compose down
   docker-compose up -d mqtt
   # Wait 5 seconds
   docker-compose up -d api web
   ```

---

### 3. BLE (Bluetooth) Issues

#### Problem: Coospo device not found

**Symptoms:**

```
✗ No Coospo device found. Make sure device is on and in pairing mode.
```

**Solutions:**

1. **Check device is ON:**
   - LED should be blinking
   - Battery not dead
   - Press button to wake up

2. **Check Bluetooth adapter:**

   ```bash
   # Windows: Check Bluetooth settings
   # Make sure Bluetooth is ON
   ```

3. **Pair device first (optional):**
   - Go to Windows Settings > Bluetooth
   - Add device
   - Look for "Coospo H6" or similar

4. **Check device name:**
   - Run scanner to see all BLE devices:
     ```python
     python -c "import asyncio; from bleak import BleakScanner; print([d.name for d in asyncio.run(BleakScanner.discover())])"
     ```
   - If device name is different, edit `coospo_gateway.py`:
     ```python
     # Line ~60, adjust the name check
     if device.name and ("your_device_name" in device.name.lower()):
     ```

5. **Try manual address:**
   - Get device address from Bluetooth settings
   - Edit `coospo_gateway.py` to use specific address:
     ```python
     device_address = "XX:XX:XX:XX:XX:XX"  # Your device address
     ```

#### Problem: Connection drops frequently

**Solutions:**

1. Move closer to device (< 10 meters)
2. Remove obstacles between computer and sensor
3. Check for interference (WiFi, other BLE devices)
4. Replace sensor battery
5. Restart Bluetooth adapter:
   ```bash
   # Windows: Disable/Enable Bluetooth in Settings
   ```

#### Problem: BLE permission denied

**Windows:**

- Run Python script as Administrator
- Check Windows Privacy Settings > Bluetooth

---

### 4. Web Dashboard Issues

#### Problem: Dashboard shows "Connecting to server..."

**Solutions:**

1. Check API is running:

   ```bash
   curl http://localhost:3001/health
   ```

2. Check browser console (F12) for errors

3. Verify Socket.IO connection:
   - Open browser DevTools > Network > WS
   - Should see WebSocket connection to `localhost:3001`

4. Check CORS settings in `api/index.js`

5. Try different browser (Chrome, Firefox, Edge)

#### Problem: BPM not updating

**Check:**

1. Gateway/simulator is running and publishing data
2. MQTT broker receiving messages:
   ```bash
   mosquitto_sub -h localhost -p 1883 -t "gym/#" -v
   ```
3. API logs show HR updates:
   ```bash
   docker-compose logs -f api
   ```
4. Browser console for Socket.IO events

#### Problem: Status stuck on "OFFLINE"

**Solutions:**

1. Check if data is being published (see above)
2. Verify memberId matches:
   - Gateway: `MEMBER_ID = "u1"`
   - Web: `memberId` field
3. Clear browser cache and reload
4. Check 5-second timeout logic in `web/index.html`

---

### 5. Workout Event Issues

#### Problem: POST /api/event returns 400 error

**Common validation errors:**

1. **Missing required fields:**

   ```json
   { "error": "memberId and exercise are required" }
   ```

   Solution: Provide both `memberId` and `exercise`

2. **Invalid data type:**

   ```json
   { "error": "set must be an integer" }
   ```

   Solution: Use integers for `set` and `reps`, not strings

3. **Example correct request:**
   ```bash
   curl -X POST http://localhost:3001/api/event \
     -H "Content-Type: application/json" \
     -d '{"memberId":"u1","exercise":"Squat","set":1,"reps":10}'
   ```

#### Problem: Events not showing in log

**Check:**

1. API logs for event receipt:

   ```bash
   docker-compose logs api | findstr "Workout Event"
   ```

2. Browser console for `workout-event` Socket.IO events

3. Network tab (F12) for POST request status

---

### 6. Performance Issues

#### Problem: High CPU usage

**Causes:**

- Too frequent MQTT publishing (< 100ms interval)
- Memory leak in long-running processes

**Solutions:**

1. Adjust publish interval in gateway:

   ```python
   time.sleep(1)  # Publish every 1 second
   ```

2. Restart services periodically

3. Monitor with:
   ```bash
   docker stats
   ```

#### Problem: Slow dashboard response

**Solutions:**

1. Reduce chart history size in `web/index.html`:

   ```javascript
   const MAX_HISTORY = 20; // Reduce from 30
   ```

2. Disable chart animations:

   ```javascript
   animation: {
     duration: 0;
   }
   ```

3. Check network latency

---

### 7. Data Issues

#### Problem: BPM shows unrealistic values (0, 255, etc.)

**Causes:**

- Sensor not properly attached
- Poor skin contact
- Parsing error

**Solutions:**

1. Wet sensor electrodes
2. Adjust sensor strap tightness
3. Check parsing logic in `coospo_gateway.py`
4. Add validation:
   ```python
   if 30 <= bpm <= 220:  # Valid HR range
       mqtt_client.publish(MQTT_TOPIC, json.dumps(payload))
   ```

#### Problem: Timestamp issues

**Solutions:**

1. Verify system time is correct
2. Use UTC timestamps consistently
3. Add timezone handling if needed

---

## Debugging Tools

### 1. MQTT Explorer

Install MQTT Explorer to visualize MQTT messages:

- Download: http://mqtt-explorer.com/
- Connect to: `localhost:1883`
- Subscribe to: `gym/#`

### 2. Postman / Insomnia

Test API endpoints:

- Import collection with `/api/event` endpoint
- Test different payloads
- Check response times

### 3. Browser DevTools

**Console (F12):**

- See JavaScript errors
- Monitor Socket.IO events
- Check network requests

**Network Tab:**

- Monitor WebSocket connection
- Check API request/response
- Measure latency

**Application Tab:**

- Check localStorage
- Monitor WebSocket frames

### 4. Docker Logs

**Real-time logs:**

```bash
docker-compose logs -f
```

**Specific service:**

```bash
docker-compose logs -f api
```

**Last N lines:**

```bash
docker-compose logs --tail=50 api
```

---

## Getting Help

### Collect Debug Information

Before asking for help, collect:

1. **System info:**

   ```bash
   docker --version
   python --version
   ```

2. **Service status:**

   ```bash
   docker-compose ps
   curl http://localhost:3001/health
   ```

3. **Logs:**

   ```bash
   docker-compose logs > logs.txt
   ```

4. **Error messages:**
   - Copy full error output
   - Include stack traces

### Check Logs

**Gateway logs:**

```bash
python coospo_gateway.py > gateway.log 2>&1
```

**API logs:**

```bash
docker-compose logs api > api.log
```

**MQTT logs:**

```bash
docker-compose logs mqtt > mqtt.log
```

---

## Reset Everything

If all else fails, complete reset:

```bash
# Stop all services
docker-compose down

# Remove all containers and volumes
docker-compose down -v

# Clean Docker system
docker system prune -a

# Rebuild from scratch
docker-compose build --no-cache
docker-compose up -d

# Reinstall Python dependencies
pip install -r requirements.txt --force-reinstall
```

---

## Known Limitations

1. **BLE on Windows:** Some Bluetooth adapters have compatibility issues
2. **Docker networking:** Host network mode not available on Windows
3. **MQTT QoS:** Currently using QoS 0 (fire and forget)
4. **No persistence:** Data not saved to database
5. **Single member:** Optimized for one member at a time

---

## Contact & Support

For issues not covered here:

1. Check GitHub Issues
2. Review API_DOCUMENTATION.md
3. Check Docker logs
4. Test with simulator first
