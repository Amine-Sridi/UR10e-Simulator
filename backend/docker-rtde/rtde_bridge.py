from rtde_receive import RTDEReceiveInterface
import time
import socket
import json

def connect_to_ursim(host="127.0.0.1"):
    try:
        rtde_r = RTDEReceiveInterface(host)
        print(" Connected to URSim at", host)
        return rtde_r
    except Exception as e:
        print(" Failed to connect to URSim:", e)
        return None

def send_joint_angles_to_node(joint_angles, sock):
    data = {
        "joint_angles": joint_angles,
        "timestamp": time.time()
    }
    message = json.dumps(data) + "\n"
    sock.sendall(message.encode())

def print_and_send_joint_angles(rtde_r, sock, interval=0.1):
    try:
        while True:
            joint_angles = rtde_r.getActualQ()
            print("Current joint angles:", joint_angles)
            send_joint_angles_to_node(joint_angles, sock)
            time.sleep(interval)
    except KeyboardInterrupt:
        print(" Stopped listening for joint angles.")
    except Exception as e:
        print(" Error while receiving/sending joint angles:", e)

if __name__ == "__main__":
    rtde_r = connect_to_ursim("127.0.0.1")  # Change IP if needed

    # Connect to Node.js TCP server
    #node_host = "192.168.1.26"
    node_host = "192.168.1.186" # Change to your Node.js server IP

    node_port = 4000
    sock = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
    try:
        sock.connect((node_host, node_port))
        print(f" Connected to Node.js server at {node_host}:{node_port}")
        if rtde_r:
            print_and_send_joint_angles(rtde_r, sock)
    except Exception as e:
        print(" Could not connect to Node.js server:", e)
    finally:
        sock.close()