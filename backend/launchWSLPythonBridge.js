const { spawn } = require("child_process");
const path = require("path");
const os = require("os");

function getLocalIP() {
  const interfaces = os.networkInterfaces();
  for (const name of Object.keys(interfaces)) {
    for (const interface of interfaces[name]) {
      if (interface.family === 'IPv4' && !interface.internal) {
        return interface.address;
      }
    }
  }
  return 'localhost';
}

function launchPythonBridgeWSL() {
  console.log("Starting Python RTDE bridge via WSL...");
  
  const wslPythonScriptPath = "/mnt/c/Users/amine/OneDrive/Bureau/ur10e-simulator/backend/rtde/rtde_bridge.py";
  
  const nodeServerIP = getLocalIP();
  console.log(`Using Node.js server IP: ${nodeServerIP}`);
  
  const args = [
    "python3", 
    wslPythonScriptPath,
    "127.0.0.1",   
    nodeServerIP,   
    "4000"          
  ];

  console.log(`Launching: wsl ${args.join(' ')}`);
  const pythonProcess = spawn("wsl", args);

  pythonProcess.stdout.on("data", (data) => {
    const output = data.toString().trim();
    if (output) {
      console.log(`[RTDE-BRIDGE] ${output}`);
    }
  });

  pythonProcess.stderr.on("data", (data) => {
    const error = data.toString().trim();
    if (error) {
      console.error(`[RTDE-BRIDGE ERROR] ${error}`);
    }
  });

  pythonProcess.on("close", (code) => {
    console.log(`[RTDE-BRIDGE] Process exited with code ${code}`);
    if (code !== 0) {
      console.log("RTDE Bridge crashed, you may need to restart it manually");
    }
  });

  pythonProcess.on("error", (error) => {
    console.error(`[RTDE-BRIDGE] Failed to start: ${error.message}`);
  });

  setTimeout(() => {
    console.log("Python RTDE bridge launch initiated");
  }, 2000);

  return pythonProcess;
}

module.exports = { launchPythonBridgeWSL };
