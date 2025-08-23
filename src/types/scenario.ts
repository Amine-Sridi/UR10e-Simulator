export interface MovejStep {
  type: 'movej';
  angles: number[];
  speed?: number;
  acceleration?: number;
}

export interface SleepStep {
  type: 'sleep';
  duration: number;
}

export type ScenarioStep = MovejStep | SleepStep;

export interface ScenarioState {
  steps: ScenarioStep[];
  currentStep: number | null;
  isPlaying: boolean;
  isPaused: boolean;
  repeat: number;
}
