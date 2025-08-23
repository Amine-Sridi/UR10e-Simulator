import React, { useRef, useEffect } from 'react';
import { Canvas } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import * as THREE from 'three';
import Table from './Table';

interface RobotViewerProps {
  robot: THREE.Group | null;
  jointAngles: { [jointName: string]: number }; 
  scenario?: any[];
  isMoving?: boolean;
}

const RobotViewer: React.FC<RobotViewerProps> = ({ robot, jointAngles }) => {
  const robotRef = useRef<THREE.Group>(null);

  
  useEffect(() => {
    if (robot && (robot as any).joints && jointAngles) {
      Object.entries(jointAngles).forEach(([name, angleDeg]) => {
        if ((robot as any).joints[name]) {
          
          (robot as any).joints[name].setJointValue((angleDeg * Math.PI) / 180);
        }
      });
    }
  }, [jointAngles, robot]);

  if (!robot) {
    return <div>Loading robot...</div>;
  }

  return (
    <Canvas shadows camera={{ position: [2.5, 3, 3.5], fov: 60 }}>
      <ambientLight intensity={0.4} />
      <directionalLight
        castShadow
        position={[5, 5, 5]}
        intensity={0.8}
        shadow-mapSize-width={1024}
        shadow-mapSize-height={1024}
      />
      <OrbitControls />
      <gridHelper args={[10, 30]} />
      <axesHelper args={[0.5]} />
      
      {/* Add the cylindrical pedestal that the robot stands on */}
      <Table />
      
      {/* Elevate the robot to sit on top of the cylinder */}
      <group ref={robotRef} position={[0, 1.0, 0]}>
        {robot && <primitive object={robot} />}
      </group>
    </Canvas>
  );
};

export default RobotViewer;