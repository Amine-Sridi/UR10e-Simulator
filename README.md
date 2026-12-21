# UR10e Robot Simulator

A comprehensive web-based simulator for the Universal Robots UR10e industrial robotic arm with simplified bidirectional communication between URSim and the web interface.

## Demo


https://github.com/user-attachments/assets/0713f517-5f9d-4099-9188-d15741013a3d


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
  -p 6080:6080 \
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

## Collision-free motion planning (`planning/`)

Moves in the browser and on URSim now follow planned, collision-free, time-parametrized trajectories instead of straight joint-space lines. The work cell (UR10e, table, two boxes, allowed-collision matrix, joint limits, controller rules) is defined once in [public/models/workcell.json](public/models/workcell.json). The question studied: **does learning make collision-free planning faster in this one cell?**

**Reproduce** (Linux/WSL; pinocchio, coal and ompl have no Windows wheels): `bash reproduce.sh` regenerates every number below into `planning/results/` from fixed seeds (81 min on a 6-core laptop, including Stage 6). Stage 6 runs only if URSim answers on port 30004 with the robot powered on.

**Pipeline:** RRT-Connect (OMPL 2.0.3) → shortcutting → TOPP-RA within the UR10e joint speed limits and 1.4 rad/s² (UR's movej default; UR publishes no acceleration limit) → servoJ at 500 Hz through `rtde_bridge.py` (new `path` command). The backend serves `POST /api/rtde/plan` and `POST /api/rtde/path`.

**Checker validity (Stage 1).** Forward kinematics matches UR's DH parameters to 2.4e-7 mm. The collision checker (pinocchio + coal) agrees with an independent python-fcl checker on 10,000 uniform configs. On 10,000 near-contact configs it disagrees on 569 pairs, every one explained: 565 are ties within 1 µm, and 4 overlaps of ≤ 1.9 µm are caught by the 10 µm margin. The checker never calls a config free that FCL calls colliding.

**Where time goes (Stage 2, 50 queries).** Exact collision checks take 95% of solve time. Only 0.17 s of the 8.6 s total is spent checking configs that turn out to collide, so a perfect, zero-cost "reject if colliding" filter could speed planning up by at most **1.014×**.

**Benchmark (Stage 5).** 60 held-out queries × 5 seeds per budget. Speedup is paired total planning time relative to RRT-Connect, with 95% bootstrap CIs over queries; Planner Arena logs are in `planning/results/bench_logs/` and `benchmark.db`.

| Planner | Success @0.1 s | Speedup @0.1 s | Success @5 s | Median time @5 s | Speedup @5 s | Path length @5 s (rad) |
| --- | --- | --- | --- | --- | --- | --- |
| RRT-Connect | 33% | 1 | 100% | 0.198 s | 1 | 13.6 |
| RRT-Connect + learned sampler (CVAE, λ=0.5) | 45% | 1.12 [1.04, 1.20] | 100% | 0.188 s | 0.88 [0.72, 1.10] | 12.3 |
| RRT-Connect + learned filter (Fastron) | 21% | 0.90 [0.85, 0.96] | 96.7% | 0.260 s | 0.53 [0.34, 0.80] | 13.4 |
| RRT-Connect + filter + sampler | 38% | 0.98 [0.92, 1.06] | 96.3% | 0.226 s | 0.51 [0.33, 0.82] | 12.4 |
| LazyPRM | 43% | 0.74 [0.67, 0.81] | 100% | 0.389 s | 0.52 [0.43, 0.62] | 14.1 |
| RRT* (uses its whole budget) | 10% | 0.99 [0.90, 1.08] | 86.3% | 5.08 s | 0.05 [0.04, 0.06] | 12.3 |

**Verdict.** Learning does not make planning in this cell meaningfully faster, and the shipped planner is plain RRT-Connect.

- **Filter:** collision checking dominates, but almost all of that time is spent confirming free motions, which a reject-only filter cannot skip. Stage 2 capped its gain at 1.014× before any model was trained.
- **Filter models:** the best two were an MLP (80% test accuracy) and Fastron (68%). Calibrated to wrongly reject ≤ 1% of free edges, the MLP still wrongly rejects 18% of free configs within 1 mm of an obstacle. Both models cost ≥ 3.3 µs per state, against a break-even of 0.91 µs.
- **Filter in the benchmark:** it made planning slower and lost queries at every budget. At 5 s, 2 of 60 queries were never solved: a false-positive region around a start or goal can block every edge leaving it.
- **Learned sampler:** samples near the true path (1.82 rad from held-out paths vs 2.85 for uniform), and is faster only at the 0.1 s budget (1.12×). From 0.5 s on, every confidence interval includes 1.
- **Why RRT-Connect ships:** the app plans with a 5 s budget, where the sampler is statistically tied, and RRT-Connect needs no retraining when the cell changes.

**On URSim (Stage 6).** 20 held-out queries, each preceded by a planned transit, were executed with servoJ:

- **Collisions and stops:** 0 protective stops, and 0 of 250,545 logged `actual_q` configs in collision.
- **Path deviation:** at most 0.18° from the planned path. The time-lagged error against the current servo target reaches 22°, which is servoJ's 0.1 s lookahead and not path deviation.
- **Final error:** 3e-6 rad.

**Limits:**

- **Table safety plane:** not configured in URSim, because it needs the PolyScope safety password (`stage6.json` records this).
- **UR's clamping protection:** C403A0 stops the robot when the flange is within 2.8 cm of the forearm. It stopped the first URSim run and is now a 28 mm scene rule, which makes each check 25–38% slower.
- **Unreachable goals:** the table splits the shoulder-lift range into disconnected pieces. Queries across them are infeasible: 0 of 449 solved in 30 s.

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
│   │   ├── rtdeBridgeSocket.js # TCP communication
│   │   └── plannerProcess.js  # Spawns planning/serve.py in WSL
│   └── rtde/
│       └── rtde_bridge.py     # Python RTDE bridge (movej, servoJ path)
├── public/models/workcell.json # Planning scene: obstacles, ACM, limits, controller rules
├── planning/                 # Planner, learned filter/sampler, benchmark (stage1-6.py), results/
├── reproduce.sh              # Regenerates planning/results from fixed seeds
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
