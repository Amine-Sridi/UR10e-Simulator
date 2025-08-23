import * as THREE from 'three';

// Joint and Robot Types
export interface JointAngles {
  [jointName: string]: number;
}

export interface JointAnglesArray extends Array<number> {}

// 6DOF Pose (position + orientation)
export interface Pose6D {
  x: number;
  y: number;
  z: number;
  rx: number;
  ry: number;
  rz: number;
}

// Robot State Types
export interface RobotState {
  joint_angles: number[];
  tcp_pose?: number[];
  timestamp?: number;
  is_moving?: boolean;
}

// Connection Status Types
export type ConnectionStatus = 'connected' | 'connecting' | 'disconnected';

// Robot Power Status Types
export interface PowerStatus {
  isActive: boolean;
  isBrakeReleased: boolean;
}

// Scenario Types
export interface ScenarioItem {
  id: string;
  type: 'pose' | 'wait' | 'grip' | 'move';
  name: string;
  data?: {
    angles?: number[];
    duration?: number;
    speed?: number;
    action?: string;
  };
}

export interface Scenario extends Array<ScenarioItem> {}

// API Response Types
export interface ApiResponse<T = any> {
  success: boolean;
  data?: T;
  error?: string;
}

// Component Props Types
export interface NavbarProps {
  isActive: boolean;
  isBrakeReleased: boolean;
  onToggleActive: () => void;
  onReleaseBrake: () => void;
}

export interface JointSlidersProps {
  angles: number[];
  setAngles: (angles: number[]) => void;
}

export interface RobotSimulatorProps {
  angles: number[];
  setAngles: (angles: number[]) => void;
  scenario?: Scenario;
  setScenario?: (scenario: Scenario) => void;
}

export interface RobotViewerProps {
  robot: THREE.Group | null;
  jointAngles: JointAngles;
  scenario?: Scenario;
  isMoving?: boolean;
}

// Socket Event Types
export interface SocketEvents {
  connect: () => void;
  disconnect: (reason: string) => void;
  connect_error: (error: Error) => void;
  robot_state_update: (data: RobotState) => void;
}
