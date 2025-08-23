import { useState } from 'react';
import type { JointAngles, Scenario } from '../types';
import { STORAGE_KEYS, DEFAULT_JOINT_POSE } from '../constants';

export const useLocalStorage = <T>(key: string, initialValue: T) => {
  const [storedValue, setStoredValue] = useState<T>(() => {
    try {
      const item = localStorage.getItem(key);
      return item ? JSON.parse(item) : initialValue;
    } catch {
      return initialValue;
    }
  });

  const setValue = (value: T | ((val: T) => T)) => {
    try {
      const valueToStore = value instanceof Function ? value(storedValue) : value;
      setStoredValue(valueToStore);
      localStorage.setItem(key, JSON.stringify(valueToStore));
    } catch {
      // Silently fail
    }
  };

  return [storedValue, setValue] as const;
};

export const useRobotSettings = () => {
  const [jointAngles, setJointAngles] = useLocalStorage<JointAngles>(
    STORAGE_KEYS.ANGLES, 
    DEFAULT_JOINT_POSE
  );
  
  const [scenario, setScenario] = useLocalStorage<Scenario>(
    STORAGE_KEYS.SCENARIO, 
    []
  );

  return {
    jointAngles,
    setJointAngles,
    scenario,
    setScenario
  };
};
