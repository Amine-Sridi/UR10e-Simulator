const net = require("net");

let connectedClients = [];

function startRTDEBridgeServer(io, port = 4000, host = "0.0.0.0") {
  const server = net.createServer((socket) => {
    console.log("🔌 Python RTDE client connected from", socket.remoteAddress);

    connectedClients.push(socket);

    socket.on("data", (data) => {
      const messages = data.toString().split("\n").filter(m => m.trim() !== "");
      messages.forEach((message) => {
        try {
          const jsonData = JSON.parse(message);
          io.emit("robot_state_update", jsonData);
        } catch (e) {
          console.error("❌ Failed to parse RTDE state:", e.message);
        }
      });
    });

    socket.on("end", () => {
      console.log("❌ Python RTDE client disconnected");
      connectedClients = connectedClients.filter((s) => s !== socket);
    });

    socket.on("error", (err) => {
      console.error("💥 Socket error:", err.message);
    });
  });

  server.listen(port, host, () => {
    console.log(`🟢 RTDE bridge server listening on ${host}:${port}`);
  });
}

module.exports = { startRTDEBridgeServer };