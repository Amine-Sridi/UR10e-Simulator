const BASE_URL = 'http://localhost:3001/api/robot';

export async function powerOn() {
  const res = await fetch(`${BASE_URL}/poweron`, { method: 'POST' });
  if (!res.ok) throw new Error('Failed to power on robot');
  return res.json();
}

export async function powerOff() {
  const res = await fetch(`${BASE_URL}/poweroff`, { method: 'POST' });
  if (!res.ok) throw new Error('Failed to power off robot');
  return res.json();
}

export async function brakeRelease() {
  const res = await fetch(`${BASE_URL}/brakerelease`, { method: 'POST' });
  if (!res.ok) throw new Error('Failed to release brakes');
  return res.json();
}