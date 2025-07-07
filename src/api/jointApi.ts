export async function sendJointPose(jointAngles: { [joint: string]: number }) {
  const orderedJoints = [
    "shoulder_pan_joint",
    "shoulder_lift_joint",
    "elbow_joint",
    "wrist_1_joint",
    "wrist_2_joint",
    "wrist_3_joint",
  ];

  const jointsInRadians = orderedJoints.map(joint => {
    const angleDeg = jointAngles[joint] ?? 0;
    return (angleDeg * Math.PI) / 180;
  });

  const body = {
    joints: jointsInRadians,
    a: 1.2,  // acceleration
    v: 0.25, // velocity
  };

  const response = await fetch("http://localhost:3001/api/joint/movej", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
  });

  if (!response.ok) {
    throw new Error("Failed to send joint pose");
  }

  return await response.json();
}
