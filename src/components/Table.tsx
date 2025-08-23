import React from 'react';

interface TableProps {
  position?: [number, number, number];
  rotation?: [number, number, number];
}

const Table: React.FC<TableProps> = ({ 
  position = [0, 0, 0], 
  rotation = [0, 0, 0] 
}) => (
  <group position={position} rotation={rotation}>
    {/* Cylindrical pedestal that matches robot base diameter and elevates it */}
    <mesh position={[0, 0.5, 0]}>
      <cylinderGeometry args={[0.095, 0.095, 1.0, 32]} />
      <meshStandardMaterial color="#55556b" />
    </mesh>
  </group>
);

export default Table;
