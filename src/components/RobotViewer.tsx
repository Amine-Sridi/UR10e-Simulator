import React, { useRef, useState } from 'react';
import { Canvas } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import * as THREE from 'three';
import TCPPathLine from './TCPPathLine';


interface RobotViewerProps {
  robot: THREE.Group | null;
  isMoving?: boolean;
}

const RobotViewer: React.FC<RobotViewerProps> = ({ robot }) => {
  const robotRef = useRef<THREE.Group>(null);
  const [isMoving] = useState(false);


  if (!robot) {
    return <div>Loading robot...</div>; // Show a loading message if robot is not loaded
  }

  

  return (
    <Canvas shadows camera={{ position: [1.5, 2, 2.5], fov: 50 }}>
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

      {/* Render robot */}
      <group ref={robotRef}>
        {robot && <primitive object={robot} />} {/* Ensure the robot is rendered */}
      </group>

      {/* Path line */}
      <TCPPathLine robot={robot} isMoving={isMoving} />
    </Canvas>
  );
};

export default RobotViewer;
