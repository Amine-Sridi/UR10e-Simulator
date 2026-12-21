"""Stage 1: ground truth. ACM evidence, FK vs UR DH, limits vs datasheet, coal vs FCL cross-validation.
Run: python -m planning.stage1   (writes planning/results/stage1.json)"""
import json
import time
from pathlib import Path

import numpy as np
import pinocchio as pin
import trimesh
from trimesh.proximity import signed_distance

from .crosscheck import FclChecker
from .scene import SCENE_FILE, Scene

OUT = Path(__file__).parent / "results"

# UR "DH parameters for calculations of kinematics and dynamics", UR10e/UR12e table (standard DH)
# https://www.universal-robots.com/articles/ur/application-installation/dh-parameters-for-calculations-of-kinematics-and-dynamics/
DH = dict(a=[0, -0.6127, -0.57155, 0, 0, 0], d=[0.1807, 0, 0, 0.17415, 0.11985, 0.11655],
          alpha=[np.pi / 2, 0, 0, np.pi / 2, -np.pi / 2, 0])
# UR10e technical specification, https://www.universal-robots.com/manuals/latest/en/datasheets/ur10e/ (Updated December 2026)
DATASHEET = {"range_deg": [360] * 6, "speed_deg_s": [120, 120, 180, 180, 180, 180]}


def dh_fk(q):
    T = np.eye(4)
    for th, a, d, al in zip(q, DH["a"], DH["d"], DH["alpha"]):
        ct, st, ca, sa = np.cos(th), np.sin(th), np.cos(al), np.sin(al)
        T = T @ np.array([[ct, -st * ca, st * sa, a * ct], [st, ct * ca, -ct * sa, a * st], [0, sa, ca, d], [0, 0, 0, 1]])
    return T


def pair_rates(n, seed):
    """Collision rate of every candidate pair, ACM off, uniform over the URDF limits."""
    s = Scene(use_acm=False, apply_joint_limits=False, min_distances=False)
    qs = s.sample(np.random.default_rng(seed), n)
    hits = np.array([s.pair_collisions(q) for q in qs])
    return {"n": n, "seed": seed, "pairs": [{"pair": sorted(s.pair_names(p)), "excluded": s.pair_names(p) in s.acm,
                                             "collision_rate": float(hits[:, k].mean())} for k, p in enumerate(s.pairs)]}


