const { sendMoveJCommand } = require("../services/jointSocketService");

exports.moveJ = async (req, res) => {
  const { joints, a, v } = req.body;
  if (!Array.isArray(joints) || joints.length !== 6) {
    return res
      .status(400)
      .json({ error: "Les 6 valeurs des joints sont requises." });
  }
  try {
    
    const response = await sendMoveJCommand(joints, a, v);
    res.json({ success: true, response });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
};
