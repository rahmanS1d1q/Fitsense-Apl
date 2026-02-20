import asyncio
import json
import time
from typing import Optional

from bleak import BleakClient, BleakScanner
import paho.mqtt.client as mqtt


# =========================
# Konfigurasi
# =========================
MEMBER_ID = "u1"

# Coospo kamu
TARGET_NAME = "HW706-0051048"
LAST_KNOWN_ADDRESS = "E3:75:C2:14:6A:8D"  # address yang pernah berhasil

# MQTT
MQTT_BROKER = "127.0.0.1"
MQTT_PORT = 1883
MQTT_TOPIC = f"gym/{MEMBER_ID}/hr"

# BLE Heart Rate Characteristic (2A37)
HR_CHARACTERISTIC_UUID = "00002a37-0000-1000-8000-00805f9b34fb"


# =========================
# MQTT setup (fix deprecation warning)
# =========================
mqtt_client = mqtt.Client(callback_api_version=mqtt.CallbackAPIVersion.VERSION2)

def on_connect(client, userdata, flags, reason_code, properties=None):
    if reason_code == 0:
        print(f"✓ MQTT connected to {MQTT_BROKER}:{MQTT_PORT}")
    else:
        print(f"✗ MQTT connect failed, reason_code={reason_code}")

mqtt_client.on_connect = on_connect


# =========================
# Heart rate parser
# =========================
def parse_heart_rate(data: bytes) -> int:
    """
    Heart Rate Measurement (0x2A37)
    Byte 0: Flags
    If flags bit0 == 0 => HR is uint8 at byte1
    If flags bit0 == 1 => HR is uint16 at byte1-2 (little-endian)
    """
    if not data or len(data) < 2:
        raise ValueError("Empty/short HR packet")

    flags = data[0]
    hr_16bit = flags & 0x01

    if hr_16bit:
        if len(data) < 3:
            raise ValueError("HR 16-bit flag set but packet too short")
        return int.from_bytes(data[1:3], byteorder="little")
    else:
        return data[1]


# =========================
# BLE discovery helpers
# =========================
async def find_device_address_by_name(target_name: str, timeout: float = 12.0) -> Optional[str]:
    print(f"🔍 Scanning BLE {timeout:.0f}s for name: {target_name} ...")
    devices = await BleakScanner.discover(timeout=timeout)

    # Print what we saw (helpful for debugging)
    for d in devices:
        if d.name:
            print(f"  - {d.name} ({d.address})")

    # Pick exact match first
    for d in devices:
        if (d.name or "").strip() == target_name:
            print(f"✓ Found target: {d.name} ({d.address})")
            return d.address

    # Fallback: contains match (kadang ada spasi/variasi)
    for d in devices:
        name = (d.name or "").strip()
        if target_name in name:
            print(f"✓ Found target (contains): {name} ({d.address})")
            return d.address

    print("⚠ Target device not found in scan.")
    return None


# =========================
# Main logic
# =========================
def notification_handler(sender: int, data: bytearray):
    """Handler untuk notifikasi BLE (dipanggil setiap ada HR update)"""
    try:
        bpm = parse_heart_rate(bytes(data))
        timestamp = int(time.time())

        payload = {
            "memberId": MEMBER_ID,
            "bpm": bpm,
            "ts": timestamp,
            "device": TARGET_NAME,
        }

        mqtt_client.publish(MQTT_TOPIC, json.dumps(payload), qos=0, retain=False)
        print(f"📡 BPM={bpm} -> MQTT {MQTT_TOPIC}")

    except Exception as e:
        print(f"✗ Error parsing/publishing HR: {e}")


async def connect_and_monitor():
    # Connect MQTT
    try:
        mqtt_client.connect(MQTT_BROKER, MQTT_PORT, 60)
        mqtt_client.loop_start()
    except Exception as e:
        print(f"✗ Failed to connect to MQTT broker: {e}")
        return

    # 1) coba scan berdasarkan NAMA (paling stabil)
    address = await find_device_address_by_name(TARGET_NAME, timeout=12.0)

    # 2) kalau tidak ketemu, coba connect ke address terakhir
    if not address:
        print(f"💡 Fallback: trying last known address: {LAST_KNOWN_ADDRESS}")
        address = LAST_KNOWN_ADDRESS

    print(f"🔗 Connecting BLE to {address} ...")

    try:
        async with BleakClient(address, timeout=20.0) as client:
            if not client.is_connected:
                print("✗ BLE connect failed (not connected).")
                return

            print("✓ BLE connected!")
            await client.start_notify(HR_CHARACTERISTIC_UUID, notification_handler)
            print("✓ Subscribed to HR notifications (2A37)")
            print("📊 Monitoring... (Ctrl+C to stop)")

            while True:
                await asyncio.sleep(1)

    except Exception as e:
        print(f"✗ BLE error: {e}")

    finally:
        mqtt_client.loop_stop()
        mqtt_client.disconnect()


if __name__ == "__main__":
    try:
        asyncio.run(connect_and_monitor())
    except KeyboardInterrupt:
        print("\n👋 Stopped by user")