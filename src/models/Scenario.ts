/**
 * Scenario models for robot simulation sequences
 */

import type { ScenarioItem, Scenario } from '../types';

/**
 * Enhanced Scenario interface with metadata
 */
export interface EnhancedScenario {
  id: string;
  name: string;
  items: ScenarioItem[];
  createdAt: Date;
  duration?: number;
}

/**
 * Scenario builder utility class
 */
export class ScenarioBuilder {
  private items: ScenarioItem[] = [];
  private scenarioName: string;

  constructor(name: string) {
    this.scenarioName = name;
  }

  /**
   * Add a pose to the scenario
   */
  addPose(name: string, angles: number[]): ScenarioBuilder {
    this.items.push({
      id: `pose-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`,
      type: 'pose',
      name,
      data: { angles }
    });
    return this;
  }

  /**
   * Add a grip action to the scenario
   */
  addGrip(name: string, action: string): ScenarioBuilder {
    this.items.push({
      id: `grip-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`,
      type: 'grip',
      name,
      data: { action }
    });
    return this;
  }

  /**
   * Add a wait/delay to the scenario
   */
  addWait(name: string, duration: number): ScenarioBuilder {
    this.items.push({
      id: `wait-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`,
      type: 'wait',
      name,
      data: { duration }
    });
    return this;
  }

  /**
   * Add a move action to the scenario
   */
  addMove(name: string, speed: number = 1.0): ScenarioBuilder {
    this.items.push({
      id: `move-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`,
      type: 'move',
      name,
      data: { speed }
    });
    return this;
  }

  /**
   * Build the final scenario (as array for compatibility)
   */
  build(): Scenario {
    return this.items as Scenario;
  }

  /**
   * Build enhanced scenario with metadata
   */
  buildEnhanced(): EnhancedScenario {
    return {
      id: `scenario-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`,
      name: this.scenarioName,
      items: [...this.items],
      createdAt: new Date(),
      duration: this.calculateDuration()
    };
  }

  /**
   * Calculate estimated scenario duration
   */
  private calculateDuration(): number {
    return this.items.reduce((total, item) => {
      if (item.type === 'wait' && item.data?.duration) {
        return total + item.data.duration;
      }
      // Assume 2 seconds per pose movement
      if (item.type === 'pose') {
        return total + 2;
      }
      // Assume 1 second per other actions
      return total + 1;
    }, 0);
  }

  /**
   * Reset the builder
   */
  reset(): ScenarioBuilder {
    this.items = [];
    return this;
  }

  /**
   * Get current items count
   */
  getItemsCount(): number {
    return this.items.length;
  }
}

/**
 * Scenario validation utilities
 */
export class ScenarioValidator {
  /**
   * Validate a scenario for safety and feasibility
   */
  static validate(scenario: Scenario): { isValid: boolean; errors: string[] } {
    const errors: string[] = [];

    if (scenario.length === 0) {
      errors.push('Scenario must contain at least one item');
    }

    // Validate each item in the scenario
    scenario.forEach((item, index) => {
      if (item.type === 'pose' && item.data?.angles) {
        const angles = item.data.angles;
        if (!Array.isArray(angles) || angles.length !== 6) {
          errors.push(`Item ${index + 1} (${item.name}): Invalid joint angles array`);
        } else {
          // Check joint limits (simplified check)
          angles.forEach((angle, jointIndex) => {
            if (Math.abs(angle) > 360) {
              errors.push(`Item ${index + 1} (${item.name}): Joint ${jointIndex + 1} angle ${angle}° exceeds limits`);
            }
          });
        }
      }

      if (item.type === 'wait' && item.data?.duration) {
        if (item.data.duration <= 0) {
          errors.push(`Item ${index + 1} (${item.name}): Wait duration must be positive`);
        }
      }
    });

    return {
      isValid: errors.length === 0,
      errors
    };
  }

  /**
   * Check if scenario poses are reachable
   */
  static checkReachability(scenario: Scenario): boolean {
    // This is a simplified check - in a real application you'd implement
    // forward kinematics to check workspace limits
    return scenario.every(item => {
      if (item.type === 'pose' && item.data?.angles) {
        // Basic joint limit check
        return this.validate([item]).isValid;
      }
      return true;
    });
  }
}
