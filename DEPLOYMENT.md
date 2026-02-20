# Deployment Guide

## Development Deployment (Local)

### Prerequisites

- Windows 10/11
- Docker Desktop installed and running
- Python 3.8+ installed
- Coospo BLE Heart Rate Sensor (optional, can use simulator)

### Quick Start

```bash
# 1. Install Python dependencies
pip install -r requirements.txt

# 2. Start Docker services
start.bat

# 3. Run gateway (choose one)
python coospo_gateway.py        # With real sensor
python test_mqtt_simulator.py   # Simulator for testing

# 4. Open browser
# http://localhost:8080
```

---

## Production Deployment

### Option 1: Single Server Deployment

#### Server Requirements

- Ubuntu 20.04+ or Windows Server
- 2 CPU cores minimum
- 4GB RAM minimum
- 20GB disk space
- Docker & Docker Compose installed
- Bluetooth adapter (for gateway)

#### Step 1: Clone Repository

```bash
git clone https://github.com/yourusername/gym-hr-monitor.git
cd gym-hr-monitor
```

#### Step 2: Configure Environment

Create `.env` file:

```bash
# .env
MQTT_BROKER=mqtt://mqtt:1883
API_PORT=3001
WEB_PORT=8080
MEMBER_ID=u1

# Production settings
NODE_ENV=production
MQTT_USERNAME=gym_user
MQTT_PASSWORD=secure_password_here
```

#### Step 3: Update Docker Compose

Create `docker-compose.prod.yml`:

```yaml
version: "3.8"

services:
  mqtt:
    image: eclipse-mosquitto:2
    container_name: gym-mqtt-prod
    ports:
      - "1883:1883"
    volumes:
      - ./mosquitto.prod.conf:/mosquitto/config/mosquitto.conf
      - mqtt-data:/mosquitto/data
      - mqtt-logs:/mosquitto/log
    restart: unless-stopped
    networks:
      - gym-network

  api:
    build: ./api
    container_name: gym-api-prod
    ports:
      - "3001:3001"
    environment:
      - MQTT_BROKER=mqtt://mqtt:1883
      - PORT=3001
      - NODE_ENV=production
    depends_on:
      - mqtt
    restart: unless-stopped
    networks:
      - gym-network
    logging:
      driver: "json-file"
      options:
        max-size: "10m"
        max-file: "3"

  web:
    build: ./web
    container_name: gym-web-prod
    ports:
      - "8080:80"
    depends_on:
      - api
    restart: unless-stopped
    networks:
      - gym-network

volumes:
  mqtt-data:
  mqtt-logs:

networks:
  gym-network:
    driver: bridge
```

#### Step 4: Configure MQTT Authentication

Create `mosquitto.prod.conf`:

```
listener 1883
allow_anonymous false
password_file /mosquitto/config/passwd

persistence true
persistence_location /mosquitto/data/

log_dest file /mosquitto/log/mosquitto.log
log_dest stdout
```

Create password file:

```bash
# Create password file
docker run -it eclipse-mosquitto:2 mosquitto_passwd -c -b passwd gym_user secure_password_here

# Copy to config directory
mv passwd ./mosquitto-passwd
```

Update `docker-compose.prod.yml` to mount password file:

```yaml
volumes:
  - ./mosquitto.prod.conf:/mosquitto/config/mosquitto.conf
  - ./mosquitto-passwd:/mosquitto/config/passwd
  - mqtt-data:/mosquitto/data
  - mqtt-logs:/mosquitto/log
```

#### Step 5: Deploy

```bash
# Build and start services
docker-compose -f docker-compose.prod.yml up -d

# Check status
docker-compose -f docker-compose.prod.yml ps

# View logs
docker-compose -f docker-compose.prod.yml logs -f
```

#### Step 6: Setup Gateway as Service (Linux)

Create systemd service file:

```bash
sudo nano /etc/systemd/system/coospo-gateway.service
```

Content:

```ini
[Unit]
Description=Coospo BLE Gateway
After=network.target docker.service
Requires=docker.service

[Service]
Type=simple
User=gym
WorkingDirectory=/home/gym/gym-hr-monitor
ExecStart=/usr/bin/python3 /home/gym/gym-hr-monitor/coospo_gateway.py
Restart=always
RestartSec=10
StandardOutput=journal
StandardError=journal

[Install]
WantedBy=multi-user.target
```

Enable and start:

```bash
sudo systemctl daemon-reload
sudo systemctl enable coospo-gateway
sudo systemctl start coospo-gateway
sudo systemctl status coospo-gateway
```

#### Step 7: Setup Reverse Proxy (Nginx)

Install Nginx:

```bash
sudo apt update
sudo apt install nginx
```

