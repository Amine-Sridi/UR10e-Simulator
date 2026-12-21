import { planTrajectory } from '../api/rtdeApi';

/**
 * Moves the robot along a collision-free, time-parametrized trajectory planned by the backend
 * (planning/serve.py: RRT-Connect + shortcutting + TOPP-RA within the UR10e limits, capped by speed [rad/s]
 * and acceleration [rad/s²]). Plays it back in real time; pause holds the clock, stop ends the motion.
 * Throws if no collision-free path exists: there is no straight-line fallback, since that could collide.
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
  if (from.every((a, i) => a === to[i])) return; // No movement needed

  const { t, q } = await planTrajectory(from, to, getSpeed(), getAcceleration());
  const stopped = () => (shouldStop && shouldStop()) || stopRequestedRef.current;

  let elapsed = 0; // trajectory time [s], only advances while not paused
  let last = performance.now();
  let k = 0;
  while (!stopped()) {
    await new Promise((resolve) => requestAnimationFrame(resolve));
    const now = performance.now();
    if (!pausedRef.current) elapsed += (now - last) / 1000;
    last = now;

    while (k < t.length - 2 && t[k + 1] <= elapsed) k++;
    const s = Math.min(1, Math.max(0, (elapsed - t[k]) / (t[k + 1] - t[k])));
    setAngles(q[k].map((a, j) => a + (q[k + 1][j] - a) * s));
    if (elapsed >= t[t.length - 1]) break;
  }
};
