const express = require("express");
const http = require("http");
const bodyParser = require("body-parser");
const cors = require("cors");
const jointRoutes = require("./routes/jointRoutes");
const { registerRobotSocket } = require("./controllers/robotSocketController");
const robotRoutes = require("./routes/robotRoutes");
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
    credentials: true,
  })
);

app.use(bodyParser.json());
app.use("/api/joint", jointRoutes);
app.use("/api/robot", robotRoutes);

registerRobotSocket(io);

const PORT = 3001;
server.listen(PORT, () => {
  console.log(`Serveur démarré sur http://localhost:${PORT}`);
});
