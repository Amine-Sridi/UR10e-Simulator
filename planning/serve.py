"""Planning service for the Node backend (backend/services/plannerProcess.js).
One JSON request per stdin line {id, from, to, speed, acceleration} -> one JSON reply per stdout line
{id, t, q, duration} or {id, error}. Uses the planner shipped after the Stage 5 benchmark (plan.SHIPPED)."""
import json
import sys

import numpy as np

from .plan import SHIPPED, Planning
from .trajectory import time_parametrize

BUDGET = 5.0  # s
BROWSER_DT = 0.02  # s between samples sent to the browser (TOPP-RA runs at the controller's 2 ms)


def handle(P, req):
    s = P.scene
    q0, q1 = np.array(req["from"], float), np.array(req["to"], float)
    for name, q in (("start", q0), ("goal", q1)):
        if (q < s.lower).any() or (q > s.upper).any():
            return {"error": f"{name} configuration is outside the planning joint limits"}
        if s.in_collision(q):
            return {"error": f"{name} configuration is in collision with the work cell"}
    r = P.solve(q0, q1, BUDGET, planner=SHIPPED["planner"])
    if not r["solved"]:
        return {"error": f"no collision-free path found within {BUDGET:g} s"}
    tr = time_parametrize(r["path"], s, vmax=float(req.get("speed", np.inf)), amax=float(req.get("acceleration", np.inf)))
    t = np.append(np.arange(0, tr["duration"], BROWSER_DT), tr["duration"])
    q = np.column_stack([np.interp(t, tr["t"], tr["q"][:, j]) for j in range(6)])
    return {"t": t.round(4).tolist(), "q": q.round(6).tolist(), "duration": tr["duration"]}


def main():
    P = Planning()
    for line in sys.stdin:
        try:
            req = json.loads(line)
        except json.JSONDecodeError:
            continue
        try:
            out = handle(P, req)
        except Exception as e:  # report, keep serving
            out = {"error": f"planner error: {e}"}
        out["id"] = req.get("id")
        print(json.dumps(out), flush=True)


if __name__ == "__main__":
    main()
