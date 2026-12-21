from rtde_receive import RTDEReceiveInterface
from rtde_control import RTDEControlInterface
import socket
import json
import time
import sys
import threading


PERIOD = 0.002  # initPeriod/waitPeriod pace the loop at the controller's 500 Hz, whatever the input's dt


def resample(q, dt):
    """Rows sampled every dt -> rows every PERIOD, linear in between."""
    if len(q) < 2 or abs(dt - PERIOD) < 1e-9:
        return q
    out = []
    for k in range(int(round((len(q) - 1) * dt / PERIOD)) + 1):
        s = k * PERIOD / dt
        i = min(int(s), len(q) - 2)
        f = s - i
        out.append([a + (b - a) * f for a, b in zip(q[i], q[i + 1])])
    return out


def servo_path(rtde_c, rtde_r, q, dt=PERIOD, lookahead_time=0.1, gain=300, settle=0.5):
    """Stream a time-parametrized trajectory (one row of 6 joint angles per dt) with servoJ at the controller rate.
    Logs actual_q every period, keeps holding the last target for `settle` s, stops early on a protective stop.
    Returns (log of (t, actual_q, target_q), protective_stopped)."""
    q = resample([list(map(float, x)) for x in q], dt)
    dt = PERIOD
    hold = int(settle / dt)
    log, t_start = [], time.time()
    for k in range(len(q) + hold):
        target = q[min(k, len(q) - 1)]
        t_period = rtde_c.initPeriod()
        rtde_c.servoJ(target, 0.0, 0.0, dt, lookahead_time, gain)
        log.append((time.time() - t_start, list(rtde_r.getActualQ()), target))
        if rtde_r.isProtectiveStopped():
            rtde_c.servoStop()
            return log, True
        rtde_c.waitPeriod(t_period)
    rtde_c.servoStop()
    return log, False


