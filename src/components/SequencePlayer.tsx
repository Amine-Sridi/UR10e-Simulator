// import React, { useState, useRef } from 'react';
// import { loadPose } from '../utils/PoseStorage';
// import { animateToPose } from '../utils/animation';
// import '../styles/SequencePlayer.css';
// import { usePoseContext } from '../context/PoseContext';
// import socket from '../utils/socket'; 

// interface SequencePlayerProps {
//   robot: any;
//   setJointValue: (jointName: string, angleDeg: number) => void;
  
// }

// const SequencePlayer: React.FC<SequencePlayerProps> = ({ setJointValue }) => {
//   const [isPlaying, setIsPlaying] = useState<boolean>(false);
//   const stopRef = useRef(false);
//   const pauseref = useRef(false);

 

//   const { poseNames, setPoseNames } = usePoseContext();

//   const playSequence = async () => {
//   setIsPlaying(true);
//   pauseref.current = false;
//   stopRef.current = false;

//   // List of joint names to be sent to the robot
//   const manipulableJoints = [
//     "shoulder_pan_joint",
//     "shoulder_lift_joint",
//     "elbow_joint",
//     "wrist_1_joint",
//     "wrist_2_joint",
//     "wrist_3_joint",
//   ];

//   for (let i = 0; i < poseNames.length; i++) {
//     if (stopRef.current) break;

//     if (pauseref.current) {
//       await new Promise<void>((resolve) => {
//         const interval = setInterval(() => {
//           if (!pauseref.current) {
//             clearInterval(interval);
//             resolve();
//           }
//         }, 100);
//       });
//     }

//     const currentPoseName = poseNames[i];
//     const currentPose = loadPose(currentPoseName);
//     const previousPose = i > 0 ? loadPose(poseNames[i - 1]) : {};

//     // Filter the pose to only include the 6 manipulable joints
//     const filteredPose = Object.entries(currentPose ?? {})
//       .filter(([joint]) => manipulableJoints.includes(joint))
//       .reduce((acc: { [key: string]: number }, [joint, angle]) => {
//         acc[joint] = angle;
//         return acc;
//       }, {});

//     if (filteredPose) {
//       socket.emit("sendPose", filteredPose); // Send the filtered pose to the backend

//       await new Promise<void>((resolve) => {
//         animateToPose(previousPose || {}, filteredPose, setJointValue, 1000, resolve);
//       });
//       await new Promise((r) => setTimeout(r, 500));
//     }

//     console.log(`Sent pose "${currentPoseName}" to backend`, filteredPose);
//   }

//   setIsPlaying(false);
// };


//   const stopSequence = () => {
//     stopRef.current = true;
//     setIsPlaying(false);
//   };

//   const movePose = (index: number, direction: 'up' | 'down') => {
//     const newOrder = [...poseNames];
//     const swapIndex = direction === 'up' ? index - 1 : index + 1;
//     if (swapIndex < 0 || swapIndex >= newOrder.length) return;
//     [newOrder[index], newOrder[swapIndex]] = [newOrder[swapIndex], newOrder[index]];
    
//     setPoseNames(newOrder);
 
//   };
  

//   return (
//     <div className="sequence-player">
//       <h3>Sequence Player</h3>

//       <div className="controls">
//         <button onClick={playSequence} disabled={isPlaying}>
//           {isPlaying ? 'Playing...' : 'Start Sequence'}
//         </button>
//         <button onClick={() => pauseref.current = !pauseref.current} disabled={!isPlaying}>
//           {pauseref.current ? 'Resume' : 'Pause'}
//         </button>
//         <button onClick={stopSequence} disabled={!isPlaying}>
//           Stop
//         </button>
//       </div>

//       <div className="pose-list">
//         <h4>Pose Sequence</h4>
//         {poseNames.map((name, index) => {
//           const pose = loadPose(name);
//           return (
//             <div key={name} className="pose-item">
//               <div className="pose-header">
//                 <strong>{name}</strong>
//                 <div className="pose-actions">
//                   <button onClick={() => movePose(index, 'up')} disabled={index === 0}>↑</button>
//                   <button onClick={() => movePose(index, 'down')} disabled={index === poseNames.length - 1}>↓</button>
//                 </div>
//               </div>
//               {pose && (
//                 <div className="pose-line">
//                   <span>(</span>
//                   {Object.entries(pose).map(([joint, angle], i, arr) => (
//                     <span key={joint}>
//                       "{joint}": {angle.toFixed(1)}°{i < arr.length - 1 ? ', ' : ''}
//                     </span>
//                   ))}
//                   <span>)</span>
//                 </div>
//               )}
//             </div>
//           );
//         })}
//       </div>
//     </div>
//   );
// };

// export default SequencePlayer;

import React, { useState, useRef } from 'react';
import { loadPose } from '../utils/PoseStorage';
import { animateToPose } from '../utils/animation';
import '../styles/SequencePlayer.css';
import { usePoseContext } from '../context/PoseContext';
import socket from '../utils/socket';

interface SequencePlayerProps {
  robot: any;
  setJointValue: (jointName: string, angleDeg: number) => void;
}

const manipulableJoints = [
  "shoulder_pan_joint",
  "shoulder_lift_joint",
  "elbow_joint",
  "wrist_1_joint",
  "wrist_2_joint",
  "wrist_3_joint",
];

const SequencePlayer: React.FC<SequencePlayerProps> = ({ setJointValue }) => {
  const [isPlaying, setIsPlaying] = useState(false);
  const stopRef = useRef(false);
  const pauseref = useRef(false);
  const { poseNames, setPoseNames } = usePoseContext();

  // Play the sequence of poses
  const playSequence = async () => {
    setIsPlaying(true);
    stopRef.current = false;
    pauseref.current = false;

    for (let i = 0; i < poseNames.length; i++) {
      if (stopRef.current) break;
      await handlePause();

      const currentPose = loadPose(poseNames[i]);
      const previousPose = i > 0 ? loadPose(poseNames[i - 1]) : {};

      const filteredPose = filterPose(currentPose);
      if (filteredPose) {
        socket.emit("sendPose", filteredPose);
        await animateAndWait(previousPose, filteredPose);
      }

      console.log(`Sent pose "${poseNames[i]}" to backend`, filteredPose);
    }
    setIsPlaying(false);
  };

  // Handle pause during the sequence
  const handlePause = async () => {
    if (pauseref.current) {
      await new Promise<void>((resolve) => {
        const interval = setInterval(() => {
          if (!pauseref.current) {
            clearInterval(interval);
            resolve();
          }
        }, 100);
      });
    }
  };

  // Filter the pose to include only the manipulable joints
  const filterPose = (pose: any) => {
    return Object.entries(pose ?? {})
      .filter(([joint]) => manipulableJoints.includes(joint))
      .reduce((acc: { [key: string]: number }, [joint, angle]) => {
        acc[joint] = Number(angle);
        return acc;
      }, {});
  };

  // Animate and wait for the transition to complete
  const animateAndWait = (previousPose: any, targetPose: any) => {
    return new Promise<void>((resolve) => {
      animateToPose(previousPose || {}, targetPose, setJointValue, 2000, resolve);
    });
  };

  // Stop the sequence
  const stopSequence = () => {
    stopRef.current = true;
    setIsPlaying(false);
  };

  // Move pose up or down in the sequence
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
