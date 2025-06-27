const net = require("net");

function sendRobotCommand(command) {
  return new Promise((resolve, reject) => {
    const client = new net.Socket();
    const host = "192.168.8.145";
    const port = 29999;
    

    client.connect(port, host, () => {
      client.write(command + "\n");
    });

    client.on("data", (data) => {
      client.destroy();
      resolve(data.toString());
    });

    client.on("error", (err) => {
      reject(err);
    });
  });
}

module.exports = { sendRobotCommand };
