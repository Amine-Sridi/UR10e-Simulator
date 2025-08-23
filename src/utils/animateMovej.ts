/**
 * Advanced animation function for joint movements with acceleration curves
 */
export const animateMovej = async (
  from: number[],
  to: number[],
  setAngles: (angles: number[]) => void,
  getSpeed: () => number,
  getAcceleration: () => number,
  shouldStop: () => boolean,
  pausedRef: React.RefObject<boolean>,
  stopRequestedRef: React.RefObject<boolean>
): Promise<void> => {
  const steps = 30;
  const maxDelta = Math.max(...from.map((a, i) => Math.abs(to[i] - a)));
  
  if (maxDelta === 0) return; // No movement needed
  
  const speed = getSpeed();
  const acceleration = getAcceleration();
  
  // Calculate movement profile with acceleration/deceleration
  const timeToMaxSpeed = speed / acceleration;
  const distanceAccel = 0.5 * acceleration * Math.pow(timeToMaxSpeed, 2);
  
  let totalTime;
  if (distanceAccel * 2 > maxDelta) {
    // Pure acceleration/deceleration (triangular profile)
    totalTime = 2 * Math.sqrt(maxDelta / acceleration);
  } else {
    // Trapezoidal profile (accel, constant speed, decel)
    const distanceConst = maxDelta - 2 * distanceAccel;
    totalTime = 2 * timeToMaxSpeed + distanceConst / speed;
  }
  
  const duration = totalTime * 1000; // Convert to milliseconds
  const stepDuration = duration / steps;
  
  for (let i = 1; i <= steps; i++) {
    if (shouldStop && shouldStop()) break;
    if (stopRequestedRef.current) break;
    
    // Wait for pause to be released
    while (pausedRef.current && !stopRequestedRef.current) {
      await new Promise(resolve => setTimeout(resolve, 10));
    }
    
    if (stopRequestedRef.current) break;
    
    // Interpolate angles
    const progress = i / steps;
    const newAngles = from.map((a, j) => a + (to[j] - a) * progress);
    setAngles(newAngles);
    
    await new Promise((resolve) => setTimeout(resolve, stepDuration));
  }
};
