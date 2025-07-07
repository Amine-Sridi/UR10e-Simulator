import React, { useState } from 'react';
import { Button } from '@mui/material'; 
import type { URDFRobot } from 'urdf-loader';
import { savePose, loadPose, getPoseNames, deletePose } from '../utils/PoseStorage';
import '../styles/PoseManager.css'; 
import { usePoseContext } from '../context/PoseContext'; 
import { sendJointPose } from '../api/jointApi';

interface PoseManagerProps {
  robot: URDFRobot | null;
  jointAngles: { [jointName: string]: number };
  setJointValue: (jointName: string, angleDeg: number) => void;
  isPoweredOn: boolean; 
}

type Pose = Record<string, number>; // { jointName: angleInDeg }

const PoseManager: React.FC<PoseManagerProps> = ({ robot, jointAngles, setJointValue}) => {
  const [poseName, setPoseName] = useState('');
  const [poseList, setPoseList] = useState<string[]>(getPoseNames());
  const { refreshPoses } = usePoseContext();
  const manipulableJoints = [
    "shoulder_pan_joint",
    "shoulder_lift_joint",
    "elbow_joint",
    "wrist_1_joint",
    "wrist_2_joint",
    "wrist_3_joint",
  ];
  

  const Save = () => {
    if (!robot) return;

    const currentPose: Pose = {};
    for (const jointName in robot.joints) {
      if (manipulableJoints.includes(jointName)) { // Filter only the manipulable joints
        const joint = robot.joints[jointName];
        currentPose[jointName] = (Number(joint.jointValue) ?? 0) * (180 / Math.PI); // radians → degrees
      }
    }

    savePose(poseName, currentPose);
    setPoseList(getPoseNames());
    refreshPoses();

  };

  const remove = (name: string) => {
    deletePose(name);
    setPoseList(getPoseNames());
    refreshPoses();
  };

  const Load = (name: string) => {
  const savedPose = loadPose(name);
  if (!robot || !savedPose) return;

  const filteredPose = Object.entries(savedPose)
    .filter(([joint]) => manipulableJoints.includes(joint))
    .reduce((acc, [joint, angle]) => {
      acc[joint] = angle;
      return acc;
    }, {} as Pose);

  if (filteredPose) {
    sendJointPose(filteredPose)
      .then(() => console.log("Pose sent to robot"))
      .catch(err => console.error("Failed to send pose", err));

    animateToPose(jointAngles, filteredPose, 2000);
  }
};

  const Reset = () => {
    if (!robot) return;

    for (const jointName in robot.joints) {
      setJointValue(jointName, 0);
    }
  };

  // Function to animate the transition between two poses
  const animateToPose = (
    currentPose: Pose,
    targetPose: Pose,
    duration = 1000
  ) => {
    const startTime = performance.now();

    const animate = (time: number) => {
      const elapsed = time - startTime;
      const t = Math.min(elapsed / duration, 1); // normalize time

      for (const jointName in targetPose) {
        const start = currentPose[jointName] ?? 0;
        const end = targetPose[jointName];
        const interpolated = start + (end - start) * t;
        setJointValue(jointName, interpolated);
      }

      if (t < 1) {
        requestAnimationFrame(animate);
      }
    };

    requestAnimationFrame(animate);
  };

  return (
    <div className="pose-manager-container">
      <h3 className="pose-manager-title">Pose Manager</h3>
      <div className="pose-manager-controls">
        <input
          type="text"
          value={poseName}
          onChange={(e) => setPoseName(e.target.value)}
          className="pose-manager-input"
          placeholder="Enter pose name"
        />
        <button onClick={Save} className="pose-manager-button">Save Pose</button>
      </div>

      <div className="pose-manager-list">
        {poseList.map((name: string) => (
          <div className="pose-manager-item" key={name}>
            <span className="pose-manager-name">{name}</span>
            <div className="pose-manager-actions">
              <button onClick={() => Load(name)}>Load</button>
              <button onClick={() => remove(name)}>Delete</button>
            </div>
          </div>
        ))}
      </div>

      <Button onClick={Reset}>Reset</Button>
    </div>
  );
};

export default PoseManager;