# UR10e Robot Simulator

A comprehensive web-based simulator for the Universal Robots UR10e industrial robotic arm with simplified bidirectional communication between URSim and the web interface.

## Architecture

The simulator uses a streamlined communication flow:

```
Frontend (React) ↔ Backend (Node.js) ↔ Python RTDE Bridge ↔ URSim
```

### Key Improvements:
- **Single communication path** through RTDE for reliability
- **Bidirectional updates** for smooth synchronization
- **Automatic reconnection** and error recovery
- **Real-time status monitoring** with robot mode and safety information
- **Optimized throttling** to prevent command overwhelming

## Quick Start

### Option 1: Complete System Start (Recommended)
```bash
# Run the complete startup script
start-simulator.bat
```

### Option 2: Manual Start
```bash
# Terminal 1: Start URSim
docker start ursim

# Terminal 2: Start Backend
cd backend
npm start

# Terminal 3: Start Frontend  
npm run dev
```

## Prerequisites

- **Node.js** (v18+) - [Download](https://nodejs.org/)
- **Docker Desktop** - [Download](https://www.docker.com/products/docker-desktop)
- **WSL2** - [Installation guide](https://docs.microsoft.com/en-us/windows/wsl/install)

### WSL Setup (One-time)
```bash
# In WSL terminal
sudo apt update
sudo apt install python3 python3-pip
pip3 install ur-rtde
```

### URSim Setup (One-time)
```bash
# Pull URSim image
docker pull universalrobots/ursim_e-series

# Create and start URSim container
docker run -d --name ursim \
  -p 29999:29999 \
  -p 30001:30001 \
  -p 30002:30002 \
  -p 30003:30003 \
  -p 30004:30004 \
  -e ROBOT_MODEL=UR10e \
  universalrobots/ursim_e-series
```

**Important**: Enable RTDE in URSim:
1. Open URSim at `http://localhost:6080/vnc.html`
2. Go to **Installation → URCaps → RTDE**
3. Ensure RTDE is enabled

## How Bidirectional Communication Works

### From Web to URSim:
1. User moves sliders or runs scenario in web interface
2. Frontend sends joint angles via Socket.IO to Backend
3. Backend forwards command to Python RTDE Bridge
4. Python Bridge sends `moveJ` command to URSim via RTDE

### From URSim to Web:
1. User moves robot in URSim teach pendant
2. Python Bridge receives joint updates via RTDE
3. Bridge sends updates to Backend via TCP socket
4. Backend broadcasts to Frontend via Socket.IO
5. Frontend updates sliders and 3D visualization

### Key Features:
- **Real-time synchronization**: Changes in either interface reflect immediately
- **Command queuing**: Prevents overwhelming the robot with rapid commands
- **Safety checks**: Validates joint limits and robot status
- **Status monitoring**: Shows robot mode, safety status, and connection health
- **Error recovery**: Automatic reconnection on connection loss

## Port Configuration

| Service | Port | Purpose |
|---------|------|---------|
| Frontend | 5173 | Web interface |
| Backend API | 3001 | REST API and Socket.IO |
| Python Bridge | 4000 | Internal TCP communication |
| URSim RTDE | 30004 | Real-time data exchange |
| URSim Dashboard | 29999 | Robot dashboard |
| VNC Interface | 6080 | URSim web access |

## Usage

1. **Power On**: Click power button in web interface
2. **Release Brakes**: Click brake release button  
3. **Control Robot**: 
   - Use sliders for manual control
   - Create scenarios with drag-and-drop
   - Move robot in URSim - web interface updates automatically

### Status Indicators:
- **Connected**: System communicating with URSim
- **Disconnected**: Check URSim and RTDE connection
- **System Off**: Power on the robot first
- **Brakes Engaged**: Release brakes to enable movement
- **System Ready**: All systems operational

## Troubleshooting

### "Disconnected" Status
```bash
# Check URSim is running
docker ps

# Restart URSim if needed
docker restart ursim

# Check RTDE is enabled in URSim interface
```

### Python Bridge Not Starting
```bash
# Test WSL Python setup
wsl python3 -c "import rtde_receive, rtde_control; print('OK')"

# If error, install RTDE
wsl pip3 install ur-rtde
```

### Robot Not Responding
- Ensure robot is powered on in web interface
- Check brakes are released
- Verify URSim RTDE is enabled
- Look for safety stops in URSim

### Port Conflicts
```bash
# Check what's using ports
netstat -an | findstr :3001
netstat -an | findstr :4000
netstat -an | findstr :5173
```

## Project Structure

```
ur10e-simulator/
├── src/
│   ├── components/         # React components
│   ├── api/rtdeApi.ts     # RTDE communication
│   └── App.tsx            # Main application
├── backend/
│   ├── app.js                 # Server setup
│   ├── controllers/
│   │   └── rtdeController.js  # RTDE handling
│   ├── services/
│   │   └── rtdeBridgeSocket.js # TCP communication
│   └── rtde/
│       └── rtde_bridge.py     # Python RTDE bridge
└── start-simulator.bat       # System startup script
```

## Key Features

1. **Unified Communication**: Single RTDE path eliminates conflicts
2. **Enhanced Error Handling**: Automatic reconnection and graceful failure
3. **Better Performance**: Optimized updates with smart throttling
4. **Status Monitoring**: Real-time robot mode and safety information  
5. **Simplified Startup**: One-click system launch
6. **Professional Interface**: Clean, production-ready user interface

The system provides smooth, bidirectional communication between URSim and the web interface while maintaining simplicity and reliability.