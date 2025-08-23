const express = require("express");
const router = express.Router();
const rtdeController = require("../controllers/rtdeController");

// Get the latest robot state (joint angles, etc.)
router.get("/state", rtdeController.getState);

// Get connection status
router.get("/status", rtdeController.getConnectionStatus);

// Set joint angles (or send other RTDE commands)
router.post("/joint-angles", rtdeController.setJointAngles);

// Emergency stop
router.post("/emergency-stop", rtdeController.emergencyStop);

module.exports = router;