import URDFLoader from 'urdf-loader';
import  URDFRobot from 'urdf-loader';
import * as THREE from 'three';

export function loadURDFRobot(
  urdfPath: string,
  meshBasePath: string,
  onLoad: (robot: URDFRobot | any) => void,
  onProgress?: (progress: ProgressEvent) => void,
  onError?: (error: ErrorEvent) => void
): void {
  const loader = new URDFLoader();
  

  loader.packages = {
    meshes: meshBasePath, 
  };

  loader.load(urdfPath, (robot) => {
    robot.rotation.x = -Math.PI / 2; 
    // robot.position.set(0, 1.2, 0); 
    robot.name = 'UR10e';

    // Optional: scale or adjust materials if needed
    robot.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        const mesh = obj as THREE.Mesh;
        mesh.castShadow = true;
        mesh.receiveShadow = true;
      }
    });

    onLoad(robot);
  }, onProgress, onError);
}
