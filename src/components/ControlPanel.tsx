import React from "react";
import type { URDFRobot } from "urdf-loader";
import { JointConfig } from "../utils/ur10eConfig";
import '../styles/ControlPanel.css'; 
import { sendJointPose } from "../api/jointApi"; 

interface ControlPanelProps {
  robot: URDFRobot | null;
  jointAngles: { [jointName: string]: number };
  setJointValue: (jointName: string, angleDeg: number) => void;
}

const ControlPanel: React.FC<ControlPanelProps> = ({ robot, jointAngles, setJointValue }) => {
  if (!robot) return null;

  // Helper function to send the updated joint pose
  const handleJointChange = (jointName: string, value: number) => {
    setJointValue(jointName, value);

    // Create a new pose with updated joint value
    const updatedPose = {
      ...jointAngles,
      [jointName]: value,
    };
    
    // Send to backend
    sendJointPose(updatedPose)
      .then(() => console.log("Sent joint update for", jointName))
      .catch(err => console.error("Failed to send joint pose", err));
  };

  return (
    <div className="control-panel-container">
      <h3>Joints Controls</h3>
      {JointConfig.map(({ name, min, max }) => (
        <div key={name} className="control-group">
          <label htmlFor={name}>
            {name}: {jointAngles[name]?.toFixed(1) ?? 0}°
          </label>
          <div className="input-wrapper">
            <input
              type="range"
              id={name}
              min={min}
              max={max}
              step={1}
              value={jointAngles[name] ?? 0}
              onChange={(e) => {
                const value = parseFloat(e.target.value);
                handleJointChange(name, value);
              }}
            />
            <input
              type="number"
              min={min}
              max={max}
              step={1}
              value={jointAngles[name] ?? 0}
              onChange={(e) => {
                const value = parseFloat(e.target.value);
                if (!isNaN(value)) handleJointChange(name, value);
              }}
            />
          </div>
        </div>
      ))}
    </div>
  );
};

export default ControlPanel;
