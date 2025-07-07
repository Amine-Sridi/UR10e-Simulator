const net = require("net");

function sendMoveJCommand(joints, a = 1.2, v = 1) {
  return new Promise((resolve, reject) => {
    const client = new net.Socket();
    // const host = "192.168.232.128";
    // const port = 30002;
    // const host = "172.17.0.2";
     const host = "127.0.0.1";
    const port = 30002;
    
    const command = `movej([${joints.join(",")}], a=${a}, v=${v})\n`;

    console.log(` Connecting to ${host}:${port}`);
    console.log(` Sending command: ${command}`);

    

    client.connect(port, host, () => {
      client.write(command);
      client.end(); 
      resolve("Command sent");
    });

    client.on("data", (data) => {
      client.destroy();
      resolve(data.toString());
    });

    client.on("error", (err) => {
      console.error("Socket error:", err.message);
      reject(err);
    });

    client.on("close", () => {});
  });
}

module.exports = { sendMoveJCommand };
