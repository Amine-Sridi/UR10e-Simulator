import React, { useState } from 'react';
import PowerSettingsNewIcon from '@mui/icons-material/PowerSettingsNew';
import '../styles/Navbar.css';
import { powerOn, powerOff } from '../api/robotApi';
import { brakeRelease } from '../api/robotApi'; // Ensure this import matches your API structure

const Navbar: React.FC = () => {
  const [isPoweredOn, setIsPoweredOn] = useState(false);

  const handleTogglePower = async () => {
  try {
    if (!isPoweredOn) {
      await powerOn();       // sends "power on"
      await brakeRelease();  // sends "brake release"
    } else {
      await powerOff();
    }

    setIsPoweredOn(!isPoweredOn);
  } catch (err) {
    console.error("Power toggle failed:", err);
  }
};

  return (
    <div className="navbar">
      <div className="navbar-logo">
        <img src="/assets/Universal_robots.svg" alt="UR Logo" />
      </div>
      <h1 className="navbar-title">UR10e Simulator</h1>
      <button
        className={`power-button ${isPoweredOn ? 'on' : 'off'}`}
        onClick={handleTogglePower}
      >
        <PowerSettingsNewIcon />
        <span>{isPoweredOn ? 'Power Off' : 'Power On'}</span>
      </button>
    </div>
  );
};

export default Navbar;
