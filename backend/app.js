const express = require("express");
const http = require("http");
const bodyParser = require("body-parser");
const cors = require("cors");
const jointRoutes = require("./routes/jointRoutes");
const robotRoutes = require("./routes/robotRoutes");
const { registerRobotSocket } = require("./controllers/robotSocketController");

const app = express();
const server = http.createServer(app);

// 🟢 WebSocket (socket.io) config
const io = require("socket.io")(server, {
  cors: {
    origin: "http://localhost:5173",
    methods: ["GET", "POST"],
    credentials: true,
  },
});

// 🟢 Apply CORS middleware before anything else
app.use(
  cors({
    origin: "http://localhost:5173",
    methods: ["GET", "POST"],
    allowedHeaders: ["Content-Type"],
    credentials: true,
  })
);

// 🟢 Body parser (after CORS)
app.use(bodyParser.json());

// 🟢 API routes
app.use("/api/joint", jointRoutes);
app.use("/api/robot", robotRoutes);

// 🟢 Fallback CORS handler for unmatched routes or errors
app.use((req, res, next) => {
  res.header("Access-Control-Allow-Origin", "http://localhost:5173");
  res.header("Access-Control-Allow-Methods", "GET, POST");
  res.header("Access-Control-Allow-Headers", "Content-Type");
  next();
});

// 🟢 Register WebSocket handler
registerRobotSocket(io);

// 🟢 Start server
const PORT = 3001;
server.listen(PORT, () => {
  console.log(`✅ Server running at http://localhost:${PORT}`);
});
