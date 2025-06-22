import React, {useEffect ,useState, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';

interface TCPPathLineProps {
  robot: THREE.Group | null;
  isMoving: boolean ;
}

const TCPPathLine: React.FC<TCPPathLineProps> = ({ robot, isMoving}) => {
  const [points, setPoints] = useState<THREE.Vector3[]>([]);
  const groupRef = useRef<THREE.Group>(null);

  isMoving = true;
  useFrame(() => {
    
    if (!robot || !isMoving) return;

    const tcp = robot.getObjectByName('tool0'); 
    
    if (tcp) {
      const position = new THREE.Vector3();
      tcp.getWorldPosition(position);
      setPoints(prev => [...prev.slice(-1000), position.clone()]); 
    }
  });

  useEffect(() => {
    
  if (isMoving) {
    const interval = setInterval(() => {
      const tcp = robot?.getObjectByName('tool0'); 
      if (tcp) {
        const position = tcp.getWorldPosition(new THREE.Vector3());
        const point = position.clone();
        
        setPoints(prev => {
          const newPoints = [...prev, point];
          
          localStorage.setItem('savedPath', JSON.stringify(newPoints.map(p => ({ x: p.x, y: p.y, z: p.z }))));
          return newPoints;
        });
      }
    }, 100); 

    return () => clearInterval(interval);
  }
}, [isMoving, robot]);



  
  return (
    
    <group ref={groupRef}>
      {points.map((pos, i) => (
        <mesh key={i} position={pos}>
          <sphereGeometry args={[0.01, 8, 8]} />
          <meshBasicMaterial color="blue" />
        </mesh>
      ))}
    </group>
  );
};

export default TCPPathLine;
