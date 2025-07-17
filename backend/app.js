const express = require("express");
const http = require("http");
const bodyParser = require("body-parser");
const cors = require("cors");
const jointRoutes = require("./routes/jointRoutes");
const robotRoutes = require("./routes/robotRoutes");
const { registerRobotSocket } = require("./controllers/robotSocketController");
const { startRTDEBridgeServer } = require("./sockets/rtdeBridgeSocket");

const app = express();
const server = http.createServer(app);

const io = require("socket.io")(server, {
  cors: {
    origin: "http://localhost:5173",
    methods: ["GET", "POST"],
    credentials: true,
  },
});

app.use(
  cors({
    origin: "http://localhost:5173",
    methods: ["GET", "POST"],
    allowedHeaders: ["Content-Type"],
    credentials: true,
  })
);

app.use(bodyParser.json());

app.use("/api/joint", jointRoutes);
app.use("/api/robot", robotRoutes);

app.use((req, res, next) => {
  res.header("Access-Control-Allow-Origin", "http://localhost:5173");
  res.header("Access-Control-Allow-Methods", "GET, POST");
  res.header("Access-Control-Allow-Headers", "Content-Type");
  next();
});

registerRobotSocket(io);

// Start RTDE bridge on all interfaces
startRTDEBridgeServer(io, 4000, "0.0.0.0");

const PORT = 3001;
server.listen(PORT, () => {
  console.log(`✅ Server running at http://localhost:${PORT}`);
});