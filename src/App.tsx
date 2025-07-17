import React, { useState, useEffect } from 'react';
import * as THREE from 'three';


import { loadURDFRobot } from './utils/urdfLoader';
import { defaultJointPose } from './utils/ur10eConfig';
import Navbar from './components/Navbar';
import RobotViewer from './components/RobotViewer';
import ControlPanel from './components/ControlPanel';
import PoseManager from './components/PoseManager';
import SequencePlayer from './components/SequencePlayer'; 
import { PoseProvider } from './context/PoseContext';
import type { URDFRobot } from 'urdf-loader';
import './App.css';

const App: React.FC = () => {
  const [robot, setRobot] = useState<URDFRobot | null>(null);
  const [jointAngles, setJointAngles] = useState<{ [jointName: string]: number }>({});
  const [isPoweredOn] = useState(false);

  

  useEffect(() => {
    loadURDFRobot(
      '/assets/ur10e.urdf',
      '/assets/meshes/',
      (loadedRobot) => {
        setRobot(loadedRobot);
        setJointAngles(defaultJointPose);
      }
    );
  }, []);

   
 



  const setJointValue = (jointName: string, angleDeg: number) => {
    if (!robot || !robot.joints[jointName] ) {
      return;
    }

    const joint = robot.joints[jointName];
    joint.setJointValue((angleDeg * Math.PI) / 180); // degrees → radians
    setJointAngles((prev) => ({ ...prev, [jointName]: angleDeg }));
  };

  



  return (
    
    <PoseProvider>

      <div className="app-container" >

        <Navbar />

        <div className="simulation-area" >
          <RobotViewer robot={robot as THREE.Group | null} />
        </div>  

        <div className="control-panel" >
          <ControlPanel robot={robot} jointAngles={jointAngles} setJointValue={setJointValue}  />
        </div>

        <div className="pose-manager" >
          <PoseManager robot={robot} jointAngles={jointAngles} setJointValue={setJointValue} isPoweredOn={isPoweredOn}/>
        </div>

        <div className="sequence-player" >
          <SequencePlayer robot={robot} setJointValue={setJointValue} isPoweredOn={isPoweredOn} />
        </div>

      </div>

    </PoseProvider>
    
  );
};

export default App;