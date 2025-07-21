import React, { useRef, useState, useEffect } from 'react';
import { Canvas } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import * as THREE from 'three';
import TCPPathLine from './TCPPathLine';

interface RobotViewerProps {
  robot: THREE.Group | null;
  jointAngles: { [jointName: string]: number }; // Add this prop
  isMoving?: boolean;
}

const RobotViewer: React.FC<RobotViewerProps> = ({ robot, jointAngles }) => {
  const robotRef = useRef<THREE.Group>(null);
  const [isMoving] = useState(false);

  // Update robot joints when jointAngles change
  useEffect(() => {
    if (robot && (robot as any).joints && jointAngles) {
      Object.entries(jointAngles).forEach(([name, angleDeg]) => {
        if ((robot as any).joints[name]) {
          // Convert degrees to radians if needed
          (robot as any).joints[name].setJointValue((angleDeg * Math.PI) / 180);
        }
      });
    }
  }, [jointAngles, robot]);

  if (!robot) {
    return <div>Loading robot...</div>;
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
        {robot && <primitive object={robot} />}
      </group>

      {/* Path line */}
      <TCPPathLine robot={robot} isMoving={isMoving} />
    </Canvas>
  );
};

export default RobotViewer;