import React, { useState, useRef, useEffect } from 'react';
import {
  DndContext,
  closestCenter,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
} from '@dnd-kit/core';
import type { DragEndEvent } from '@dnd-kit/core';
import {
  arrayMove,
  SortableContext,
  sortableKeyboardCoordinates,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable';
import {
  useSortable,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import type { RobotSimulatorProps } from '../types';
import { animateMovej } from '../utils/animateMovej';
import { waitWithPause } from '../utils/waitWithPause';
import { useMovementCoordinator } from '../utils/MovementCoordinator';
import '../styles/components/RobotSimulator.css';

interface MovejStep {
  type: 'movej';
  angles: number[];
  speed?: number;
  acceleration?: number;
  id: string;
}

interface SleepStep {
  type: 'sleep';
  duration: number;
  id: string;
}

type ScenarioStep = MovejStep | SleepStep;

// Sortable Item Component
interface SortableItemProps {
  step: ScenarioStep;
  index: number;
  currentStep: number | null;
  speed: number;
  acceleration: number;
  onPlay: (step: ScenarioStep) => void;
  onDelete: (index: number) => void;
  onUpdateSpeed: (index: number, value: number) => void;
  onUpdateAcceleration: (index: number, value: number) => void;
  onUpdateSleep: (index: number, duration: number) => void;
}

const SortableItem: React.FC<SortableItemProps> = ({
  step,
  index,
  currentStep,
  speed,
  acceleration,
  onPlay,
  onDelete,
  onUpdateSpeed,
  onUpdateAcceleration,
  onUpdateSleep,
}) => {
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: step.id });

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.5 : 1,
  };

  return (
    <li
      ref={setNodeRef}
      style={style}
      {...attributes}
      {...listeners}
      className={`scenario-item${
        currentStep === index ? " active-step" : ""
      }${isDragging ? " dragging" : ""}`}
    >
      <span className="scenario-item-content">
        {step.type === "movej" ? (
          <>
            {`movej([${step.angles
              .map((a) => a.toFixed(2))
              .join(", ")}], `}
            <br />
            <span>a: </span>
            <input
              type="number"
              min={0.01}
              step={0.01}
              value={step.acceleration ?? acceleration}
              className="scenario-input"
              style={{ width: 60, margin: "0 2px" }}
              onChange={(e) =>
                onUpdateAcceleration(index, Number(e.target.value))
              }
            />
            , <span>v: </span>
            <input
              type="number"
              min={0.01}
              step={0.01}
              value={step.speed ?? speed}
              className="scenario-input"
              style={{ width: 60, margin: "0 2px" }}
              onChange={(e) =>
                onUpdateSpeed(index, Number(e.target.value))
              }
            />
            {")"}
          </>
        ) : (
          <>
            sleep(
            <input
              type="number"
              min={0}
              step={0.1}
              value={step.duration}
              className="scenario-input"
              onChange={(e) => onUpdateSleep(index, Number(e.target.value))}
            />
            s)
          </>
        )}
      </span>
      <div className="scenario-item-actions">
        <button
          className="scenario-item-button"
          onClick={() => onPlay(step)}
        >
          Play
        </button>
        <button
          className="scenario-item-button"
          onClick={() => onDelete(index)}
        >
          Delete
        </button>
      </div>
    </li>
  );
};

