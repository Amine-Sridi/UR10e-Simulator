const net = require("net");

function sendMoveJCommand(joints, a = 1.2, v = 0.25) {
  return new Promise((resolve, reject) => {
    const client = new net.Socket();
    // const host = "192.168.232.128";
    // const port = 30002;
    const host = "172.17.0.2";
    const port = 6080;
    const command = `movej([${joints.join(",")}], a=${a}, v=${v})\n`;

    client.connect(port, host, () => {
      client.write(command);
    });

    client.on("data", (data) => {
      client.destroy();
      resolve(data.toString());
    });

    client.on("error", (err) => {
      reject(err);
    });

    client.on("close", () => {});
  });
}

module.exports = { sendMoveJCommand };
