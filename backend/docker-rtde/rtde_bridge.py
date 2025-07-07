from rtde import rtde # type: ignore


# Replace with your robot IP (inside Docker VM if needed)
ROBOT_IP = "127.0.0.1"  # or the IP of the Docker container/URSim VM


# Initialize RTDE communication

rtde_c = rtde.RTDE(ROBOT_IP, 30004)  # Port 30004 for RTDE control
rtde_c.connect()
rtde_c.is_connected()

# Move to a specific joint configuration
joint_q = [0.0, -1.57, 1.57, -1.57, -1.57, 0.0]

# Send the move command
result = rtde_c.send(joint_q)  # a=1.2, v=0.2

if result:
    print("Move command sent successfully.")
else:
    print("Failed to send move command.")
# Disconnect from RTDE


rtde_c.disconnect()