const RobotSimulator: React.FC<RobotSimulatorProps> = ({ 
  angles, 
  setAngles
}) => {
  // Movement coordination to prevent conflicts
  const { startMovement, endMovement, isMoving } = useMovementCoordinator();
  
  // Convert your existing scenario to the new format
  const [advancedScenario, setAdvancedScenario] = useState<ScenarioStep[]>([]);
  const [currentStep, setCurrentStep] = useState<number | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isPaused, setIsPaused] = useState(false);
  const [repeat, setRepeat] = useState(1);
  const [speed, setSpeed] = useState(1.0);
  const [acceleration, setAcceleration] = useState(1.0);

  // Refs for controlling animation
  const pausedRef = useRef(false);
  const stopRequestedRef = useRef(false);
  const speedRef = useRef(speed);
  const accelerationRef = useRef(acceleration);

  // Drag and drop sensors
  const sensors = useSensors(
    useSensor(PointerSensor),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    })
  );

  // Update refs when state changes
  useEffect(() => {
    pausedRef.current = isPaused;
  }, [isPaused]);

  useEffect(() => {
    stopRequestedRef.current = !isPlaying;
  }, [isPlaying]);

  useEffect(() => {
    speedRef.current = speed;
  }, [speed]);

  useEffect(() => {
    accelerationRef.current = acceleration;
  }, [acceleration]);

  // Display current joint angles for manual input
  const anglesDisplay = angles.map((angle, i) => (
    <input
      key={i}
      type="number"
      value={parseFloat(angle.toFixed(3))}
      step={0.01}
      onChange={(e) => {
        const newAngles = [...angles];
        newAngles[i] = Number(e.target.value);
        setAngles(newAngles);
      }}
      className="angle-input"
    />
  ));

  const addMovement = () => {
    const newStep: MovejStep = {
      type: 'movej',
      angles: [...angles],
      speed,
      acceleration,
      id: Date.now().toString(),
    };
    setAdvancedScenario(prev => [...prev, newStep]);
  };

  const addSleep = () => {
    const newStep: SleepStep = {
      type: 'sleep',
      duration: 1,
      id: Date.now().toString() + '_sleep',
    };
    setAdvancedScenario(prev => [...prev, newStep]);
  };

  const deleteStep = (index: number) => {
    setAdvancedScenario(prev => prev.filter((_, i) => i !== index));
  };

  const updateSleep = (index: number, duration: number) => {
    setAdvancedScenario(prev =>
      prev.map((step, i) =>
        i === index && step.type === 'sleep'
          ? { ...step, duration: Number(duration) }
          : step
      )
    );
  };

  const updateStepSpeed = (index: number, value: number) => {
    setAdvancedScenario(prev =>
      prev.map((step, i) =>
        i === index && step.type === 'movej'
          ? { ...step, speed: Number(value) }
          : step
      )
    );
  };

  const updateStepAcceleration = (index: number, value: number) => {
    setAdvancedScenario(prev =>
      prev.map((step, i) =>
        i === index && step.type === 'movej'
          ? { ...step, acceleration: Number(value) }
          : step
      )
    );
  };

  const playStep = async (step: ScenarioStep) => {
    if (step.type === 'movej') {
      await animateMovej(
        angles,
        step.angles,
        setAngles,
        () => step.speed ?? speedRef.current,
        () => step.acceleration ?? accelerationRef.current,
        () => false,
        { current: false },
        { current: false }
      ).catch((error) => alert(error.message));
    }
  };

  const playScenario = async () => {
    // Check if another movement is in progress
    if (isMoving()) {
      return;
    }
    
    // Reserve movement control for scenario
    if (!startMovement('scenario')) {
      return;
    }
    
    try {
      setIsPlaying(true);
      stopRequestedRef.current = false;
      setIsPaused(false);
      
      let currentAngles = [...angles];
      
      outer: for (let r = 0; r < repeat; r++) {
        for (let idx = 0; idx < advancedScenario.length; idx++) {
          if (stopRequestedRef.current) break outer;
          
          const step = advancedScenario[idx];
          setCurrentStep(idx);
          
          if (step.type === 'movej') {
            await animateMovej(
              currentAngles,
              step.angles,
              setAngles,
              () => step.speed ?? speedRef.current,
              () => step.acceleration ?? accelerationRef.current,
              () => stopRequestedRef.current,
              pausedRef,
              stopRequestedRef
            );
            currentAngles = [...step.angles];
          } else if (step.type === 'sleep') {
            await waitWithPause(
              step.duration * 1000,
              pausedRef,
              stopRequestedRef
            );
          }
        }
      }
    } catch (error) {
      alert((error as Error).message); // e.g. a step's target is in collision or unreachable
    } finally {
      // Always release movement control
      endMovement('scenario');
      setCurrentStep(null);
      setIsPlaying(false);
      setIsPaused(false);
    }
  };

  const stopScenario = () => {
    stopRequestedRef.current = true;
    endMovement('scenario');  // Release movement control
    setIsPlaying(false);
    setIsPaused(false);
    setCurrentStep(null);
  };

  const resetScenario = () => {
    setAdvancedScenario([]);
  };

  function handleDragEnd(event: DragEndEvent) {
    const { active, over } = event;

    if (active.id !== over?.id) {
      setAdvancedScenario((items) => {
        const oldIndex = items.findIndex(item => item.id === active.id);
        const newIndex = items.findIndex(item => item.id === over?.id);

        return arrayMove(items, oldIndex, newIndex);
      });
    }
  }

  return (
    <div className="robot-simulator">
      {/* Joint angles display/input */}
      <div className="angles-display">
        <h3>Current Joint Angles (rad)</h3>
        <div className="angles-inputs">
          {anglesDisplay}
        </div>
      </div>

      {/* Global Settings */}
      <div className="global-settings">
        <h4>Default Parameters</h4>
        <div className="settings-row">
          <div className="setting-group">
            <label>Speed:</label>
            <input
              type="number"
              min={0.01}
              step={0.01}
              value={speed}
              onChange={(e) => setSpeed(Number(e.target.value))}
              className="setting-input"
            />
          </div>
          <div className="setting-group">
            <label>Acceleration:</label>
            <input
              type="number"
              min={0.01}
              step={0.01}
              value={acceleration}
              onChange={(e) => setAcceleration(Number(e.target.value))}
              className="setting-input"
            />
          </div>
        </div>
      </div>

      {/* Add Movement Controls */}
      <div className="scenario-controls">
        <button className="scenario-button add-movement" onClick={addMovement}>
          Add Current Movement
        </button>
        <button className="scenario-button sleep-button" onClick={addSleep}>
          Add Sleep
        </button>
      </div>

      {/* Section Header with Playback Controls */}
      <div className="section-header">
        <h2 className="section-title">Scenario</h2>
        <div className="section-actions">
          <div className="repetition-control">
            <input
              type="number"
              min={1}
              value={repeat}
              onChange={(e) => setRepeat(Number(e.target.value))}
              className="scenario-input"
              style={{ padding: "5px 5px" }}
            />
            <span className="scenario-label">× repetition(s)</span>
          </div>

          {!isPlaying && (
            <button
              className="scenario-button"
              onClick={playScenario}
              disabled={advancedScenario.length === 0}
            >
              Launch
            </button>
          )}
          {isPlaying && !isPaused && (
            <button
              className="scenario-button"
              onClick={() => setIsPaused(true)}
              style={{ background: "#f59e42", color: "white" }}
            >
              Pause
            </button>
          )}
          {isPlaying && isPaused && (
            <button
              className="scenario-button"
              onClick={() => setIsPaused(false)}
              style={{ background: "#22c55e", color: "white" }}
            >
              Resume
            </button>
          )}
          {isPlaying && (
            <button
              className="scenario-button"
              onClick={stopScenario}
              style={{ background: "#e11d48", color: "white" }}
            >
              Stop
            </button>
          )}
          {advancedScenario.length > 0 && !isPlaying && (
            <button className="reset-scenario-button" onClick={resetScenario}>
              Reset scenario
            </button>
          )}
        </div>
      </div>

      {/* Drag and Drop Scenario List */}
      <DndContext 
        sensors={sensors}
        collisionDetection={closestCenter}
        onDragEnd={handleDragEnd}
      >
        <SortableContext 
          items={advancedScenario.map(step => step.id)}
          strategy={verticalListSortingStrategy}
        >
          <ul className="scenario-list">
            {advancedScenario.map((step, i) => (
              <SortableItem
                key={step.id}
                step={step}
                index={i}
                currentStep={currentStep}
                speed={speed}
                acceleration={acceleration}
                onPlay={playStep}
                onDelete={deleteStep}
                onUpdateSpeed={updateStepSpeed}
                onUpdateAcceleration={updateStepAcceleration}
                onUpdateSleep={updateSleep}
              />
            ))}
          </ul>
        </SortableContext>
      </DndContext>

      {advancedScenario.length === 0 && (
        <div className="empty-state">
          <p>No movements added yet. Use the controls above to create a sequence.</p>
        </div>
      )}
    </div>
  );
};

export default RobotSimulator;
