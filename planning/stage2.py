"""Stage 2: queries + profile of RRT-Connect (+ shortcutting) before any learning.
Run: python -m planning.stage2   (writes planning/results/{queries.json, stage2.json, stage2_pyspy.txt})"""
import json
import multiprocessing as mp
import subprocess
import sys
from collections import Counter
from pathlib import Path

import numpy as np

OUT = Path(__file__).parent / "results"
FEAS_BUDGET = 30.0  # s; a query is "feasible" if RRT-Connect solves it within this (biases sets toward RRT-Connect-solvable)
N_CAND, WORKERS = 900, 10
SPLIT = {"profile": 50, "test": 60, "val": 50}  # rest of the feasible queries = extra training queries


def _candidates(seed=20):
    from .scene import Scene
    s, rng, out = Scene(), np.random.default_rng(seed), []
    while len(out) < N_CAND:
        a, b = s.sample(rng, 2)
        if not s.in_collision(a) and not s.in_collision(b):
            out.append((a.tolist(), b.tolist()))
    return out


def _feasibility_worker(k, cands, q):
    from ompl import util as ou
    ou.RNG.setSeed(1000 + k)  # before any OMPL RNG exists in this process
    from .plan import Planning, dense_valid
    P = Planning()
    for i in range(k, len(cands), WORKERS):  # fixed task order per worker -> deterministic sequence
        r = P.solve(np.array(cands[i][0]), np.array(cands[i][1]), FEAS_BUDGET)
        rec = {"i": i, "solved": r["solved"], "t_plan": r["t_plan"]}
        if r["solved"]:
            rec["path"] = r["path"].tolist()
            rec["dense_fail_segment"] = dense_valid(P.scene, r["path"])
        q.put(rec)


def make_queries():
    cands = _candidates()
    ctx = mp.get_context("spawn")
    q = ctx.Queue()
    procs = [ctx.Process(target=_feasibility_worker, args=(k, cands, q)) for k in range(WORKERS)]
    for p in procs:
        p.start()
    recs = sorted((q.get() for _ in cands), key=lambda r: r["i"])
    for p in procs:
        p.join()
    feasible = [r for r in recs if r["solved"]]
    sets, pos = {}, 0
    for name, n in SPLIT.items():
        sets[name] = feasible[pos:pos + n]
        pos += n
    sets["train_extra"] = feasible[pos:]
    queries = {name: [{"id": r["i"], "start": cands[r["i"]][0], "goal": cands[r["i"]][1],
                       **({"path": r["path"]} if name in ("profile", "train_extra") else {})} for r in rs]
               for name, rs in sets.items()}
    # Valid shoulder_lift angles form disjoint bands (between them the upper arm is in the table); the cuts sit in the gaps.
    band = lambda q: int(np.searchsorted([-270, 90], np.degrees(q[1])))
    same = [band(cands[r["i"]][0]) == band(cands[r["i"]][1]) for r in recs]
    meta_bands = {"same_band_feasible": sum(s and r["solved"] for s, r in zip(same, recs)), "same_band": sum(same),
                  "cross_band_feasible": sum(not s and r["solved"] for s, r in zip(same, recs)), "cross_band": len(same) - sum(same)}
    meta = {"shoulder_lift_bands": meta_bands, "candidates": len(cands), "feasible": len(feasible), "infeasible_at_budget": len(cands) - len(feasible),
            "feasibility_budget_s": FEAS_BUDGET, "sizes": {k: len(v) for k, v in queries.items()},
            "feasibility_paths_failing_dense_recheck": sum(r.get("dense_fail_segment") is not None for r in feasible)}
    (OUT / "queries.json").write_text(json.dumps({"meta": meta, **queries}))
    return meta


def profile(budget=FEAS_BUDGET, seed=1):
    """Plan the 50 profile queries sequentially in this process; return per-query timings and check stats."""
    from ompl import util as ou
    ou.RNG.setSeed(seed)
    from .plan import Planning, path_length
    P = Planning()
    rows = []
    for qd in json.loads((OUT / "queries.json").read_text())["profile"]:
        r = P.solve(np.array(qd["start"]), np.array(qd["goal"]), budget)
        rows.append({"id": qd["id"], "solved": r["solved"], "t_plan": r["t_plan"], "plan_stats": r["plan_stats"],
                     "t_simplify": r.get("t_simplify", 0.0), "simplify_stats": r.get("simplify_stats"),
                     "length": path_length(r["path"]) if r["solved"] else None})
    return rows


