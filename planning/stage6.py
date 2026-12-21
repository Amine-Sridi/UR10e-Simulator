"""Stage 6: plan -> TOPP-RA -> servoJ execution on URSim through the bridge's servo_path, with RTDE logging.
Run (URSim running, robot powered on):  [TABLE_SAFETY_PLANE=1] python -m planning.stage6 [robot_ip]
Executes the first N_QUERIES held-out test queries whose start/goal share the robot's current shoulder-lift band,
each preceded by a planned transit from wherever the robot is. Writes planning/results/stage6.json."""
import importlib.util
import json
import os
import sys
from pathlib import Path

import numpy as np

from .bench import load_queries
from .plan import SHIPPED, Planning, dense_valid
from .scene import Scene
from .trajectory import DT, time_parametrize

OUT = Path(__file__).parent / "results"
BRIDGE = Path(__file__).parent.parent / "backend" / "rtde" / "rtde_bridge.py"
N_QUERIES = 20
BUDGET = 5.0
BAND_CUTS = np.radians([-270.0, 90.0])  # shoulder-lift cuts between disconnected C-free components (Stage 2)


def band(q):
    return int(np.searchsorted(BAND_CUTS, q[1]))


def load_bridge():
    spec = importlib.util.spec_from_file_location("rtde_bridge", BRIDGE)
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


def plan_motion(P, a, b, seed_note):
    r = P.solve(a, b, BUDGET, planner=SHIPPED["planner"])
    if not r["solved"]:
        raise RuntimeError(f"no path within {BUDGET} s ({seed_note})")
    path = np.asarray(r["path"])
    assert dense_valid(P.scene, path) is None, "planned path fails dense re-check"
    tr = time_parametrize(path, P.scene)
    bad = [i for i, q in enumerate(tr["q"]) if P.scene.in_collision(q)]
    assert not bad, f"time-parametrized samples in collision: {bad[:5]}"
    return tr


def execute(bridge, rc, rr, tr):
    log, stopped = bridge.servo_path(rc, rr, tr["q"], DT)
    t = np.array([x[0] for x in log])
    actual, target = np.array([x[1] for x in log]), np.array([x[2] for x in log])
    return t, actual, target, stopped


def report(scene, motions):
    """in collision: physical contact (uniform scene margin). below min distance: free, but inside a scene min_distances
    band (e.g. UR clamping protection) that the planner keeps out of."""
    phys = Scene(margin=scene.margin, min_distances=False)
    rows = []
    for m in motions:
        actual, target, cmd = m["actual"], m["target"], m["cmd"]
        # instantaneous error includes servoJ's lookahead lag; path deviation = distance to nearest commanded sample
        inst = np.abs(actual - target).max(axis=1)
        dev = np.array([np.abs(cmd - a).max(axis=1).min() for a in actual])
        colliding = int(sum(phys.in_collision(a) for a in actual))
        below_min = int(sum(scene.in_collision(a) for a in actual)) - colliding
        rows.append({"kind": m["kind"], "query": m["query"], "duration_s": m["duration"], "samples_logged": len(actual),
                     "max_abs_error_vs_current_target_rad": float(inst.max()),
                     "max_path_deviation_rad": float(dev.max()),
                     "final_error_rad": float(np.abs(actual[-1] - cmd[-1]).max()),
                     "protective_stop": bool(m["stopped"]), "logged_configs_in_collision": colliding,
                     "logged_configs_below_min_distance_only": below_min})
    return rows


def main():
    host = sys.argv[1] if len(sys.argv) > 1 else "127.0.0.1"
    bridge = load_bridge()
    rr = bridge.RTDEReceiveInterface(host)
    rc = bridge.RTDEControlInterface(host)
    P = Planning()
    q = np.array(rr.getActualQ())
    if P.scene.in_collision(q):
        raise SystemExit(f"robot's current configuration {np.degrees(q).round(1)} deg is in collision with the scene")
    test = [x for x in load_queries("test") if band(x["start"]) == band(x["goal"]) == band(q)][:N_QUERIES]
    if len(test) < N_QUERIES:
        raise SystemExit(f"only {len(test)} test queries in the robot's shoulder-lift band {band(q)}")

    motions = []
    try:
        for x in test:
            for kind, goal in (("transit", np.array(x["start"])), ("query", np.array(x["goal"]))):
                q = np.array(rr.getActualQ())
                tr = plan_motion(P, q, goal, f"{kind} {x['id']}")
                t, actual, target, stopped = execute(bridge, rc, rr, tr)
                motions.append(dict(kind=kind, query=x["id"], duration=float(tr["duration"]), actual=actual, target=target,
                                    cmd=tr["q"], stopped=stopped))
                print(kind, x["id"], f"{tr['duration']:.2f} s", "PROTECTIVE STOP" if stopped else "ok", flush=True)
                if stopped:
                    raise RuntimeError("protective stop")
    finally:
        rc.stopScript()
        rc.disconnect()
        rows = report(P.scene, motions)
        q_rows = [r for r in rows if r["kind"] == "query"]
        # set by whoever configured PolyScope (Installation > Safety > Planes); the planner cannot read it back over RTDE
        plane = os.environ.get("TABLE_SAFETY_PLANE") == "1"
        res = {"robot_host": host, "planner": SHIPPED, "dt": DT, "table_safety_plane_configured": plane, "motions": rows,
               "summary": {"queries_executed": len(q_rows), "motions_executed": len(rows),
                           "protective_stops": sum(r["protective_stop"] for r in rows),
                           "logged_configs": sum(r["samples_logged"] for r in rows),
                           "logged_configs_in_collision": sum(r["logged_configs_in_collision"] for r in rows),
                           "logged_configs_below_min_distance_only": sum(r["logged_configs_below_min_distance_only"] for r in rows),
                           "max_path_deviation_rad": max((r["max_path_deviation_rad"] for r in rows), default=None),
                           "max_abs_error_vs_current_target_rad": max((r["max_abs_error_vs_current_target_rad"] for r in rows), default=None),
                           "max_final_error_rad": max((r["final_error_rad"] for r in rows), default=None)}}
        (OUT / "stage6.json").write_text(json.dumps(res, indent=1))
        print(json.dumps(res["summary"], indent=1))
        np.savez_compressed(OUT / "stage6_rtde_log.npz", **{f"{m['kind']}_{m['query']}_actual": m["actual"] for m in motions},
                            **{f"{m['kind']}_{m['query']}_target": m["target"] for m in motions})


if __name__ == "__main__":
    main()
