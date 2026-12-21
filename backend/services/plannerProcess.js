const { spawn } = require("child_process");
const path = require("path");

// Persistent `python -m planning.serve` in WSL (the planning stack has no Windows wheels), started on first use.
// Protocol: one JSON request per stdin line, one JSON reply per stdout line, matched by id.
const REPO_WSL = path.resolve(__dirname, "../..").replace(/^([A-Za-z]):/, (_, d) => `/mnt/${d.toLowerCase()}`).replace(/\\/g, "/");
const PLAN_TIMEOUT_MS = 30000;

let proc = null;
let buffer = "";
let nextId = 1;
const pending = new Map();

function failAll(message) {
  for (const { reject, timer } of pending.values()) {
    clearTimeout(timer);
    reject(new Error(message));
  }
  pending.clear();
}

function ensureProcess() {
  if (proc) return proc;
  proc = spawn("wsl", ["-e", "bash", "-lc", `cd '${REPO_WSL}' && ~/venvs/planning/bin/python -u -m planning.serve`]);
  proc.stdout.on("data", (data) => {
    buffer += data.toString();
    const lines = buffer.split("\n");
    buffer = lines.pop();
    for (const line of lines) {
      let msg;
      try {
        msg = JSON.parse(line);
      } catch {
        continue; // not a reply (library chatter)
      }
      const req = pending.get(msg.id);
      if (!req) continue;
      clearTimeout(req.timer);
      pending.delete(msg.id);
      msg.error ? req.reject(new Error(msg.error)) : req.resolve(msg);
    }
  });
  proc.stderr.on("data", (d) => console.error(`[PLANNER] ${d.toString().trim()}`));
  proc.on("close", (code) => {
    console.log(`[PLANNER] exited with code ${code}`);
    proc = null;
    failAll("planner process exited");
  });
  return proc;
}

function plan(from, to, speed, acceleration) {
  const p = ensureProcess();
  const id = nextId++;
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      pending.delete(id);
      reject(new Error("planning timed out"));
    }, PLAN_TIMEOUT_MS);
    pending.set(id, { resolve, reject, timer });
    p.stdin.write(JSON.stringify({ id, from, to, speed, acceleration }) + "\n");
  });
}

module.exports = { plan };
