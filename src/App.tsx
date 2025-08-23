import React, { useState, useEffect, useCallback, useRef } from "react";
import RobotViewer from "./components/RobotViewer";
import JointSliders from "./components/JointSliders";
import RobotSimulator from "./components/RobotSimulator";
import Navbar from "./components/Navbar";
import Loader from "./components/Loader";
import "./App.css";
import { sendJointAngles } from "./api/rtdeApi";
import type { URDFRobot } from 'urdf-loader';
import { loadURDFRobot } from './utils/urdfLoader';
import io from "socket.io-client";

const ANGLES_KEY = "robot_angles";

const App: React.FC = () => {
  const [robot, setRobot] = useState<URDFRobot | null>(null);
  
  // Robot joint angles
  const [angles, setAngles] = useState<number[]>(() => {
    const saved = localStorage.getItem(ANGLES_KEY);
    return saved ? JSON.parse(saved) : [0, 0.45, 1.57, 0, 0, 0];
  });

  // UI state
  const [loading, setLoading] = useState(true);
  const [isActive, setIsActive] = useState(false);
  const [isBrakeReleased, setIsBrakeReleased] = useState(false);
  const [lastUpdate, setLastUpdate] = useState<number>(0);
  const lastWebCommandRef = useRef<number>(0);
  const commandThrottleRef = useRef<any>(null);

  // Simplified scenario state (kept for compatibility)
  const [scenario] = useState<any[]>([]);

  // Persist angles to localStorage
  useEffect(() => {
    localStorage.setItem(ANGLES_KEY, JSON.stringify(angles));
  }, [angles]);

  // Load URDF robot
  useEffect(() => {
    loadURDFRobot(
      '/models/ur10e.urdf',
      '/models/meshes/',
      (loadedRobot) => {
        setRobot(loadedRobot);
      }
    );
  }, []);

  // Socket.IO setup for bidirectional communication
  useEffect(() => {
    const newSocket = io("http://localhost:3001", {
      reconnection: true,
      reconnectionDelay: 1000,
      reconnectionAttempts: 10,
      timeout: 20000
    });

    // Connection events
    newSocket.on("connect", () => {
      // Connected successfully
    });

    newSocket.on("disconnect", () => {
      // Disconnected from server
    });

    newSocket.on("connect_error", (error: any) => {
      console.error("Connection error:", error);
    });

    // Listen for URSim updates and apply them to web interface
    newSocket.on("robot_state_update", (data: { 
      joint_angles: number[], 
      robot_mode?: number,
      safety_mode?: number,
      timestamp?: number 
    }) => {
      // Convert timestamp from seconds to milliseconds if needed
      const timestamp = (data.timestamp || 0) * 1000;
      
      // Only apply robot updates if we haven't sent a web command very recently
      const timeSinceWebCommand = Date.now() - lastWebCommandRef.current;
      if (timeSinceWebCommand < 100) {
        return;
      }
      
      // Always apply updates from robot to avoid synchronization issues
      if (data.joint_angles && data.joint_angles.length === 6) {
        setAngles([...data.joint_angles]);
        setLastUpdate(timestamp);
      }
    });

    return () => {
      newSocket.disconnect();
    };
  }, []); // Remove dependencies to prevent reconnection loops

  // Simplified imports - remove connection status checking for now
  // useEffect(() => {
  //   const checkConnection = async () => {
  //     try {
  //       const status = await fetchConnectionStatus();
  //       // Connection checking disabled for simplicity
  //     } catch (error) {
  //       // Handle silently
  //     }
  //   };

  //   const interval = setInterval(checkConnection, 5000);
  //   checkConnection(); // Initial check

  //   return () => clearInterval(interval);
  // }, []);

  // Loading timer
  useEffect(() => {
    const timer = setTimeout(() => setLoading(false), 2000);
    return () => clearTimeout(timer);
  }, []);

  const handleToggleActive = useCallback(() => {
    setIsActive(prev => !prev);
    if (isActive) {
      setIsBrakeReleased(false);
    }
  }, [isActive]);

  const handleReleaseBrake = useCallback(() => {
    if (isActive) {
      setIsBrakeReleased(prev => !prev);
    }
  }, [isActive]);

  // Enhanced angle setter with proper throttling to prevent command flooding
  const setAnglesAndSend = useCallback(async (newAngles: number[]) => {
    // Always update local state for immediate visual feedback
    setAngles(newAngles);
    
    // Only send to robot if system is active and brakes are released
    if (!isActive || !isBrakeReleased) {
      return;
    }
    
    // Clear any existing throttle timer
    if (commandThrottleRef.current) {
      clearTimeout(commandThrottleRef.current);
    }
    
    // Throttle commands - only send after user stops adjusting for 150ms
    commandThrottleRef.current = setTimeout(async () => {
      const now = Date.now();
      
      // Additional check: don't flood with commands
      if (now - lastWebCommandRef.current < 200) {
        return;
      }
      
      // Record when we sent a web command
      lastWebCommandRef.current = now;
      
      try {
        await sendJointAngles(newAngles);
      } catch (error) {
        console.error("Failed to send joint angles:", error);
      }
    }, 150); // Wait 150ms after last slider change
    
  }, [isActive, isBrakeReleased]);

  if (loading) return <Loader />;

  // Convert angles array to object for RobotViewer
  const jointAngles = {
    'shoulder_pan_joint': (angles[0] * 180) / Math.PI,
    'shoulder_lift_joint': (angles[1] * 180) / Math.PI, 
    'elbow_joint': (angles[2] * 180) / Math.PI,
    'wrist_1_joint': (angles[3] * 180) / Math.PI,
    'wrist_2_joint': (angles[4] * 180) / Math.PI,
    'wrist_3_joint': (angles[5] * 180) / Math.PI
  };

  return (
    <div className="app-container">
      <div className="scene-container">
        <Navbar
          isActive={isActive}
          isBrakeReleased={isBrakeReleased}
          onToggleActive={handleToggleActive}
          onReleaseBrake={handleReleaseBrake}
        />
        
        <RobotViewer robot={robot as any} jointAngles={jointAngles} scenario={scenario} />
      </div>
      <div className="sidebar">
        <JointSliders 
          angles={angles} 
          setAngles={setAnglesAndSend}
          disabled={!isActive || !isBrakeReleased}
          powerStatus={{ isActive, isBrakeReleased }}
        />
        <RobotSimulator
          angles={angles}
          setAngles={setAnglesAndSend}
        />
      </div>
    </div>
  );
};

export default App;