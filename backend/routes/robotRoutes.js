const express = require("express");
const router = express.Router();
const { sendRobotCommand } = require("../services/robotSocketService");

router.post("/poweron", async (req, res) => {
  try {
    const response = await sendRobotCommand("power on");
    res.json({ success: true, response });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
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
