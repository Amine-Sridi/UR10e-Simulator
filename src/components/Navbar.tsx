import React from 'react';
import type { NavbarProps } from '../types';
import '../styles/components/Navbar.css';

const Navbar: React.FC<NavbarProps> = ({ 
  isActive, 
  isBrakeReleased, 
  onToggleActive, 
  onReleaseBrake 
}) => {
  return (
    <nav className="navbar">
      <img
        src="/Universal_robots.svg"
        alt="Universal Robots Logo"
        className="navbar-logo-img"
      />
      <div className="navbar-logo-text">Universal Robots UR10e</div>
      <div className="navbar-power-group">
        <img
          src="/power.svg"
          alt="power icon"
          className="navbar-pawer-icon"
          onClick={onToggleActive}
          style={{ cursor: "pointer" }}
        />
        <div
          className={
            "navbar-power-text" +
            (isActive
              ? " navbar-power-text--active"
              : " navbar-power-text--inactive")
          }
        >
          {isActive
            ? `UR10e Robot Activated${
                isBrakeReleased ? " (Brakes released)" : ""
              }`
            : "UR10e robot not activated"}
        </div>
        {isActive && !isBrakeReleased && (
          <div>
            <button
              className="scenario-button"
              style={{
                background: "#22c55e",
                color: "white",
                marginLeft: "20px",
                marginTop: "4px",
              }}
              onClick={onReleaseBrake}
            >
              Brake release
            </button>
          </div>
        )}
      </div>
    </nav>
  );
};

export default Navbar;
