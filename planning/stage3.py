"""Stage 3: learned reject-only collision filters (Fastron vs MLP).
Run: python -m planning.stage3   (writes planning/results/{stage3.json, filter_fastron.json, filter_mlp.json})"""
import json
import time
from pathlib import Path

import numpy as np

from .learned import MLP, Fastron, features
from .plan import RESOLUTION, _bisection_order
from .scene import Scene

OUT = Path(__file__).parent / "results"
# clearance strata for free configs (m). No free config clears 21 mm: base_link_inertia-upper_arm_link stays 20.6-21.0 mm
# over the whole joint range, so min-over-pairs clearance is capped there (max measured -> stage3.json data.free_clearance_max_mm)
FREE_BINS = [0.0, 1e-3, 1e-2, np.inf]
NEAR_RAD = 0.02  # a colliding config is "near" if a free config lies within this C-space step along one of 16 probes
EDGE_FREE_REJECT_TARGET = 0.01  # threshold: at most 1% of free calibration edges may be rejected
EDGE_MAX_LEN = 5.7  # rad; OMPL's default RRT-Connect range for this space (0.2 x max extent)


def label(s, Q):
    return np.array([1 if s.in_collision(q) else -1 for q in Q], np.int8)


def clip(s, Q):
    return np.clip(Q, s.lower, s.upper)


def near_contact(s, rng, n, sigma=0.02):
    """Bisect free/colliding uniform pairs to the boundary (8..30 halvings), then jitter by N(0, sigma)."""
    out = []
    while len(out) < n:
        a, b = s.sample(rng, 2)
        ca, cb = s.in_collision(a), s.in_collision(b)
        if ca == cb:
            continue
        free, hit = (b, a) if ca else (a, b)
        for _ in range(rng.integers(8, 31)):
            mid = (free + hit) / 2
            if s.in_collision(mid):
                hit = mid
            else:
                free = mid
        out.append(free if rng.random() < 0.5 else hit)
    return clip(s, np.array(out) + rng.normal(0, sigma, (n, 6)))


def dataset(s, rng, n_uniform, n_near):
    Q = np.vstack([s.sample(rng, n_uniform), near_contact(s, rng, n_near)])
    return Q, label(s, Q)


def free_edges(s, rng, n):
    """Random free edges with planner-like lengths (uniform in (0, EDGE_MAX_LEN]), exact-checked at RESOLUTION."""
    out = []
    while len(out) < n:
        a = s.sample(rng, 1)[0]
        if s.in_collision(a):
            continue
        d = rng.normal(size=6)
        b = np.clip(a + d / np.linalg.norm(d) * rng.uniform(0, EDGE_MAX_LEN), s.lower, s.upper)
        k = max(1, int(np.ceil(np.linalg.norm(b - a) / RESOLUTION)))
        states = a + (b - a) * (np.array((k,) + _bisection_order(k), float)[:, None] / k)
        if not any(s.in_collision(q) for q in states):
            out.append(states)
    return out


def strata(s0, rng, Q, y):
    """Free: clearance bin (coal distance at margin 0). Colliding: 'near' if a free config is within NEAR_RAD.
    Returns (stratum per config, max free clearance in m)."""
    out, dmax = [], 0.0
    for q, l in zip(Q, y):
        if l < 0:
            d = s0.pair_distances(q).min()
            dmax = max(dmax, d)
            out.append("free " + next(f"[{FREE_BINS[i]*1e3:g},{FREE_BINS[i+1]*1e3:g}) mm" for i in range(len(FREE_BINS) - 1) if d < FREE_BINS[i + 1]))
        else:
            dirs = rng.normal(size=(16, 6))
            probes = clip(s0, q + dirs / np.linalg.norm(dirs, axis=1, keepdims=True) * NEAR_RAD)
            out.append("colliding near" if any(not s0.in_collision(p) for p in probes) else "colliding deep")
    return np.array(out), dmax


def train_mlp(F, y, seed=0, hidden=256, epochs=20):
    import torch
    torch.manual_seed(seed)
    torch.set_num_threads(8)
    net = torch.nn.Sequential(torch.nn.Linear(12, hidden), torch.nn.ReLU(), torch.nn.Linear(hidden, hidden), torch.nn.ReLU(),
                              torch.nn.Linear(hidden, hidden), torch.nn.ReLU(), torch.nn.Linear(hidden, 1))
    opt = torch.optim.Adam(net.parameters(), 1e-3)
    X, Y = torch.tensor(F, dtype=torch.float32), torch.tensor((y > 0).astype(np.float32))
    g = torch.Generator().manual_seed(seed)
    for _ in range(epochs):
        for idx in torch.randperm(len(X), generator=g).split(2048):
            opt.zero_grad()
            torch.nn.functional.binary_cross_entropy_with_logits(net(X[idx])[:, 0], Y[idx]).backward()
            opt.step()
    lin = [m for m in net if isinstance(m, torch.nn.Linear)]
    return MLP([m.weight.detach().numpy().T for m in lin], [m.bias.detach().numpy() for m in lin])


def edge_scores(model, edges):
    """Max score over each edge's states (an edge is rejected iff its max score exceeds the threshold)."""
    return np.array([model.score(features(e)).max() for e in edges])


