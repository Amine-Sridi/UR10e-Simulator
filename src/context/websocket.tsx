import React, { createContext, useContext, useEffect, useRef } from 'react';

const WebSocketContext = createContext<WebSocket | null>(null);

export const WebSocketProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const socketRef = useRef<WebSocket | null>(null);

  useEffect(() => {
    const ws = new WebSocket('ws://localhost:8080'); // Your backend address
    socketRef.current = ws;

    ws.onopen = () => console.log(' WebSocket connected');
    ws.onclose = () => console.log(' WebSocket disconnected');
    ws.onerror = (e) => console.error('WebSocket error', e);

    return () => {
      ws.close();
    };
  }, []);

  return (
    <WebSocketContext.Provider value={socketRef.current}>
      {children}
    </WebSocketContext.Provider>
  );
};

export const useWebSocket = () => useContext(WebSocketContext);
