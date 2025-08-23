import React from "react";
import "../styles/components/JointSliders.css";
import Table from "./Table";
import { sendJointAngles } from "../api/rtdeApi";

interface JointSlidersProps {
  angles: number[];
  setAngles: (angles: number[]) => void;
  disabled?: boolean;
  powerStatus?: {
    isActive: boolean;
    isBrakeReleased: boolean;
  };
}

// Animation function to interpolate angles
const animateMovej = async (
  from: number[],
  to: number[],
  setAngles: (angles: number[]) => void,
  getSpeed: () => number,
  getAcceleration: () => number,
  _baseDuration = 1000,
  shouldStop: () => boolean,
  _pausedRef: React.MutableRefObject<boolean>,
  _stopRequestedRef: React.MutableRefObject<boolean>
) => {
  const steps = 30;
  const maxDelta = Math.max(...from.map((a, i) => Math.abs(to[i] - a)));
  const speed = getSpeed();
  const acceleration = getAcceleration();
  const timeToMaxSpeed = speed / acceleration;
  const distanceAccel = 0.5 * acceleration * Math.pow(timeToMaxSpeed, 2);
  let totalTime;
  if (distanceAccel * 2 > maxDelta) {
    totalTime = 2 * Math.sqrt(maxDelta / acceleration);
  } else {
    const distanceConst = maxDelta - 2 * distanceAccel;
    totalTime = 2 * timeToMaxSpeed + distanceConst / speed;
  }
  const duration = totalTime * 1000;
  for (let i = 1; i <= steps; i++) {
    if (shouldStop && shouldStop()) break;
    setAngles(from.map((a, j) => a + (to[j] - a) * (i / steps)));
    await new Promise((res) => setTimeout(res, duration / steps));
  }
};

const JointSliders: React.FC<JointSlidersProps> = ({ 
  angles, 
  setAngles, 
  disabled = false, 
  powerStatus 
}) => {
  const jointNames = [
    "Base Rotation",
    "Shoulder",
    "Elbow",
    "Wrist 1",
    "Wrist 2",
    "Wrist 3",
  ];

  const jointLimits = [
    { min: -Math.PI, max: Math.PI },
    { min: -Math.PI, max: Math.PI },
    { min: -Math.PI, max: Math.PI },
    { min: -Math.PI, max: Math.PI },
    { min: -Math.PI, max: Math.PI },
    { min: -Math.PI, max: Math.PI },
  ];

  const handleAngleChange = (index: number, value: string) => {
    if (disabled) {
      return;
    }
    
    const updated = [...angles];
    const newValue = parseFloat(value);
    const { min, max } = jointLimits[index];

    updated[index] = Math.max(min, Math.min(max, newValue));
    
    // Use requestAnimationFrame for smoother UI updates
    requestAnimationFrame(() => {
      setAngles(updated);
      sendJointAngles(updated);
    });
  };

  const defaultAngles = [0, 0.45, 1.57, 0, 0, 0];

  const handleReset = (index: number) => {
    if (disabled) {
      return;
    }
    
    const updated = [...angles];
    updated[index] = defaultAngles[index];
    setAngles(updated);
  };

  const handleResetAll = async () => {
    if (disabled) {
      return;
    }
    
    await animateMovej(
      angles,
      defaultAngles,
      setAngles,
      () => 1, // speed
      () => 1, // acceleration
      1000,
      () => false, // no stop requested
      { current: false }, // no pause
      { current: false } // no stop
    );
  };

  const radiansToDegrees = (rad: number) => ((rad * 180) / Math.PI).toFixed(1);

  return (
    <div
      className="joint-sliders-container"
      role="region"
      aria-label="Robot Joint Control Panel"
    >
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
        }}
      >
        <h2>Joint Control</h2>
        {powerStatus && (
          <div style={{ 
            fontSize: "0.9em", 
            color: disabled ? "#ef4444" : "#22c55e",
            fontWeight: "bold"
          }}>
            {!powerStatus.isActive 
              ? "⚡ Robot Off" 
              : !powerStatus.isBrakeReleased 
                ? "🔒 Brakes Engaged" 
                : "✅ Ready"}
          </div>
        )}
      </div>

      <button
        type="button"
        className="reset-all-button"
        onClick={handleResetAll}
        disabled={disabled}
        style={{
          opacity: disabled ? 0.5 : 1,
          cursor: disabled ? 'not-allowed' : 'pointer'
        }}
      >
        Reset all
      </button>

      {angles.map((angle, index) => (
        <div key={index} className="joint-slider">
          <label htmlFor={`joint-${index}`}>{jointNames[index]}</label>
          <input
            id={`joint-${index}`}
            type="range"
            min={jointLimits[index].min}
            max={jointLimits[index].max}
            step={0.01}
            value={angle}
            onChange={(e) => handleAngleChange(index, e.target.value)}
            disabled={disabled}
            aria-label={`Control ${jointNames[index]}`}
            aria-valuemin={jointLimits[index].min}
            aria-valuemax={jointLimits[index].max}
            aria-valuenow={angle}
            aria-valuetext={`${angle.toFixed(2)} radians (${radiansToDegrees(
              angle
            )} degrees)`}
            title={`${angle.toFixed(2)} radians (${radiansToDegrees(
              angle
            )} degrees)`}
            style={{
              opacity: disabled ? 0.5 : 1,
              cursor: disabled ? 'not-allowed' : 'pointer'
            }}
          />
          <div className="value-display">
            <span className="current-value">
              {angle.toFixed(2)} rad ({radiansToDegrees(angle)}°)
            </span>
            <span className="limits">
              {jointLimits[index].min.toFixed(1)}° to{" "}
              {jointLimits[index].max.toFixed(1)}°
            </span>
            <button
              type="button"
              className="reset-button"
              onClick={() => handleReset(index)}
              disabled={disabled}
              style={{
                opacity: disabled ? 0.5 : 1,
                cursor: disabled ? 'not-allowed' : 'pointer'
              }}
            >
              Reset
            </button>
          </div>
        </div>
      ))}

      {/* Add cylindrical pedestal */}
      <div className="table-container" style={{ marginTop: "20px" }}>
        <Table />
      </div>
    </div>
  );
};

export default JointSliders;