Create Nginx config:

```bash
sudo nano /etc/nginx/sites-available/gym-hr-monitor
```

Content:

```nginx
server {
    listen 80;
    server_name gym.yourdomain.com;

    # Web frontend
    location / {
        proxy_pass http://localhost:8080;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection 'upgrade';
        proxy_set_header Host $host;
        proxy_cache_bypass $http_upgrade;
    }

    # API
    location /api/ {
        proxy_pass http://localhost:3001/api/;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    }

    # Socket.IO
    location /socket.io/ {
        proxy_pass http://localhost:3001/socket.io/;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection "upgrade";
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
    }
}
```

Enable site:

```bash
sudo ln -s /etc/nginx/sites-available/gym-hr-monitor /etc/nginx/sites-enabled/
sudo nginx -t
sudo systemctl restart nginx
```

#### Step 8: Setup SSL (Let's Encrypt)

```bash
# Install certbot
sudo apt install certbot python3-certbot-nginx

# Get certificate
sudo certbot --nginx -d gym.yourdomain.com

# Auto-renewal
sudo certbot renew --dry-run
```

---

### Option 2: Cloud Deployment (AWS)

#### Architecture

```
Internet
    │
    ▼
Application Load Balancer (ALB)
    │
    ├─> ECS Task: Web Frontend
    ├─> ECS Task: API Server
    └─> ECS Task: MQTT Broker

Gateway: EC2 Instance (with Bluetooth)
```

#### Step 1: Create ECR Repositories

```bash
# Create repositories
aws ecr create-repository --repository-name gym-hr-api
aws ecr create-repository --repository-name gym-hr-web

# Login to ECR
aws ecr get-login-password --region us-east-1 | docker login --username AWS --password-stdin YOUR_ACCOUNT_ID.dkr.ecr.us-east-1.amazonaws.com

# Build and push images
docker build -t gym-hr-api ./api
docker tag gym-hr-api:latest YOUR_ACCOUNT_ID.dkr.ecr.us-east-1.amazonaws.com/gym-hr-api:latest
docker push YOUR_ACCOUNT_ID.dkr.ecr.us-east-1.amazonaws.com/gym-hr-api:latest

docker build -t gym-hr-web ./web
docker tag gym-hr-web:latest YOUR_ACCOUNT_ID.dkr.ecr.us-east-1.amazonaws.com/gym-hr-web:latest
docker push YOUR_ACCOUNT_ID.dkr.ecr.us-east-1.amazonaws.com/gym-hr-web:latest
```

#### Step 2: Create ECS Cluster

```bash
aws ecs create-cluster --cluster-name gym-hr-cluster
```

#### Step 3: Create Task Definitions

Create `task-definition-api.json`:

```json
{
  "family": "gym-hr-api",
  "networkMode": "awsvpc",
  "requiresCompatibilities": ["FARGATE"],
  "cpu": "256",
  "memory": "512",
  "containerDefinitions": [
    {
      "name": "api",
      "image": "YOUR_ACCOUNT_ID.dkr.ecr.us-east-1.amazonaws.com/gym-hr-api:latest",
      "portMappings": [
        {
          "containerPort": 3001,
          "protocol": "tcp"
        }
      ],
      "environment": [
        {
          "name": "MQTT_BROKER",
          "value": "mqtt://mqtt.gym-hr.local:1883"
        },
        {
          "name": "PORT",
          "value": "3001"
        }
      ],
      "logConfiguration": {
        "logDriver": "awslogs",
        "options": {
          "awslogs-group": "/ecs/gym-hr-api",
          "awslogs-region": "us-east-1",
          "awslogs-stream-prefix": "ecs"
        }
      }
    }
  ]
}
```

Register task definition:

```bash
aws ecs register-task-definition --cli-input-json file://task-definition-api.json
```

#### Step 4: Create ECS Services

```bash
aws ecs create-service \
  --cluster gym-hr-cluster \
  --service-name gym-hr-api-service \
  --task-definition gym-hr-api \
  --desired-count 2 \
  --launch-type FARGATE \
  --network-configuration "awsvpcConfiguration={subnets=[subnet-xxx],securityGroups=[sg-xxx],assignPublicIp=ENABLED}"
```

#### Step 5: Setup Gateway EC2

Launch EC2 instance with Bluetooth support:

```bash
# User data script
#!/bin/bash
apt update
apt install -y python3 python3-pip bluetooth bluez
pip3 install bleak paho-mqtt

# Clone repository
cd /home/ubuntu
git clone https://github.com/yourusername/gym-hr-monitor.git
cd gym-hr-monitor

# Configure gateway
cat > config.env << EOF
MEMBER_ID=u1
MQTT_BROKER=mqtt.gym-hr.local
MQTT_PORT=1883
EOF

# Setup systemd service
cp coospo-gateway.service /etc/systemd/system/
systemctl daemon-reload
systemctl enable coospo-gateway
systemctl start coospo-gateway
```

