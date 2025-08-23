/**
 * Wait function that can be paused and stopped
 */
export const waitWithPause = (
  duration: number,
  pausedRef: React.RefObject<boolean>,
  stopRequestedRef: React.RefObject<boolean>
): Promise<void> => {
  return new Promise((resolve) => {
    let elapsed = 0;
    const interval = 10; // Check every 10ms
    
    const timer = setInterval(() => {
      if (stopRequestedRef.current) {
        clearInterval(timer);
        resolve();
        return;
      }
      
      if (!pausedRef.current) {
        elapsed += interval;
        if (elapsed >= duration) {
          clearInterval(timer);
          resolve();
        }
      }
    }, interval);
  });
};