def evaluate(model, s, cal, test, cal_edges, test_edges, strat):
    (Qc, yc), (Qt, yt) = cal, test
    sc, st = model.score(features(Qc)), model.score(features(Qt))
    ec, et = edge_scores(model, cal_edges), edge_scores(model, test_edges)
    # threshold: smallest score s.t. <= target fraction of free calibration EDGES is rejected
    tau = float(np.quantile(ec, 1 - EDGE_FREE_REJECT_TARGET))
    tau_cfg = float(np.quantile(sc[yc < 0], 1 - 0.005))  # alternative: 0.5% of free calibration CONFIGS

    def report(t):
        rej = st > t
        by = {}
        for name in sorted(set(strat)):
            m = strat == name
            by[name] = {"n": int(m.sum()), "rejected": int(rej[m].sum()), "rate": float(rej[m].mean())}
        return {"threshold": t, "test_free_configs_wrongly_rejected": int((rej & (yt < 0)).sum()), "test_free_configs": int((yt < 0).sum()),
                "test_colliding_rejected (recall)": float(rej[yt > 0].mean()), "test_free_edges_wrongly_rejected": float((et > t).mean()),
                "by_stratum": by}

    acc = float(((st > 0) == (yt > 0)).mean())
    return tau, {"test_accuracy_at_0": acc, "chosen (edge-calibrated)": report(tau), "alternative (0.5% free configs)": report(tau_cfg)}


def timing(model, s, Qt, yt, reps=2000):
    """Per-query inference vs exact check, same process, same configs."""
    idx = np.random.default_rng(0).integers(len(Qt), size=reps)
    t0 = time.perf_counter()
    for i in idx:
        model.score(features(Qt[i]))
    t_inf = (time.perf_counter() - t0) / reps
    batch = Qt[idx[:300]]
    t0 = time.perf_counter()
    for _ in range(50):
        model.score(features(batch))
    t_batch = (time.perf_counter() - t0) / 50 / 300
    ex = {"free": [], "colliding": []}
    for i in idx:
        t0 = time.perf_counter()
        c = s.in_collision(Qt[i])
        ex["colliding" if c else "free"].append(time.perf_counter() - t0)
    return {"inference_us_single": t_inf * 1e6, "inference_us_per_state_batch300": t_batch * 1e6,
            "exact_us_free": 1e6 * float(np.mean(ex["free"])), "exact_us_colliding": 1e6 * float(np.mean(ex["colliding"]))}


def main():
    s, s0 = Scene(), Scene(margin=0.0)
    train = dataset(s, np.random.default_rng(31), 100_000, 100_000)
    cal = dataset(s, np.random.default_rng(32), 20_000, 20_000)
    Qt, yt = dataset(s, np.random.default_rng(33), 40_000, 40_000)
    rng = np.random.default_rng(34)
    st_all, dmax = strata(s0, rng, Qt, yt)
    keep = np.concatenate([rng.permutation(np.flatnonzero(st_all == n))[:2000] for n in sorted(set(st_all))])
    test, strat = (Qt[keep], yt[keep]), st_all[keep]
    cal_edges, test_edges = free_edges(s, np.random.default_rng(35), 1000), free_edges(s, np.random.default_rng(36), 1000)
    print("data ready", flush=True)

    # Fastron: gamma chosen on a slice of the train pool (never on cal/test)
    lab = lambda Q: label(s, Q)
    val = (train[0][::20], train[1][::20])
    gammas = {}
    for g in (0.1, 0.25, 0.5, 1.0, 2.0, 5.0, 10.0):
        f = Fastron(g)
        f.fit_active(lab, s.sample, lambda Q: clip(s, Q), np.random.default_rng(40), iters=6)
        gammas[g] = float(((f.score(features(val[0])) > 0) == (val[1] > 0)).mean())
    g_best = max(gammas, key=gammas.get)
    fastron = Fastron(g_best)
    t0 = time.perf_counter()
    labels_used = fastron.fit_active(lab, s.sample, lambda Q: clip(s, Q), np.random.default_rng(41))
    t_fastron = time.perf_counter() - t0
    print("fastron done", flush=True)
    t0 = time.perf_counter()
    mlp = train_mlp(features(train[0]), train[1])
    t_mlp = time.perf_counter() - t0

    res = {"data": {"train": len(train[1]), "train_colliding_fraction": float((train[1] > 0).mean()),
                    "calibration": len(cal[1]), "test": len(test[1]), "test_strata": {n: int((strat == n).sum()) for n in sorted(set(strat))},
                    "calibration_edges": len(cal_edges), "test_edges": len(test_edges), "free_clearance_max_mm": dmax * 1e3}}
    for name, model, extra in (("fastron", fastron, {"gamma_val_accuracy": gammas, "gamma": g_best, "exact_labels_used": labels_used,
                                                     "support_points": int(len(fastron.a)), "train_s": t_fastron}),
                               ("mlp", mlp, {"exact_labels_used": len(train[1]), "train_s": t_mlp, "arch": "12-256-256-256-1 ReLU"})):
        tau, ev = evaluate(model, s, cal, test, cal_edges, test_edges, strat)
        res[name] = {**extra, **ev, "timing": timing(model, s, *test)}
        (OUT / f"filter_{name}.json").write_text(json.dumps({"model": model.to_dict(), "threshold": tau}))
    (OUT / "stage3.json").write_text(json.dumps(res, indent=1))
    print(json.dumps(res, indent=1))


if __name__ == "__main__":
    main()
