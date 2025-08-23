import React from 'react';

const Loader: React.FC = () => {
  return (
    <div
      style={{
        position: "fixed",
        top: 0,
        left: 0,
        width: "100vw",
        height: "100vh",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        background: "rgba(240,240,240,0.8)",
        zIndex: 1000,
      }}
    >
      <span className="loader"></span>
      <style>
        {`
          .loader {
            width: 96px;
            height: 96px;
            border: 10px solid #e3eaff;
            border-top: 10px solid #1f70db;
            border-radius: 50%;
            display: inline-block;
            box-sizing: border-box;
            position: relative;
            animation: pulse 1s linear infinite;
            box-shadow: 0 0 32px 4px #1f70db88;
          }
          .loader:after {
            content: '';
            position: absolute;
            width: 96px;
            height: 96px;
            border: 10px solid #e3eaff;
            border-top: 10px solid #1f70db;
            border-radius: 50%;
            display: inline-block;
            box-sizing: border-box;
            left: 50%;
            top: 50%;
            transform: translate(-50%, -50%);
            animation: scaleUp 1s linear infinite;
            box-shadow: 0 0 48px 8px #1f70db55;
          }
          @keyframes scaleUp {
            0% { transform: translate(-50%, -50%) scale(0) }
            60%, 100% { transform: translate(-50%, -50%) scale(1)}
          }
          @keyframes pulse {
            0%, 60%, 100% { transform: scale(1) }
            80% { transform: scale(1.2)}
          }
        `}
      </style>
    </div>
  );
};

export default Loader;
