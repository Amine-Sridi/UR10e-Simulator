const { sendMoveJCommand } = require("../services/jointSocketService");

function registerRobotSocket(io) {
  io.on("connection", (socket) => {
    console.log("New client connected to robot socket");
    socket.on("sendPose", async (pose) => {
      // console.log("Received pose:", pose);
      try {
        const jointsInRadians = Object.values(pose).map((deg) => (deg * Math.PI) / 180);
        
        
        // Send movej command to URSim running in the VM
        const result = await sendMoveJCommand(jointsInRadians);
        socket.emit("robot:poseUpdated", { success: true, result }); // Emit result back to frontend
      } catch (err) {
        socket.emit("robot:poseError", { success: false, error: err.message });
      }
    });
  });
}

module.exports = { registerRobotSocket };
