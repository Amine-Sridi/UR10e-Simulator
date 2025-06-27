import React from "react";
import type { URDFRobot } from "urdf-loader";
import { JointConfig } from "../utils/ur10eConfig";
import '../styles/ControlPanel.css'; 
import socket from "../utils/socket";

interface ControlPanelProps {
  robot: URDFRobot | null;
  jointAngles: { [jointName: string]: number };
  setJointValue: (jointName: string, angleDeg: number) => void;
}

const ControlPanel: React.FC<ControlPanelProps> = ({ robot, jointAngles, setJointValue }) => {
  if (!robot) return null;
  socket.emit("sendPose", jointAngles);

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
              onChange={(e) => setJointValue(name, parseFloat(e.target.value))}
            />
            <input
              type="number"
              min={min}
              max={max}
              step={1}
              value={jointAngles[name] ?? 0}
              onChange={(e) => {
                const value = parseFloat(e.target.value);
                if (!isNaN(value)) setJointValue(name, value);
              }}
            />
          </div>
        </div>
      ))}
    </div>
  );
};

export default ControlPanel;
