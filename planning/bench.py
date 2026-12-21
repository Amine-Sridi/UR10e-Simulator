"""Benchmark runner: one fresh process per (variant, seed), pinned to its own physical core, fixed task order.
Also writes OMPL benchmark logs (the format ompl_benchmark_statistics.py parses for Planner Arena)."""
import json
import multiprocessing as mp
import os
import platform
import time
from pathlib import Path

import numpy as np

OUT = Path(__file__).parent / "results"


def physical_cores():
    """One logical CPU per physical core (hyperthread siblings share execution units and would skew timings)."""
    seen, cores = set(), []
    for cpu in sorted(os.sched_getaffinity(0)):
        sib = Path(f"/sys/devices/system/cpu/cpu{cpu}/topology/thread_siblings_list").read_text().strip()
        if sib not in seen:
            seen.add(sib)
            cores.append(cpu)
    return cores


def _worker(variant, spec, seed, queries, budgets, core, out_q):
    os.sched_setaffinity(0, {core})
    from ompl import util as ou
    ou.RNG.setSeed(1 + seed)  # before any OMPL RNG exists in this fresh process
    from .learned import RejectFilter
    from .plan import Planning, path_length
    from .sampler import Decoder
    filt = RejectFilter.load(spec["filter"]) if spec.get("filter") else None
    ctx = dict(decoder=Decoder(spec["decoder"]), lam=spec["lam"]) if spec.get("decoder") else None
    P = Planning(filt=filt, sampler_ctx=ctx)
    for bi, B in enumerate(budgets):
        for qd in queries:
            if ctx is not None:
                ctx["rng"] = np.random.default_rng([seed, qd["id"], bi])
            r = P.solve(np.array(qd["start"]), np.array(qd["goal"]), B, planner=spec["planner"])
            st = [r["plan_stats"][k] for k in ("config", "edge")]
            out_q.put(dict(variant=variant, seed=seed, budget=B, query=qd["id"], solved=r["solved"], time=r["t_plan"],
                           simplify_time=r.get("t_simplify"), length=path_length(r["raw"]) if r["solved"] else None,
                           simplified_length=path_length(r["path"]) if r["solved"] else None,
                           exact_checks=sum(s["exact"] for s in st), filter_rejections=sum(s["rejected"] for s in st),
                           filter_time=sum(s["t_filter"] for s in st), exact_time=sum(s["t_free"] + s["t_coll"] for s in st)))
    out_q.put(("done", core))


def run(variants, queries, budgets, seeds):
    """variants: {name: spec}. Returns list of run records."""
    ctx = mp.get_context("spawn")
    out_q = ctx.Queue()
    tasks = [(v, spec, s) for s in seeds for v, spec in variants.items()]  # interleaved: every variant sees the same co-load
    cores, running, results = physical_cores(), {}, []
    while tasks or running:
        while tasks and len(running) < len(cores):
            core = next(c for c in cores if c not in running)
            p = ctx.Process(target=_worker, args=(*tasks.pop(0), queries, budgets, core, out_q))
            p.start()
            running[core] = p
        try:
            r = out_q.get(timeout=10)
        except Exception:  # queue.Empty: make sure nobody died without reporting (e.g. a segfault)
            dead = [p for p in running.values() if not p.is_alive() and p.exitcode != 0]
            if dead:
                raise RuntimeError(f"benchmark worker died with exit code {dead[0].exitcode}")
            continue
        if isinstance(r, tuple):  # a worker finished: free its core
            running.pop(r[1]).join()
        else:
            results.append(r)
    return results


def write_ompl_log(path, name, records, budget, setup_text, seeds):
    """One experiment = one time budget; runs = queries x seeds for each planner variant."""
    props = [("time", "REAL"), ("solved", "BOOLEAN"), ("solution length", "REAL"), ("simplified solution length", "REAL"),
             ("simplification time", "REAL"), ("query", "INTEGER"), ("seed", "INTEGER"), ("exact collision checks", "INTEGER"),
             ("filter rejections", "INTEGER")]
    variants = sorted({r["variant"] for r in records})
    lines = ["OMPL version 2.0.3", f"Experiment {name}", f"Running on {platform.node()}",
             f"Starting at {time.strftime('%Y-%m-%d %H:%M:%S')}", "<<<|", setup_text, "|>>>", "<<<|", platform.processor() or platform.machine(), "|>>>",
             f"{seeds} is the random seed", f"{budget} seconds per run", "0 MB per run",
             f"{sum(r['variant'] == variants[0] for r in records)} runs per planner",
             f"{sum(r['time'] + (r['simplify_time'] or 0) for r in records):.3f} seconds spent to collect the data", "0 enum types",
             f"{len(variants)} planners"]
    fmt = lambda x: "" if x is None else str(int(x)) if isinstance(x, bool) else f"{x}"
    for v in variants:
        runs = [r for r in records if r["variant"] == v]
        lines += [f"geometric_{v.replace('+', '_')}", "0 common properties", f"{len(props)} properties for each run"]
        lines += [f"{n} {t}" for n, t in props]
        lines.append(f"{len(runs)} runs")
        for r in runs:
            vals = [r["time"], r["solved"], r["length"], r["simplified_length"], r["simplify_time"], r["query"], r["seed"],
                    r["exact_checks"], r["filter_rejections"]]
            lines.append("".join(fmt(x) + "; " for x in vals))
        lines.append(".")
    Path(path).write_text("\n".join(lines) + "\n")


def load_queries(name):
    return json.loads((OUT / "queries.json").read_text())[name]