class RTDEBridge:
    def __init__(self, robot_host="127.0.0.1", node_host="localhost", node_port=4000):
        self.running = False
        self.rtde_r = None
        self.sock = None
        self.last_joint_angles = None
        self.angle_threshold = 0.005
        self.command_queue = []
        self.recv_buffer = ""
        self.command_lock = threading.Lock()
        self.last_command_time = 0
        self.robot_host = robot_host
        self.node_host = node_host
        self.node_port = node_port
        
        self.connect_to_ursim()
        self.connect_to_node()

    def connect_to_ursim(self):
        """Connect to URSim - only RTDE receive connection (persistent)"""
        max_retries = 5
        base_delay = 2
        
        for attempt in range(max_retries):
            try:
                print(f"Connecting to URSim receive interface... (attempt {attempt + 1}/{max_retries})")
                
                # Clean up existing receive connection
                if self.rtde_r:
                    try:
                        self.rtde_r.disconnect()
                    except:
                        pass
                    
                # Only create persistent receive connection
                self.rtde_r = RTDEReceiveInterface(self.robot_host)
                print("RTDE receive interface connected successfully")
                
                # Test the connection
                current_angles = self.rtde_r.getActualQ()
                print(f"Initial robot position: {[round(a, 3) for a in current_angles]}")
                return
                
            except Exception as e:
                print(f"RTDE receive connection failed: {e}")
                if attempt < max_retries - 1:
                    delay = base_delay * (2 ** attempt)
                    print(f"Retrying in {delay} seconds...")
                    time.sleep(delay)
                else:
                    print("All connection attempts failed")
                    sys.exit(1)

    def connect_to_node(self):
        """Connect to Node.js backend server"""
        max_retries = 10
        for attempt in range(max_retries):
            try:
                self.sock = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
                self.sock.connect((self.node_host, self.node_port))
                print(f"Connected to Node.js server at {self.node_host}:{self.node_port}")
                return
            except Exception as e:
                if attempt < max_retries - 1:
                    print(f"Waiting for Node.js server... (attempt {attempt + 1}/{max_retries})")
                    time.sleep(2)
                else:
                    print(f"Failed to connect to Node.js server: {e}")
                    sys.exit(1)

    def create_fresh_control_connection(self):
        """Create a fresh RTDE control connection for command execution"""
        try:
            rtde_control = RTDEControlInterface(self.robot_host)
            return rtde_control
        except Exception as e:
            print(f"Failed to create control connection: {e}")
            return None

    def execute_joint_command_with_fresh_connection(self, joint_angles, speed=1, acceleration=0.8):
        """Execute command with fresh control connection that is closed afterward"""
        rtde_control = None
        try:
            if self.rtde_r is None:
                print("RTDE receiver not connected")
                return False
            
            # Get current position
            current_pos = self.rtde_r.getActualQ()
            
            # Create fresh control connection
            rtde_control = self.create_fresh_control_connection()
            if rtde_control is None:
                return False
            
            # Check robot state
            robot_mode = self.rtde_r.getRobotMode()
            safety_mode = self.rtde_r.getSafetyMode()
            
            if robot_mode in [5, 7] and safety_mode == 1:  # IDLE or RUNNING and NORMAL
                # Execute the command
                result = rtde_control.moveJ(joint_angles, speed=speed, acceleration=acceleration, asynchronous=False)
                
                # Wait for movement completion
                time.sleep(1)
                
                
                return True
            else:
                return False
                
        except Exception as e:
            print(f"Command execution failed: {e}")
            return False
        finally:
            # Always close the control connection
            if rtde_control:
                try:
                    rtde_control.stopScript()
                    rtde_control.disconnect()
                except:
                    pass

    def execute_path_with_fresh_connection(self, q, dt):
        """Execute a planned, time-parametrized trajectory with servoJ (same connection pattern as moveJ)."""
        rtde_control = None
        try:
            if self.rtde_r is None or self.rtde_r.getRobotMode() not in [5, 7] or self.rtde_r.getSafetyMode() != 1:
                return False
            start = self.rtde_r.getActualQ()
            if max(abs(a - b) for a, b in zip(start, q[0])) > 0.01:  # servoJ must not jump to a distant first target
                print("Path rejected: robot is not at the path's first configuration")
                return False
            rtde_control = self.create_fresh_control_connection()
            if rtde_control is None:
                return False
            log, stopped = servo_path(rtde_control, self.rtde_r, q, dt)
            if stopped:
                print("Path aborted: protective stop")
            return not stopped
        except Exception as e:
            print(f"Path execution failed: {e}")
            return False
        finally:
            if rtde_control:
                try:
                    rtde_control.stopScript()
                    rtde_control.disconnect()
                except:
                    pass

    def process_command_queue(self):
        """Process queued commands"""
        with self.command_lock:
            if not self.command_queue:
                return
                
            command = self.command_queue.pop(0)
            
        command_type = command.get("type")
        current_time = time.time()
        
        # Throttling
        if current_time - self.last_command_time < 0.2:
            return
            
        if command_type == "movej":
            joint_angles = command.get("joint_angles", [])
            speed = command.get("speed", 1.0)
            acceleration = command.get("acceleration", 0.8)

            if len(joint_angles) == 6:
                success = self.execute_joint_command_with_fresh_connection(joint_angles, speed, acceleration)
                if success:
                    self.last_command_time = current_time
            else:
                print(f"Invalid joint angles length: {len(joint_angles)}")
        elif command_type == "path":
            q, dt = command.get("q", []), float(command.get("dt", 0.002))
            if q and all(len(x) == 6 for x in q) and 0.002 <= dt <= 0.1:
                if self.execute_path_with_fresh_connection(q, dt):
                    self.last_command_time = current_time
            else:
                print("Invalid path command: need rows of 6 joint angles and 0.002 <= dt <= 0.1")
        else:
            print(f"Unknown command type: {command_type}")

    def send_joint_angles_to_node(self, angles):
        """Send joint angles to Node.js server"""
        if self.sock:
            try:
                # Get additional robot state info
                tcp_pose = None
                try:
                    if self.rtde_r:
                        tcp_pose = self.rtde_r.getActualTCPPose()
                except:
                    tcp_pose = [0, 0, 0, 0, 0, 0]  # Fallback
                
                # Send message in format expected by Node.js backend
                message = {
                    "type": "robot_state_update",
                    "joint_angles": angles,
                    "tcp_pose": tcp_pose,
                    "timestamp": time.time()
                }
                json_msg = json.dumps(message) + '\n'
                self.sock.send(json_msg.encode())
            except Exception as e:
                print(f"Failed to send joint angles: {e}")

    def listen_for_commands(self):
        """Listen for commands from Node.js server"""
        if not self.sock:
            return
            
        try:
            self.sock.settimeout(0.1)
            data = self.sock.recv(65536)
            if data:
                # Node sends one JSON command per line; a path command spans many recv() chunks
                self.recv_buffer += data.decode()
                *lines, self.recv_buffer = self.recv_buffer.split("\n")
                for line in filter(str.strip, lines):
                    try:
                        command = json.loads(line)
                        with self.command_lock:
                            self.command_queue.append(command)
                    except json.JSONDecodeError:
                        print("Invalid JSON received")
        except socket.timeout:
            pass
        except Exception as e:
            print(f"Error receiving commands: {e}")

    def monitor_joint_angles(self):
        """Monitor and broadcast joint angle changes"""
        if self.rtde_r is None:
            return
            
        try:
            current_angles = self.rtde_r.getActualQ()
            
            if self.last_joint_angles is None:
                self.last_joint_angles = current_angles
                self.send_joint_angles_to_node(current_angles)
                return
            
            # Check for significant changes
            max_diff = max(abs(a - b) for a, b in zip(current_angles, self.last_joint_angles))
            
            if max_diff > self.angle_threshold:
                self.last_joint_angles = current_angles
                self.send_joint_angles_to_node(current_angles)
                
        except Exception as e:
            print(f"Error monitoring joint angles: {e}")

    def run(self):
        """Main bridge loop"""
        print("Starting RTDE bridge with fresh control connections...")
        self.running = True
        
        # Main loop
        while self.running:
            try:
                self.listen_for_commands()
                self.process_command_queue()
                self.monitor_joint_angles()
                time.sleep(0.05)  # 50ms cycle
                
            except KeyboardInterrupt:
                print("\nShutting down bridge...")
                break
            except Exception as e:
                print(f"Unexpected error in main loop: {e}")
                time.sleep(1)
        
        self.cleanup()

    def cleanup(self):
        """Clean up connections"""
        print("Cleaning up connections...")
        self.running = False
        
        if self.rtde_r:
            try:
                self.rtde_r.disconnect()
                print("RTDE receive interface disconnected")
            except:
                pass
        
        if self.sock:
            try:
                self.sock.close()
                print("Socket connection closed")
            except:
                pass

if __name__ == "__main__":
    try:
        robot_host = sys.argv[1] if len(sys.argv) > 1 else "127.0.0.1"
        node_host = sys.argv[2] if len(sys.argv) > 2 else "localhost"  
        node_port = int(sys.argv[3]) if len(sys.argv) > 3 else 4000
        
        print(f"Initializing RTDE bridge:")
        print(f"   Robot: {robot_host}")
        print(f"   Node server: {node_host}:{node_port}")
        
        bridge = RTDEBridge(robot_host, node_host, node_port)
        bridge.run()
        
    except Exception as e:
        print(f"Bridge startup failed: {e}")
        sys.exit(1)
