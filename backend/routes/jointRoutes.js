const express = require("express");
const router = express.Router();
const jointController = require("../controllers/jointController");

router.post("/movej", jointController.moveJ);

module.exports = router;