def pyspy_split(raw_file):
    """Fraction of in-solve samples by category, from a py-spy --native raw profile."""
    c, n = Counter(), 0
    for line in open(raw_file):
        stack, k = line.rsplit(" ", 1)
        if "RRTConnect::solve" not in stack:
            continue
        k = int(k)
        n += k
        if "in_collision" in stack:
            c["exact collision check"] += k
        elif "plan.py" in stack:
            c["python validator glue"] += k
        elif "NearestNeighbors" in stack:
            c["nearest neighbour"] += k
        elif "ampleUniform" in stack or "RNG" in stack:
            c["sampling"] += k
        else:
            c["other OMPL"] += k
    return {"samples_in_solve": n, **{k: v / n for k, v in c.items()}}


def summarize(rows, split):
    def tot(key, kinds=("config", "edge"), phase=("plan_stats", "simplify_stats")):
        return sum(r[p][k][key] for r in rows for p in phase if r.get(p) for k in kinds)

    T_plan, T_simp = sum(r["t_plan"] for r in rows), sum(r["t_simplify"] for r in rows)
    T = T_plan + T_simp
    t_cfg = tot("t_free", ("config",), ("plan_stats",)) + tot("t_coll", ("config",), ("plan_stats",))
    t_edge = tot("t_free", ("edge",), ("plan_stats",)) + tot("t_coll", ("edge",), ("plan_stats",))
    t_samp = split.get("sampling", 0) * T_plan
    t_nn = split.get("nearest neighbour", 0) * T_plan
    t_coll = tot("t_coll")  # every exact check that found a collision, planning + shortcutting
    n_exact = tot("exact")
    per_query = [(r["t_plan"] + r["t_simplify"]) / max(1e-12, r["t_plan"] + r["t_simplify"] - sum(
        r[p][k]["t_coll"] for p in ("plan_stats", "simplify_stats") if r.get(p) for k in ("config", "edge"))) for r in rows]
    frac = {k: {"checked": tot("exact", (k,), ("plan_stats",)), "colliding": tot("exact_coll", (k,), ("plan_stats",))} for k in ("config", "edge")}
    for v in frac.values():
        v["fraction_colliding"] = v["colliding"] / max(1, v["checked"])
    return {
        "queries": len(rows), "solved": sum(r["solved"] for r in rows),
        "t_plan_s": {"total": T_plan, "median": float(np.median([r["t_plan"] for r in rows])),
                     "p90": float(np.quantile([r["t_plan"] for r in rows], .9)), "max": max(r["t_plan"] for r in rows)},
        "t_simplify_total_s": T_simp,
        "planning_time_split_s": {"config checks": t_cfg, "edge checks": t_edge, "sampling": t_samp, "nearest neighbour": t_nn,
                                  "other": T_plan - t_cfg - t_edge - t_samp - t_nn},
        "shortcutting_time_split_s": {"exact checks": tot("t_free", phase=("simplify_stats",)) + tot("t_coll", phase=("simplify_stats",)),
                                      "other": T_simp - tot("t_free", phase=("simplify_stats",)) - tot("t_coll", phase=("simplify_stats",))},
        "planning_checked_states": frac,
        "exact_time_on_colliding_checks_s": t_coll, "exact_checks": n_exact,
        "mean_exact_check_us": {"free": 1e6 * tot("t_free") / max(1, n_exact - tot("exact_coll")),
                                "colliding": 1e6 * t_coll / max(1, tot("exact_coll"))},
        "amdahl_ceiling_total": T / (T - t_coll),
        "amdahl_ceiling_per_query": {"median": float(np.median(per_query)), "max": float(max(per_query))},
        "breakeven_filter_inference_us": 1e6 * t_coll / n_exact,
    }


def main():
    if sys.argv[1:] == ["profile-only"]:  # child under py-spy
        profile()
        return
    OUT.mkdir(exist_ok=True)
    meta = make_queries()
    print("queries:", meta, flush=True)
    rows = profile()  # timing run, no profiler attached
    subprocess.run([str(Path(sys.executable).parent / "py-spy"), "record", "--native", "-r", "500", "-f", "raw", "-o", str(OUT / "stage2_pyspy.txt"), "--",
                    sys.executable, "-m", "planning.stage2", "profile-only"], check=True, capture_output=True)
    split = pyspy_split(OUT / "stage2_pyspy.txt")
    res = {"queries_meta": meta, "pyspy_in_solve_fractions": split, "summary": summarize(rows, split), "per_query": rows}
    (OUT / "stage2.json").write_text(json.dumps(res, indent=1))
    print(json.dumps({k: v for k, v in res.items() if k != "per_query"}, indent=1))


if __name__ == "__main__":
    main()
