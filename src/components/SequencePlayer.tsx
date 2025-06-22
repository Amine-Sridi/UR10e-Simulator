import React, { useState, useRef } from 'react';
import { loadPose } from '../utils/PoseStorage';
import { animateToPose } from '../utils/animation';
import '../styles/SequencePlayer.css';
import { usePoseContext } from '../context/PoseContext';

interface SequencePlayerProps {
  robot: any;
  setJointValue: (jointName: string, angleDeg: number) => void;
  
}

const SequencePlayer: React.FC<SequencePlayerProps> = ({ setJointValue }) => {
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const stopRef = useRef(false);
  const pauseref = useRef(false);

  const { poseNames, setPoseNames } = usePoseContext();

  const playSequence = async () => {
  
    setIsPlaying(true);
    pauseref.current = false;
    stopRef.current = false;
  
    for (let i = 0; i < poseNames.length; i++) {
      if (stopRef.current) break; 

      
      if (pauseref.current) {
        await new Promise<void>((resolve) =>  {
          const interval = setInterval(() => {
            if (!pauseref.current) {
              clearInterval(interval);
              resolve();
            }
          }, 100);
        });
      }

      const currentPoseName = poseNames[i];
      const currentPose = loadPose(currentPoseName);
      const previousPose = i > 0 ? loadPose(poseNames[i - 1]) : {};

      if (currentPose) {
       
        await new Promise<void>((resolve) => {
          animateToPose(previousPose || {}, currentPose, setJointValue, 1000, resolve);
        });
        await new Promise((r) => setTimeout(r, 500));
      }

    } 
    
    setIsPlaying(false);
  };

  const stopSequence = () => {
    stopRef.current = true;
    setIsPlaying(false);
  };

  const movePose = (index: number, direction: 'up' | 'down') => {
    const newOrder = [...poseNames];
    const swapIndex = direction === 'up' ? index - 1 : index + 1;
    if (swapIndex < 0 || swapIndex >= newOrder.length) return;
    [newOrder[index], newOrder[swapIndex]] = [newOrder[swapIndex], newOrder[index]];
    
    setPoseNames(newOrder);
 
  };
  

  return (
    <div className="sequence-player">
      <h3>Sequence Player</h3>

      <div className="controls">
        <button onClick={playSequence} disabled={isPlaying}>
          {isPlaying ? 'Playing...' : 'Start Sequence'}
        </button>
        <button onClick={() => pauseref.current = !pauseref.current} disabled={!isPlaying}>
          {pauseref.current ? 'Resume' : 'Pause'}
        </button>
        <button onClick={stopSequence} disabled={!isPlaying}>
          Stop
        </button>
      </div>

      <div className="pose-list">
        <h4>Pose Sequence</h4>
        {poseNames.map((name, index) => {
          const pose = loadPose(name);
          return (
            <div key={name} className="pose-item">
              <div className="pose-header">
                <strong>{name}</strong>
                <div className="pose-actions">
                  <button onClick={() => movePose(index, 'up')} disabled={index === 0}>↑</button>
                  <button onClick={() => movePose(index, 'down')} disabled={index === poseNames.length - 1}>↓</button>
                </div>
              </div>
              {pose && (
                <div className="pose-line">
                  <span>(</span>
                  {Object.entries(pose).map(([joint, angle], i, arr) => (
                    <span key={joint}>
                      "{joint}": {angle.toFixed(1)}°{i < arr.length - 1 ? ', ' : ''}
                    </span>
                  ))}
                  <span>)</span>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
};

export default SequencePlayer;
