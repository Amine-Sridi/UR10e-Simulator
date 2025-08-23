const { sendCommandToPythonBridge } = require("../services/rtdeBridgeSocket");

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