def adjacent_overlap(n_points=60_000, seed=0):
    """An adjacent pair's relative pose depends on one joint only, so sweep that joint over its URDF range and measure
    how deep the child's solid reaches into the parent's (volume samples of the child, signed distance inside the
    parent: a lower bound at this sample density). Constant depth = joint seam, safe to exclude. Growing depth =
    link-on-link overlap the ACM would hide."""
    s = Scene(use_acm=False, apply_joint_limits=False, min_distances=False)
    rng = np.random.default_rng(seed)
    meshes = {}
    for i, g in enumerate(s.geom.geometryObjects[: len(s.names) - len(s.spec["obstacles"])]):
        m = trimesh.load(g.meshPath)
        inside = []  # rejection sampling in 1000-point chunks (trimesh.sample.volume_mesh does it in one batch: OOM)
        while sum(map(len, inside)) < n_points:
            c = rng.uniform(*m.bounds, size=(1000, 3))
            inside.append(c[m.contains(c)])
        meshes[i] = (m, np.vstack(inside + [m.vertices]))
    rows = []
    for jid in range(1, s.model.njoints):
        a = next(i for i in meshes if s.geom.geometryObjects[i].parentJoint == s.model.parents[jid])
        b = next(i for i in meshes if s.geom.geometryObjects[i].parentJoint == jid)
        k = jid - 1
        step = 2 if s.model.names[jid] == "elbow_joint" else 30
        curve = []
        for deg in np.arange(np.degrees(s.lower[k]), np.degrees(s.upper[k]) + 1e-9, step):
            q = np.zeros(s.model.nq)
            q[k] = np.radians(deg)
            pin.forwardKinematics(s.model, s.data, q)
            pin.updateGeometryPlacements(s.model, s.data, s.geom, s.gdata)
            M = s.gdata.oMg[a].actInv(s.gdata.oMg[b])
            p = meshes[b][1] @ M.rotation.T + M.translation
            lo, hi = meshes[a][0].bounds
            p = p[((p >= lo) & (p <= hi)).all(1)]
            depth = 0.0
            for c in np.array_split(p, len(p) // 1000 + 1):  # trimesh memory grows with rays x candidate triangles
                c = c[meshes[a][0].contains(c)]
                if len(c):
                    depth = max(depth, float(signed_distance(meshes[a][0], c).max()))
            curve.append((float(deg), depth))
        print(f"overlap sweep {s.model.names[jid]} done", flush=True)
        d = np.array([c[1] for c in curve])
        rows.append({"joint": s.model.names[jid], "pair": [s.names[a], s.names[b]], "step_deg": step,
                     "depth_mm_min": d.min() * 1e3, "depth_mm_max": d.max() * 1e3, "curve_deg_mm": [(x, y * 1e3) for x, y in curve]})
    return rows


def elbow_limit_from_rule(rows):
    """Largest symmetric elbow range whose overlap stays <= 2x the overlap at 0 deg."""
    curve = dict(next(r for r in rows if r["joint"] == "elbow_joint")["curve_deg_mm"])
    limit = 2 * curve[0.0]
    ok = 0.0
    for deg in sorted({abs(x) for x in curve}):
        if curve[deg] > limit or curve[-deg] > limit:
            break
        ok = deg
    return {"seam_depth_mm_at_0deg": curve[0.0], "threshold_mm": limit, "max_abs_elbow_deg": ok}


def fk_check(n, seed):
    s = Scene()
    qs = s.sample(np.random.default_rng(seed), n)
    pos, rot = [], []
    for q in qs:
        T_pin, T_dh = s.tool_pose(q).homogeneous, dh_fk(q)
        pos.append(np.linalg.norm(T_pin[:3, 3] - T_dh[:3, 3]) * 1000)
        R = T_pin[:3, :3].T @ T_dh[:3, :3]
        rot.append(np.degrees(np.arccos(np.clip((np.trace(R) - 1) / 2, -1, 1))))
    return {"n": n, "seed": seed, "frames": "URDF base->tool0 vs DH frame 0->6",
            "max_pos_err_mm": float(max(pos)), "max_rot_err_deg": float(max(rot))}


def limits_check():
    s = Scene()
    rows = []
    for k, name in enumerate(s.model.names[1:]):
        urdf_range = float(np.degrees(s.model.upperPositionLimit[k]))
        urdf_speed = float(np.degrees(s.model.velocityLimit[k]))
        rows.append({"joint": name, "urdf_range_deg": round(urdf_range, 6), "datasheet_range_deg": DATASHEET["range_deg"][k],
                     "planning_range_deg": [round(float(np.degrees(s.lower[k])), 6), round(float(np.degrees(s.upper[k])), 6)],
                     "urdf_speed_deg_s": round(urdf_speed, 6), "datasheet_speed_deg_s": DATASHEET["speed_deg_s"][k],
                     "range_match": bool(np.isclose(urdf_range, DATASHEET["range_deg"][k])),
                     "speed_match": bool(np.isclose(urdf_speed, DATASHEET["speed_deg_s"][k]))})
    return {"joints": rows, "accel_limit": "not stated in the URDF (no acceleration attribute) nor in the datasheet"}


def boundary_configs(s, n, seed):
    """n configs near the collision boundary: bisect segments between a free and a colliding uniform sample.
    A random number of halvings (4..40) spreads distances-to-contact from centimetres down to ~1e-12 rad."""
    rng = np.random.default_rng(seed)
    out = []
    while len(out) < n:
        a, b = s.sample(rng, 2)
        ca, cb = s.in_collision(a), s.in_collision(b)
        if ca == cb:
            continue
        free, hit = (b, a) if ca else (a, b)
        for _ in range(rng.integers(4, 41)):
            mid = (free + hit) / 2
            if s.in_collision(mid):
                hit = mid
            else:
                free = mid
        out += [free, hit]
    return np.array(out[:n])


def classify(d):
    """Every disagreement gets a mechanism (thresholds = the documented tolerances below)."""
    if d["coal"] and not d["fcl"] and 0 < d["coal_distance_m"] <= 1e-6 + 1e-15:
        return "coal GJK tolerance 1e-6: separation <= 1 um reported as collision (conservative)"
    if max(abs(d["coal_distance_m"]), abs(d["fcl_distance_m"])) < 1e-10:
        return "exact contact (|distance| < 1e-10 m): tie at floating-point precision"
    if not d["coal"] and d["fcl"] and d["coal_distance_m"] <= 0:
        return "coal collide at margin 0 misses a link-box overlap that FCL and coal's own distance query report"
    return "UNEXPLAINED"


def cross_validate(n, seed, near_boundary=False):
    s0 = Scene(margin=0.0)  # raw geometry comparison
    s = Scene()  # the checker the planner uses (10 um margin)
    f = FclChecker(SCENE_FILE, [s0.pair_names(p) for p in s0.pairs])
    order = [f.pairs.index(tuple(sorted(s0.pair_names(p)))) for p in s0.pairs]  # fcl index for each coal pair
    qs = boundary_configs(s0, n, seed) if near_boundary else s0.sample(np.random.default_rng(seed), n)

    t0 = time.perf_counter()
    coal_any = np.array([s.in_collision(q) for q in qs])
    t_coal = (time.perf_counter() - t0) / n
    t0 = time.perf_counter()
    fcl_pairs = np.array([f.pair_collisions(q) for q in qs])[:, order]
    t_fcl = (time.perf_counter() - t0) / n
    coal0_pairs = np.array([s0.pair_collisions(q) for q in qs])
    fcl_any = fcl_pairs.any(1)

    disagreements = []
    for k in np.flatnonzero((coal0_pairs != fcl_pairs).any(1)):
        dc, df = s0.pair_distances(qs[k]), f.pair_distances(qs[k])[order]
        for j in np.flatnonzero(coal0_pairs[k] != fcl_pairs[k]):
            d = {"config": int(k), "q": qs[k].tolist(), "pair": sorted(s0.pair_names(s0.pairs[j])),
                 "coal": bool(coal0_pairs[k, j]), "fcl": bool(fcl_pairs[k, j]),
                 "coal_distance_m": float(dc[j]), "fcl_distance_m": float(df[j])}
            d["explanation"] = classify(d)
            if not d["coal"]:  # coal missed it: which security margin would have caught it?
                d["smallest_catching_margin_m"] = next((m for m in (1e-12, 1e-9, 1e-7, 1e-6, 1e-5, 1e-4, 1e-3)
                                                        if Scene(margin=m).in_collision(qs[k])), None)
            disagreements.append(d)
    counts = {}
    for d in disagreements:
        counts[d["explanation"]] = counts.get(d["explanation"], 0) + 1

    both_free = np.flatnonzero(~coal0_pairs.any(1) & ~fcl_any)
    contained = [(int(both_free[i]), h) for i, h in enumerate(f.containment(qs[both_free])) if h]
    free_d = np.array([s0.pair_distances(q).min() for q in qs[~coal0_pairs.any(1)]])
    return {"n": n, "seed": seed, "set": "near-boundary (bisection)" if near_boundary else "uniform in planning limits",
            "free_min_distance_m_quantiles": dict(zip(["min", "p1", "p10", "p50", "p90"], np.quantile(free_d, [0, .01, .1, .5, .9]).tolist())),
            "free_within_1mm": int((free_d < 1e-3).sum()), "free_within_1um": int((free_d < 1e-6).sum()),
            "collision_fraction": {"coal_margin0": float(coal0_pairs.any(1).mean()), "fcl": float(fcl_any.mean()),
                                   "coal_planning_margin": float(coal_any.mean())},
            "configs_disagreeing_margin0": int((coal0_pairs.any(1) != fcl_any).sum()),
            "pair_disagreements_by_explanation": counts,
            "fcl_collides_but_planning_checker_free": int((fcl_any & ~coal_any).sum()),
            "pair_level_disagreements": disagreements,
            "both_free": int(len(both_free)), "containment_hits_on_both_free": contained,
            "time_per_check_us": {"coal_planning_checker": t_coal * 1e6, "fcl_python_all_pairs": t_fcl * 1e6}}


def flange_clearance_by_wrist2():
    """Best forearm/flange mesh clearance reachable at each wrist_2 angle (max over wrist_1, wrist_3; the distance depends
    on the three wrist joints only). A scene min_distance above the minimum of this curve cuts wrist_2's range in pieces."""
    s = Scene(margin=0.0, min_distances=False)
    k = next(i for i, p in enumerate(s.pairs) if s.pair_names(p) == frozenset(("forearm_link", "wrist_3_link")))
    q, rows = np.array([0.0, -1.2, 0.8, 0.0, 0.0, 0.0]), []
    for w2 in range(140, 222, 4):
        best = 0.0
        for w1 in range(0, 360, 10):
            for w3 in range(0, 360, 45):
                q[3:] = np.radians([w1, w2, w3])
                best = max(best, s.pair_distances(q)[k])
        rows.append({"wrist_2_deg": w2, "max_clearance_mm": best * 1e3})
    scene_mm = [e["m"] * 1e3 for e in Scene().spec.get("min_distances", []) if set(e["pair"]) == {"forearm_link", "wrist_3_link"}]
    return {"curve": rows, "bottleneck_mm": min(r["max_clearance_mm"] for r in rows), "scene_min_distance_mm": scene_mm,
            "scene_keeps_wrist2_connected": all(m < min(r["max_clearance_mm"] for r in rows) for m in scene_mm)}


def main():
    OUT.mkdir(exist_ok=True)
    adj = adjacent_overlap()
    rule = elbow_limit_from_rule(adj)
    scene_elbow = Scene().spec["joint_limits_deg"]["elbow_joint"]
    res = {"pair_rates": pair_rates(10_000, 1), "adjacent_overlap": adj,
           "elbow_rule": {**rule, "scene_file_elbow_deg": scene_elbow,
                          "scene_matches_rule": scene_elbow == [-rule["max_abs_elbow_deg"], rule["max_abs_elbow_deg"]]},
           "flange_clearance_by_wrist2": flange_clearance_by_wrist2(), "fk": fk_check(20, 2), "limits": limits_check(),
           "crossval_uniform": cross_validate(10_000, 3), "crossval_boundary": cross_validate(10_000, 4, near_boundary=True)}
    (OUT / "stage1.json").write_text(json.dumps(res, indent=1))

    for r in adj:
        print(f'{r["joint"]:<20} {r["pair"][0]:>18}/{r["pair"][1]:<15} overlap {r["depth_mm_min"]:.2f}..{r["depth_mm_max"]:.2f} mm')
    print("elbow rule:", res["elbow_rule"])
    print("flange clearance:", {k: v for k, v in res["flange_clearance_by_wrist2"].items() if k != "curve"})
    print("fk:", res["fk"])
    for r in res["limits"]["joints"]:
        print("limits:", {k: v for k, v in r.items() if k != "joint"}, r["joint"])
    for k in ("crossval_uniform", "crossval_boundary"):
        print(k, json.dumps({x: y for x, y in res[k].items() if x != "pair_level_disagreements"}, indent=1))
    for r in res["pair_rates"]["pairs"]:
        print(f'{"EXCL" if r["excluded"] else "    "} {r["pair"][0]:>18} {r["pair"][1]:<18} rate={r["collision_rate"]:.4f}')


if __name__ == "__main__":
    main()
