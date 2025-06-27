
export type Pose = { [jointName: string]: number };


export const animateToPose = (
  currentPose: Pose,
  targetPose: Pose,
  setJointValue: (jointName: string, angleDeg: number) => void,
  duration = 2000,
  onComplete?: () => void,
) => {
  
    const startTime = performance.now();

    const animate = (time: number) => {
      const elapsed = time - startTime;
      const t = Math.min(elapsed / duration, 1);

      for (const jointName in targetPose) {
        const start = currentPose[jointName] ?? 0;
        const end = targetPose[jointName];
        const interpolated = start + (end - start) * t;
        setJointValue(jointName, interpolated);
      }

      if (t < 1) {
        
        requestAnimationFrame(animate);
      } else {
        
        onComplete?.();
      }
    };

    requestAnimationFrame(animate);
  };
