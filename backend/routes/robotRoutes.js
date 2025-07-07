const express = require("express");
const router = express.Router();
const { sendRobotCommand } = require("../services/robotSocketService");

router.post("/poweron", async (req, res) => {
  try {
    const powerResponse = await sendRobotCommand("power on");

    // Wait a short moment, then send brake release
    setTimeout(async () => {
      try {
        const brakeResponse = await sendRobotCommand("brake release");
        res.json({ success: true, power: powerResponse, brake: brakeResponse });
      } catch (err) {
        res.status(500).json({ success: false, error: "Brake release failed: " + err.message });
      }
    }, 1000); // wait 1s before brake release (URSim needs a moment to be ready)
    
  } catch (err) {
    res.status(500).json({ success: false, error: "Power on failed: " + err.message });
  }
});

router.post("/poweroff", async (req, res) => {
  try {
    const response = await sendRobotCommand("power off");
    res.json({ success: true, response });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

router.post("/brakerelease", async (req, res) => {
  try {
    const response = await sendRobotCommand("brake release");
    res.json({ success: true, response });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

module.exports = router;
