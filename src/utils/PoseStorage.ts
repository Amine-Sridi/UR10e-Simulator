export function savePose(name: string, pose:{ [jointName: string]: number }) {
    const poses = JSON.parse(localStorage.getItem('poses') || '{}');
    poses[name] = pose;
    localStorage.setItem('poses', JSON.stringify(poses));
}

export function loadPose(name: string): { [jointName: string]: number } | null {
    const poses = JSON.parse(localStorage.getItem('poses') || '{}');
    return poses[name] || null;
}

export function getPoseNames(): string[] {
    const poses = JSON.parse(localStorage.getItem('poses') || '{}');
    return Object.keys(poses);
}

export function deletePose(name: string) {
    const poses = JSON.parse(localStorage.getItem('poses') || '{}');
    delete poses[name];
    localStorage.setItem('poses', JSON.stringify(poses));
}

