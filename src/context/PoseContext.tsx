import React, { createContext, useContext, useState, useEffect } from 'react';
import { getPoseNames } from '../utils/PoseStorage';

const PoseContext = createContext<{
  poseNames: string[];
  setPoseNames: (names: string[]) => void;
  refreshPoses: () => void;
}>({
  poseNames: [],
  setPoseNames: () => {},
  refreshPoses: () => {},
});

export const PoseProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [poseNames, setPoseNames] = useState<string[]>([]);

  const refreshPoses = () => {
    setPoseNames(getPoseNames());
  };

  useEffect(() => {

    refreshPoses();
    

  }, []);

  return (
    <PoseContext.Provider value={{ poseNames, setPoseNames ,refreshPoses }}>
      {children}
    </PoseContext.Provider>
  );
};

export const usePoseContext = () => useContext(PoseContext);
