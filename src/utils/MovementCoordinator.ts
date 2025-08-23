import { useCallback } from 'react';

interface MovementState {
  isMoving: boolean;
  source: 'manual' | 'scenario' | 'animation' | null;
}

class MovementCoordinator {
  private static instance: MovementCoordinator;
  private movementState: MovementState = { isMoving: false, source: null };
  private listeners: Array<(state: MovementState) => void> = [];

  static getInstance(): MovementCoordinator {
    if (!MovementCoordinator.instance) {
      MovementCoordinator.instance = new MovementCoordinator();
    }
    return MovementCoordinator.instance;
  }

  subscribe(listener: (state: MovementState) => void): () => void {
    this.listeners.push(listener);
    return () => {
      const index = this.listeners.indexOf(listener);
      if (index > -1) {
        this.listeners.splice(index, 1);
      }
    };
  }

  private notifyListeners() {
    this.listeners.forEach(listener => listener({ ...this.movementState }));
  }

  startMovement(source: 'manual' | 'scenario' | 'animation'): boolean {
    if (this.movementState.isMoving && this.movementState.source !== source) {
      return false;
    }
    
    this.movementState = { isMoving: true, source };
    this.notifyListeners();
    return true;
  }

  endMovement(source: 'manual' | 'scenario' | 'animation'): void {
    if (this.movementState.source === source) {
      this.movementState = { isMoving: false, source: null };
      this.notifyListeners();
    }
  }

  isMoving(): boolean {
    return this.movementState.isMoving;
  }

  getMovementSource(): string | null {
    return this.movementState.source;
  }
}

export const useMovementCoordinator = () => {
  const coordinator = MovementCoordinator.getInstance();

  const startMovement = useCallback((source: 'manual' | 'scenario' | 'animation') => {
    return coordinator.startMovement(source);
  }, [coordinator]);

  const endMovement = useCallback((source: 'manual' | 'scenario' | 'animation') => {
    coordinator.endMovement(source);
  }, [coordinator]);

  const isMoving = useCallback(() => {
    return coordinator.isMoving();
  }, [coordinator]);

  return {
    startMovement,
    endMovement,
    isMoving,
    movementSource: coordinator.getMovementSource()
  };
};

export default MovementCoordinator;