---

### Option 3: Docker Swarm Deployment

#### Initialize Swarm

```bash
docker swarm init
```

#### Create Stack File

`docker-stack.yml`:

```yaml
version: "3.8"

services:
  mqtt:
    image: eclipse-mosquitto:2
    ports:
      - "1883:1883"
    volumes:
      - mqtt-data:/mosquitto/data
    deploy:
      replicas: 1
      restart_policy:
        condition: on-failure
    networks:
      - gym-network

  api:
    image: gym-hr-api:latest
    ports:
      - "3001:3001"
    environment:
      - MQTT_BROKER=mqtt://mqtt:1883
    deploy:
      replicas: 3
      restart_policy:
        condition: on-failure
      update_config:
        parallelism: 1
        delay: 10s
    networks:
      - gym-network

  web:
    image: gym-hr-web:latest
    ports:
      - "8080:80"
    deploy:
      replicas: 2
      restart_policy:
        condition: on-failure
    networks:
      - gym-network

volumes:
  mqtt-data:

networks:
  gym-network:
    driver: overlay
```

#### Deploy Stack

```bash
docker stack deploy -c docker-stack.yml gym-hr
```

---

## Monitoring & Maintenance

### Health Checks

```bash
# Check API health
curl http://localhost:3001/health

# Check MQTT
mosquitto_sub -h localhost -p 1883 -t "gym/#" -v

# Check Docker services
docker-compose ps
```

### Log Management

```bash
# View logs
docker-compose logs -f api

# Export logs
docker-compose logs > logs.txt

# Rotate logs (add to crontab)
0 0 * * * docker-compose logs --tail=1000 > /var/log/gym-hr/$(date +\%Y\%m\%d).log
```

### Backup

```bash
# Backup MQTT data
docker run --rm -v gym-hr-monitor_mqtt-data:/data -v $(pwd):/backup ubuntu tar czf /backup/mqtt-backup.tar.gz /data

# Backup configuration
tar czf config-backup.tar.gz *.conf *.yml *.env
```

### Updates

```bash
# Pull latest code
git pull

# Rebuild images
docker-compose build --no-cache

# Rolling update
docker-compose up -d --no-deps --build api
docker-compose up -d --no-deps --build web
```

---

## Security Checklist

- [ ] Change default passwords
- [ ] Enable MQTT authentication
- [ ] Use HTTPS/TLS
- [ ] Configure firewall rules
- [ ] Enable Docker security scanning
- [ ] Implement rate limiting
- [ ] Setup monitoring alerts
- [ ] Regular security updates
- [ ] Backup encryption
- [ ] Access logging

---

## Performance Tuning

### Docker

```yaml
# Limit resources
services:
  api:
    deploy:
      resources:
        limits:
          cpus: "0.5"
          memory: 512M
        reservations:
          cpus: "0.25"
          memory: 256M
```

### Nginx

```nginx
# Enable caching
proxy_cache_path /var/cache/nginx levels=1:2 keys_zone=my_cache:10m max_size=1g inactive=60m;

location / {
    proxy_cache my_cache;
    proxy_cache_valid 200 1h;
}
```

### Node.js

```javascript
// Use cluster mode
const cluster = require("cluster");
const numCPUs = require("os").cpus().length;

if (cluster.isMaster) {
  for (let i = 0; i < numCPUs; i++) {
    cluster.fork();
  }
} else {
  // Start server
}
```

---

## Troubleshooting Production Issues

### High CPU Usage

```bash
# Check container stats
docker stats

# Profile Node.js
node --prof index.js
```

### Memory Leaks

```bash
# Monitor memory
docker stats --no-stream

# Heap dump
node --inspect index.js
```

### Network Issues

```bash
# Test connectivity
docker exec -it gym-api ping mqtt
docker exec -it gym-api nc -zv mqtt 1883
```

---

## Rollback Procedure

```bash
# Stop current version
docker-compose down

# Checkout previous version
git checkout <previous-commit>

# Rebuild and start
docker-compose build
docker-compose up -d

# Verify
curl http://localhost:3001/health
```

---

## Support & Maintenance

### Regular Tasks

- Daily: Check logs for errors
- Weekly: Review metrics and performance
- Monthly: Security updates
- Quarterly: Backup verification

### Contact

For production support:

- Email: support@yourdomain.com
- Slack: #gym-hr-monitor
- On-call: +1-xxx-xxx-xxxx
