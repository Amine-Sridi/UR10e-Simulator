/**
 * Robot model definitions and configurations
 * Contains robot-specific data structures and configurations for UR10e
 */

import type { JointAngles, Pose6D } from '../types';

/**
 * Enhanced RobotState class with better functionality
 */
export class RobotState {
  public jointAngles: JointAngles;
  public tcpPose?: Pose6D;
  public timestamp: number;
  public isActive: boolean;
  public isBrakeReleased: boolean;
  public isPowered: boolean;
  public errorState?: string;
  public velocity?: number[];
  public current?: number[];

  constructor(
    jointAngles: JointAngles,
    tcpPose?: Pose6D,
    timestamp: number = Date.now(),
    isActive: boolean = false,
    isBrakeReleased: boolean = false,
    isPowered: boolean = false,
    errorState?: string,
    velocity?: number[],
    current?: number[]
  ) {
    this.jointAngles = jointAngles;
    this.tcpPose = tcpPose;
    this.timestamp = timestamp;
    this.isActive = isActive;
    this.isBrakeReleased = isBrakeReleased;
    this.isPowered = isPowered;
    this.errorState = errorState;
    this.velocity = velocity;
    this.current = current;
  }

  static fromArray(angles: number[]): RobotState {
    const jointAngles: JointAngles = {
      base: angles[0] || 0,
      shoulder: angles[1] || 0,
      elbow: angles[2] || 0,
      wrist1: angles[3] || 0,
      wrist2: angles[4] || 0,
      wrist3: angles[5] || 0,
    };
    
    return new RobotState(jointAngles);
  }

  toArray(): number[] {
    return [
      this.jointAngles.base,
      this.jointAngles.shoulder,
      this.jointAngles.elbow,
      this.jointAngles.wrist1,
      this.jointAngles.wrist2,
      this.jointAngles.wrist3,
    ];
  }

  toDegrees(): JointAngles {
    return {
      base: this.jointAngles.base * 180 / Math.PI,
      shoulder: this.jointAngles.shoulder * 180 / Math.PI,
      elbow: this.jointAngles.elbow * 180 / Math.PI,
      wrist1: this.jointAngles.wrist1 * 180 / Math.PI,
      wrist2: this.jointAngles.wrist2 * 180 / Math.PI,
      wrist3: this.jointAngles.wrist3 * 180 / Math.PI,
    };
  }

  toRadians(): JointAngles {
    return {
      base: this.jointAngles.base * Math.PI / 180,
      shoulder: this.jointAngles.shoulder * Math.PI / 180,
      elbow: this.jointAngles.elbow * Math.PI / 180,
      wrist1: this.jointAngles.wrist1 * Math.PI / 180,
      wrist2: this.jointAngles.wrist2 * Math.PI / 180,
      wrist3: this.jointAngles.wrist3 * Math.PI / 180,
    };
  }

  /**
   * Validates if joint angles are within safe limits
   */
  isValid(): boolean {
    return UR10E_CONFIG.validateJointAngles(this.jointAngles);
  }

  /**
   * Clamps joint angles to safe limits
   */
  clamp(): RobotState {
    return new RobotState(
      UR10E_CONFIG.clampJointAngles(this.jointAngles),
      this.tcpPose,
      this.timestamp,
      this.isActive,
      this.isBrakeReleased,
      this.isPowered,
      this.errorState,
      this.velocity,
      this.current
    );
  }
}

/**
 * UR10e Robot configuration and utilities
 */
export class UR10E_CONFIG {
  static readonly DOF = 6; // Degrees of freedom
  static readonly MAX_VELOCITY = 180; // degrees per second
  static readonly MAX_ACCELERATION = 540; // degrees per second squared
  static readonly JOINT_LIMITS = {
    base: { min: -360, max: 360 },
    shoulder: { min: -180, max: 180 },
    elbow: { min: -180, max: 180 },
    wrist1: { min: -180, max: 180 },
    wrist2: { min: -180, max: 180 },
    wrist3: { min: -180, max: 180 },
  } as const;

  /**
   * Validates if joint angles are within safe limits
   */
  static validateJointAngles(angles: JointAngles): boolean {
    return Object.entries(angles).every(([joint, angle]) => {
      const limits = this.JOINT_LIMITS[joint as keyof typeof this.JOINT_LIMITS];
      return limits && angle >= limits.min && angle <= limits.max;
    });
  }

  /**
   * Clamps joint angles to safe limits
   */
  static clampJointAngles(angles: JointAngles): JointAngles {
    const clamped: JointAngles = { ...angles };
    
    Object.entries(clamped).forEach(([joint, angle]) => {
      const limits = this.JOINT_LIMITS[joint as keyof typeof this.JOINT_LIMITS];
      if (limits) {
        clamped[joint] = Math.max(limits.min, Math.min(limits.max, angle));
      }
    });

    return clamped;
  }

  /**
   * Converts joint angles from degrees to radians
   */
  static degreesToRadians(angles: JointAngles): number[] {
    return [
      angles.base * Math.PI / 180,
      angles.shoulder * Math.PI / 180,
      angles.elbow * Math.PI / 180,
      angles.wrist1 * Math.PI / 180,
      angles.wrist2 * Math.PI / 180,
      angles.wrist3 * Math.PI / 180
    ];
  }

  /**
   * Converts joint angles from radians to degrees
   */
  static radiansToDegrees(radians: number[]): JointAngles {
    return {
      base: radians[0] * 180 / Math.PI,
      shoulder: radians[1] * 180 / Math.PI,
      elbow: radians[2] * 180 / Math.PI,
      wrist1: radians[3] * 180 / Math.PI,
      wrist2: radians[4] * 180 / Math.PI,
      wrist3: radians[5] * 180 / Math.PI
    };
  }
}
