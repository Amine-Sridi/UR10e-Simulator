"""Stage 5: fair benchmark on held-out test queries. Same scene, same exact checker, every budget actually run.
Run: python -m planning.stage5   (writes planning/results/{stage5.json, bench_logs/*.log, benchmark.db})"""
import json
import subprocess
import sys
from pathlib import Path

import numpy as np

from . import bench

OUT = Path(__file__).parent / "results"
BUDGETS = [0.1, 0.5, 1.0, 5.0]
SEEDS = range(5)
N_BOOT = 2000


def boot_ci(runs, stat, rng):
    """Cluster bootstrap over queries (a query's seeds are correlated). Returns (point, lo95, hi95)."""
    by_q = {}
    for r in runs:
        by_q.setdefault(r["query"], []).append(r)
    qs = list(by_q)
    point = stat(runs)
    vals = []
    for _ in range(N_BOOT):
        sample = [r for q in rng.choice(qs, len(qs)) for r in by_q[q]]
        v = stat(sample)
        if v is not None and np.isfinite(v):
            vals.append(v)
    return [point, *(np.quantile(vals, [0.025, 0.975]).tolist() if vals else [None, None])]


def med(key):
    return lambda rs: float(np.median([r[key] for r in rs if r["solved"]])) if any(r["solved"] for r in rs) else None


def iqr(key):
    def f(rs):
        v = [r[key] for r in rs if r["solved"]]
        return float(np.subtract(*np.quantile(v, [0.75, 0.25]))) if v else None
    return f


def summarize(runs, baseline="RRTConnect"):
    rng = np.random.default_rng(0)
    table = {}
    for v in sorted({r["variant"] for r in runs}):
        table[v] = {}
        for B in BUDGETS:
            rs = [r for r in runs if r["variant"] == v and r["budget"] == B]
            base = {(r["query"], r["seed"]): r for r in runs if r["variant"] == baseline and r["budget"] == B}
            paired = [dict(r, base_time=base[(r["query"], r["seed"])]["time"]) for r in rs]
            table[v][str(B)] = {
                "runs": len(rs),
                "success": boot_ci(rs, lambda x: float(np.mean([r["solved"] for r in x])), rng),
                "time_median_solved_s": boot_ci(rs, med("time"), rng),
                "time_iqr_solved_s": iqr("time")(rs),
                "simplified_length_median_rad": boot_ci(rs, med("simplified_length"), rng),
                # total wall time of the baseline / total of this variant on the same (query, seed) runs, failures at budget
                "speedup_vs_baseline_total_time": boot_ci(paired, lambda x: sum(r["base_time"] for r in x) / sum(r["time"] for r in x), rng),
            }
    return table


def pick_filter(val):
    """Fastron vs MLP on validation queries only (budget 5 s): lower total time, success not lower."""
    variants = {f"RRTConnect+filter({m})": {"planner": "RRTConnect", "filter": str(OUT / f"filter_{m}.json")} for m in ("fastron", "mlp")}
    runs = bench.run(variants, val, budgets=[5.0], seeds=SEEDS)
    score = {v: (-np.mean([r["solved"] for r in runs if r["variant"] == v]), sum(r["time"] for r in runs if r["variant"] == v)) for v in variants}
    best = min(score, key=score.get)
    return best.split("(")[1][:-1], {v: {"success": -s[0], "total_time_s": s[1]} for v, s in score.items()}


def main():
    allq = json.loads((OUT / "queries.json").read_text())
    lam = json.loads((OUT / "stage4.json").read_text())["chosen_lambda"]
    filt, filt_val = pick_filter(allq["val"])
    print("filter chosen on val:", filt, filt_val, flush=True)
    F, D = str(OUT / f"filter_{filt}.json"), str(OUT / "cvae_decoder.json")
    variants = {
        "RRTConnect": {"planner": "RRTConnect"},
        "RRTstar": {"planner": "RRTstar"},
        "LazyPRM": {"planner": "LazyPRM"},
        "RRTConnect+filter": {"planner": "RRTConnect", "filter": F},
        "RRTConnect+sampler": {"planner": "RRTConnect", "decoder": D, "lam": lam},
        "RRTConnect+filter+sampler": {"planner": "RRTConnect", "filter": F, "decoder": D, "lam": lam},
    }
    runs = bench.run(variants, allq["test"], BUDGETS, SEEDS)
    logs = OUT / "bench_logs"
    logs.mkdir(exist_ok=True)
    setup = (f"UR10e work cell (public/models/workcell.json); {len(allq['test'])} held-out queries x {len(SEEDS)} seeds; "
             f"exact checker coal+pinocchio, margin 1e-5 m, edge resolution 0.01 rad; filter={filt}; lambda={lam}")
    for B in BUDGETS:
        bench.write_ompl_log(logs / f"budget_{B:g}s.log", f"ur10e_workcell_budget_{B:g}s", [r for r in runs if r["budget"] == B],
                             B, setup, ",".join(map(str, SEEDS)))
    res = {"filter_choice_on_val": {"chosen": filt, "val": filt_val}, "lambda": lam, "variants": variants,
           "summary": summarize(runs), "runs": runs}
    (OUT / "stage5.json").write_text(json.dumps(res, indent=1))
    db = OUT / "benchmark.db"  # Planner Arena database, built by OMPL's own log parser
    db.unlink(missing_ok=True)
    subprocess.run([sys.executable, "-m", "ompl.ompl_benchmark_statistics", "-d", str(db), *sorted(map(str, logs.glob("*.log")))],
                   check=True)
    print(json.dumps(res["summary"], indent=1))


if __name__ == "__main__":
    main()
