const net = require("net");

function sendRobotCommand(command) {
  return new Promise((resolve, reject) => {
    const client = new net.Socket();
    const host = "localhost"; // change if needed
    const port = 29999;

    client.setTimeout(3000);

    client.connect(port, host, () => {
      client.write(command + "\n");
    });

    client.on("data", (data) => {
      client.destroy();
      resolve(data.toString().trim());
    });

    client.on("error", (err) => {
      reject(new Error("TCP error: " + err.message));
    });

    client.on("timeout", () => {
      client.destroy();
      reject(new Error("Timeout while connecting to Dashboard Server"));
    });
  });
}

module.exports = { sendRobotCommand };
