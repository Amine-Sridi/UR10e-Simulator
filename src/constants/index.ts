// Robot Configuration Constants
export const JOINT_NAMES = [
  "shoulder_pan_joint",
  "shoulder_lift_joint",
  "elbow_joint",
  "wrist_1_joint",
  "wrist_2_joint",
  "wrist_3_joint"
] as const;

export const JOINT_DISPLAY_NAMES = [
  "Base",
  "Shoulder",
  "Elbow", 
  "Wrist 1",
  "Wrist 2",
  "Wrist 3"
] as const;

// Default Joint Poses (in degrees)
export const DEFAULT_JOINT_POSE = {
  shoulder_pan_joint: 0,
  shoulder_lift_joint: -90,
  elbow_joint: 0,
  wrist_1_joint: -90,
  wrist_2_joint: 0,
  wrist_3_joint: 0
} as const;

// Predefined Robot Poses (in degrees)
export const PREDEFINED_POSES = [
  { name: 'Home', angles: [0, -90, 0, -90, 0, 0] },
  { name: 'Ready', angles: [0, -45, -90, -45, 0, 0] },
  { name: 'Pick', angles: [90, -60, -60, -60, 0, 0] },
  { name: 'Place', angles: [-90, -60, -60, -60, 0, 0] },
  { name: 'Inspect', angles: [0, -30, -90, -60, 0, 0] },
  { name: 'Transport', angles: [0, -45, -45, -90, 0, 0] }
] as const;

// Local Storage Keys
export const STORAGE_KEYS = {
  SCENARIO: 'robot_scenario',
  ANGLES: 'robot_angles',
  SETTINGS: 'robot_settings'
} as const;

// API Configuration
export const API_CONFIG = {
  BASE_URL: 'http://localhost:3001',
  SOCKET_URL: 'http://localhost:3001',
  ENDPOINTS: {
    ROBOT_STATE: '/api/robot/state',
    JOINT_ANGLES: '/api/robot/joints',
    POWER_ON: '/api/robot/power-on',
    POWER_OFF: '/api/robot/power-off',
    BRAKE_RELEASE: '/api/robot/brake-release'
  }
} as const;

// Socket Configuration
export const SOCKET_CONFIG = {
  RECONNECTION: true,
  RECONNECTION_DELAY: 1000,
  RECONNECTION_ATTEMPTS: 10,
  TIMEOUT: 20000
} as const;

// Animation and Timing Constants
export const TIMING = {
  LOADING_SCREEN_DURATION: 2000,
  POSE_TRANSITION_DURATION: 2000,
  STATUS_PULSE_DURATION: 2000,
  BRAKE_PULSE_DURATION: 1500
} as const;

// Joint Limits (in degrees)
export const JOINT_LIMITS = {
  MIN: -180,
  MAX: 180,
  STEP: 0.1
} as const;

// UI Constants
export const UI_CONSTANTS = {
  SIDEBAR_WIDTH: 380,
  NAVBAR_HEIGHT: 80,
  MOBILE_BREAKPOINT: 768,
  TABLET_BREAKPOINT: 1024
} as const;
