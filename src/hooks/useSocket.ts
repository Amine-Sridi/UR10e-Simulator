import { useState, useEffect } from 'react';
import type { ConnectionStatus, RobotState } from '../types';
import { API_CONFIG } from '../constants';
import io from 'socket.io-client';

export const useSocketConnection = () => {
  const [socket, setSocket] = useState<any>(null);
  const [connectionStatus, setConnectionStatus] = useState<ConnectionStatus>('disconnected');

  useEffect(() => {
    setConnectionStatus('connecting');

    const newSocket = io(API_CONFIG.SOCKET_URL, {
      reconnection: true,
      reconnectionDelay: 1000,
      reconnectionAttempts: 10,
      timeout: 20000
    });

    newSocket.on("connect", () => {
      setConnectionStatus('connected');
    });

    newSocket.on("disconnect", () => {
      setConnectionStatus('disconnected');
    });

    newSocket.on("connect_error", () => {
      setConnectionStatus('disconnected');
    });

    setSocket(newSocket);

    return () => {
      newSocket.disconnect();
    };
  }, []);

  return { socket, connectionStatus };
};

export const useRobotStateUpdates = (
  socket: any,
  onStateUpdate: (data: RobotState) => void
) => {
  useEffect(() => {
    if (!socket) return;

    const handleRobotStateUpdate = (data: RobotState) => {
      if (Array.isArray(data.joint_angles) && data.joint_angles.length === 6) {
        onStateUpdate(data);
      }
    };

    socket.on("robot_state_update", handleRobotStateUpdate);

    return () => {
      socket.off("robot_state_update", handleRobotStateUpdate);
    };
  }, [socket, onStateUpdate]);
};
