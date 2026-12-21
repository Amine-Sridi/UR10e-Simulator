const { sendCommandToPythonBridge } = require("../services/rtdeBridgeSocket");
const planner = require("../services/plannerProcess");

// Simple robot state storage
let latestRobotState = {
  joint_angles: [0, 0, 0, 0, 0, 0],
  tcp_pose: null,
  robot_mode: null,
  safety_mode: null,
  timestamp: Date.now(),
};

exports.getState = (req, res) => {
  res.json({
    ...latestRobotState,
    status: "connected"
  });
};

exports.setJointAngles = (req, res) => {
  const { joint_angles, speed = 1.0, acceleration = 0.8 } = req.body;
  
  if (!Array.isArray(joint_angles) || joint_angles.length !== 6) {
    return res.status(400).json({ 
      error: "Invalid joint_angles array - must be array of 6 numbers" 
    });
  }

  if (!joint_angles.every(angle => typeof angle === 'number' && !isNaN(angle))) {
    return res.status(400).json({ 
      error: "All joint angles must be valid numbers" 
    });
  }

  // Validate joint limits (basic safety check)
  for (let i = 0; i < joint_angles.length; i++) {
    if (Math.abs(joint_angles[i]) > 2 * Math.PI) {
      return res.status(400).json({
        error: `Joint ${i} angle ${joint_angles[i]} exceeds safe limits (±2π)`
      });
    }
  }

  // Send command to URSim through Python bridge
  const command = {
    type: "movej",
    joint_angles: joint_angles,
    speed: speed,
    acceleration: acceleration,
    timestamp: Date.now()
  };

  const success = sendCommandToPythonBridge(command);
  
  if (success) {
    res.json({ 
      success: true, 
      joint_angles,
      speed,
      acceleration
    });
  } else {
    res.status(500).json({ 
      error: "Failed to send command to robot - check RTDE connection" 
    });
  }
};

const isJointArray = (a) => Array.isArray(a) && a.length === 6 && a.every((x) => typeof x === "number" && Number.isFinite(x));

// Collision-free planned trajectory between two configurations (browser playback)
exports.plan = async (req, res) => {
  const { from, to, speed = 1.0, acceleration = 1.0 } = req.body;
  if (!isJointArray(from) || !isJointArray(to)) {
    return res.status(400).json({ error: "from and to must be arrays of 6 finite numbers (rad)" });
  }
  if (!(speed > 0) || !(acceleration > 0)) {
    return res.status(400).json({ error: "speed and acceleration must be positive" });
  }
  try {
    const { t, q, duration } = await planner.plan(from, to, speed, acceleration);
    res.json({ t, q, duration });
  } catch (error) {
    res.status(422).json({ error: error.message });
  }
};

// Execute a time-parametrized trajectory on URSim with servoJ (rows of 6 joint angles, one per dt seconds)
exports.executePath = (req, res) => {
  const { q, dt = 0.002 } = req.body;
  if (!Array.isArray(q) || q.length === 0 || !q.every(isJointArray) || !(dt >= 0.002 && dt <= 0.1)) {
    return res.status(400).json({ error: "q must be rows of 6 finite numbers and 0.002 <= dt <= 0.1" });
  }
  const success = sendCommandToPythonBridge({ type: "path", q, dt, timestamp: Date.now() });
  success ? res.json({ success: true, samples: q.length }) : res.status(500).json({ error: "Failed to send path - check RTDE connection" });
};

exports.emergencyStop = (req, res) => {
  const command = {
    type: "stop",
    timestamp: Date.now()
  };

  const success = sendCommandToPythonBridge(command);
  
  if (success) {
    res.json({ success: true, message: "Emergency stop sent" });
  } else {
    res.status(500).json({ error: "Failed to send emergency stop" });
  }
};

exports.updateStateFromBridge = (newState) => {
  latestRobotState.joint_angles = newState.joint_angles;
  latestRobotState.tcp_pose = newState.tcp_pose;
  latestRobotState.robot_mode = newState.robot_mode;
  latestRobotState.safety_mode = newState.safety_mode;
  // Convert Python timestamp (seconds) to JavaScript timestamp (milliseconds)
  latestRobotState.timestamp = newState.timestamp * 1000;
};

exports.getConnectionStatus = (req, res) => {
  const currentTime = Date.now();
  const timeSinceUpdate = currentTime - latestRobotState.timestamp;
  const isConnected = timeSinceUpdate < 5000; // Consider disconnected if no update for 5 seconds
  
  res.json({
    connected: isConnected,
    last_update: new Date(latestRobotState.timestamp).toISOString(),
    time_since_update_ms: timeSinceUpdate,
    robot_mode: latestRobotState.robot_mode,
    safety_mode: latestRobotState.safety_mode
  });
};
