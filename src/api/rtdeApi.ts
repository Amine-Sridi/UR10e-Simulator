const BASE_URL = "http://localhost:3001/api/rtde";

// Optimized request handling
let rtdeRequestQueue: Array<() => Promise<any>> = [];
let isRtdeProcessing = false;
let lastJointAngles: number[] | null = null;
let lastSendTime = 0;

async function processRtdeQueue() {
  if (isRtdeProcessing || rtdeRequestQueue.length === 0) return;
  
  isRtdeProcessing = true;
  
  while (rtdeRequestQueue.length > 0) {
    const request = rtdeRequestQueue.shift();
    if (request) {
      try {
        await request();
        // Reduced delay for smoother updates
        await new Promise(resolve => setTimeout(resolve, 30));
      } catch (error) {
        console.warn('RTDE request failed:', error);
      }
    }
  }
  
  isRtdeProcessing = false;
}

// Fetch the latest robot state (joint angles, etc.)
export async function fetchRobotState() {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 3000); // Reduced timeout

  try {
    const response = await fetch(`${BASE_URL}/state`, {
      signal: controller.signal,
      headers: {
        'Cache-Control': 'no-cache'
      }
    });
    clearTimeout(timeoutId);
    
    if (!response.ok) {
      throw new Error(`Failed to fetch robot state: ${response.status} ${response.statusText}`);
    }
    return response.json();
  } catch (error) {
    clearTimeout(timeoutId);
    if (error instanceof Error && error.name === 'AbortError') {
      throw new Error("Robot state fetch timeout");
    }
    throw error;
  }
}

// Fetch connection status with enhanced details
export async function fetchConnectionStatus() {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 2000);

  try {
    const response = await fetch(`${BASE_URL}/status`, {
      signal: controller.signal,
      headers: {
        'Cache-Control': 'no-cache'
      }
    });
    clearTimeout(timeoutId);
    
    if (!response.ok) {
      throw new Error(`Failed to fetch connection status: ${response.status} ${response.statusText}`);
    }
    return response.json();
  } catch (error) {
    clearTimeout(timeoutId);
    if (error instanceof Error && error.name === 'AbortError') {
      throw new Error("Connection status fetch timeout");
    }
    throw error;
  }
}

// Plan a collision-free, time-parametrized trajectory (t [s], q [rad] rows) between two configurations
export async function planTrajectory(from: number[], to: number[], speed: number, acceleration: number): Promise<{ t: number[]; q: number[][]; duration: number }> {
  const response = await fetch(`${BASE_URL}/plan`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ from, to, speed, acceleration }),
  });
  const body = await response.json();
  if (!response.ok) throw new Error(`Planning failed: ${body.error ?? response.status}`);
  return body;
}

// Send joint angles with improved error handling and throttling
export async function sendJointAngles(jointAngles: number[], speed?: number, acceleration?: number) {
  return new Promise((resolve, reject) => {
    const executeRtdeRequest = async () => {
      const now = Date.now();
      
      // Improved throttling - only skip if angles are very similar and recent
      if (lastJointAngles && 
          lastJointAngles.length === jointAngles.length &&
          lastJointAngles.every((angle, i) => Math.abs(angle - jointAngles[i]) < 0.005) &&
          (now - lastSendTime) < 100) {
        resolve({ success: true, message: "Joint angles change too small, skipping" });
        return;
      }

      // Enhanced validation
      if (!Array.isArray(jointAngles) || jointAngles.length !== 6) {
        reject(new Error("Joint angles must be an array of 6 numbers"));
        return;
      }

      for (let i = 0; i < jointAngles.length; i++) {
        if (typeof jointAngles[i] !== 'number' || isNaN(jointAngles[i])) {
          reject(new Error(`Joint ${i} must be a valid number`));
          return;
        }
        if (Math.abs(jointAngles[i]) > 2 * Math.PI) {
          reject(new Error(`Joint ${i} angle ${jointAngles[i]} exceeds safe limits`));
          return;
        }
      }

      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 3000);

      try {
        const requestBody: any = { joint_angles: jointAngles };
        if (speed !== undefined) requestBody.speed = speed;
        if (acceleration !== undefined) requestBody.acceleration = acceleration;

        const response = await fetch(`${BASE_URL}/joint-angles`, {
          method: "POST",
          headers: { 
            "Content-Type": "application/json",
            "Cache-Control": "no-cache"
          },
          body: JSON.stringify(requestBody),
          signal: controller.signal
        });
        
        clearTimeout(timeoutId);
        
        if (!response.ok) {
          const errorData = await response.json().catch(() => ({ error: "Unknown error" }));
          throw new Error(errorData.error || `HTTP ${response.status}: ${response.statusText}`);
        }
        
        const result = await response.json();
        lastJointAngles = [...jointAngles];
        lastSendTime = now;
        resolve(result);
      } catch (error) {
        clearTimeout(timeoutId);
        if (error instanceof Error && error.name === 'AbortError') {
          reject(new Error("Joint angles send timeout - RTDE may be unresponsive"));
        } else {
          reject(new Error(`Failed to send joint angles: ${error}`));
        }
      }
    };

    rtdeRequestQueue.push(executeRtdeRequest);
    processRtdeQueue();
  });
}

// Emergency stop function
export async function emergencyStop() {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 2000);

  try {
    const response = await fetch(`${BASE_URL}/emergency-stop`, {
      method: "POST",
      headers: { 
        "Content-Type": "application/json"
      },
      signal: controller.signal
    });
    
    clearTimeout(timeoutId);
    
    if (!response.ok) {
      const errorData = await response.json().catch(() => ({ error: "Unknown error" }));
      throw new Error(errorData.error || `HTTP ${response.status}: ${response.statusText}`);
    }
    
    return response.json();
  } catch (error) {
    clearTimeout(timeoutId);
    if (error instanceof Error && error.name === 'AbortError') {
      throw new Error("Emergency stop timeout");
    }
    throw error;
  }
}