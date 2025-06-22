
export const JointConfig = [
  { name: 'shoulder_pan_joint', min: -360, max: 360 },
  { name: 'shoulder_lift_joint', min: -360, max: 360},
  { name: 'elbow_joint', min: -180, max: 180 },
  { name: 'wrist_1_joint', min: -360, max: 360 },
  { name: 'wrist_2_joint', min: -360, max: 360 },
  { name: 'wrist_3_joint', min: -360, max: 360 },
];

export const defaultJointPose: { [jointName: string]: number } = {

  'shoulder_pan_joint': 0,
  'shoulder_lift_joint': -90,
  'elbow_joint': 90,
  'wrist_1_joint': 0,
  'wrist_2_joint': 90,
  'wrist_3_joint': 0
};

