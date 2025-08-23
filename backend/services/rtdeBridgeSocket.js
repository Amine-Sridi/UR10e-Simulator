const net = require("net");
const rtdeController = require("../controllers/rtdeController");

let connectedClients = [];

function startRTDEBridgeServer(io, port = 4000, host = "0.0.0.0") {
  const server = net.createServer((socket) => {
    console.log(`Python RTDE client connected from ${socket.remoteAddress}:${socket.remotePort}`);

    connectedClients.push(socket);

    socket.on("data", (data) => {
      const rawData = data.toString();
      const messages = rawData.split("\n").filter(m => m.trim() !== "");
      
      messages.forEach((message) => {
        try {
          const robotState = JSON.parse(message);
          
          // Validate the data structure
          if (robotState.type === "robot_state_update" && Array.isArray(robotState.joint_angles)) {
            // Emit to all connected frontend clients
            io.emit("robot_state_update", {
              joint_angles: robotState.joint_angles,
              tcp_pose: robotState.tcp_pose,
              timestamp: robotState.timestamp
            });

            // Update the latest robot state in the controller
            rtdeController.updateStateFromBridge(robotState);
          } else {
            console.warn(`Invalid robot state structure:`, robotState);
          }
          
        } catch (e) {
          console.error(`Failed to parse RTDE data: ${e.message}`);
        }
      });
    });

    socket.on("end", () => {
      console.log("Python RTDE client disconnected gracefully");
      connectedClients = connectedClients.filter((s) => s !== socket);
    });

    socket.on("error", (err) => {
      console.error(`RTDE Socket error: ${err.message}`);
      connectedClients = connectedClients.filter((s) => s !== socket);
    });
  });

  server.on("error", (err) => {
    console.error(`RTDE Bridge server error: ${err.message}`);
  });

  server.listen(port, host, () => {
    console.log(`RTDE bridge server listening on ${host}:${port}`);
  });

  return server;
}

// Function to send commands to Python bridge
function sendCommandToPythonBridge(command) {
  if (connectedClients.length === 0) {
    return false;
  }

  try {
    const message = JSON.stringify(command) + "\n";
    connectedClients.forEach(client => {
      client.write(message);
    });
    // Only log errors or important events, not every command
    return true;
  } catch (error) {
    console.error(`Error sending command to Python bridge: ${error.message}`);
    return false;
  }
}

module.exports = { 
  startRTDEBridgeServer, 
  sendCommandToPythonBridge 
};