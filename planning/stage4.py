"""Stage 4: CVAE sampler conditioned on (start, goal), trained on Stage 2 shortcut paths; lambda chosen on val queries.
Run: python -m planning.stage4   (writes planning/results/{cvae_decoder.json, stage4.json})"""
import json
from pathlib import Path

import numpy as np

from . import bench
from .scene import Scene
from .sampler import Decoder, condition, scaled

OUT = Path(__file__).parent / "results"
STEP = 0.05  # rad between training states along a path
LAMBDAS = (0.3, 0.5, 0.7)


def densify(path):
    out = []
    for a, b in zip(path[:-1], path[1:]):
        n = max(1, int(np.ceil(np.linalg.norm(b - a) / STEP)))
        out += [a + (b - a) * (i / n) for i in range(n)]
    return np.array(out + [path[-1]])


def build(queries, lo, hi):
    X, C = [], []
    for q in queries:
        x = densify(np.array(q["path"]))
        X.append(x)
        C.append(np.repeat(condition(q["start"], q["goal"], lo, hi), len(x), 0))
    return np.vstack(X), np.vstack(C)


def train_cvae(X, C, lo, hi, latent=4, hidden=256, epochs=60, beta=1.0, sigma=0.1, seed=0):
    import torch
    torch.manual_seed(seed)
    torch.set_num_threads(8)
    lin = torch.nn.Linear
    enc = torch.nn.Sequential(lin(6 + 12, hidden), torch.nn.ReLU(), lin(hidden, hidden), torch.nn.ReLU(), lin(hidden, 2 * latent))
    dec = torch.nn.Sequential(lin(latent + 12, hidden), torch.nn.ReLU(), lin(hidden, hidden), torch.nn.ReLU(), lin(hidden, 6))
    opt = torch.optim.Adam([*enc.parameters(), *dec.parameters()], 1e-3)
    U = torch.tensor(scaled(X, lo, hi), dtype=torch.float32)
    Ct = torch.tensor(C, dtype=torch.float32)
    g = torch.Generator().manual_seed(seed)
    for _ in range(epochs):
        for idx in torch.randperm(len(U), generator=g).split(1024):
            mu, logv = enc(torch.cat([U[idx], Ct[idx]], 1)).chunk(2, 1)
            z = mu + torch.randn_like(mu) * (0.5 * logv).exp()
            u = torch.tanh(dec(torch.cat([z, Ct[idx]], 1)))
            rec = ((u - U[idx]) ** 2).sum(1).mean() / (2 * sigma**2)
            kl = (-0.5 * (1 + logv - mu**2 - logv.exp())).sum(1).mean()
            opt.zero_grad()
            (rec + beta * kl).backward()
            opt.step()
    layers = [m for m in dec if isinstance(m, torch.nn.Linear)]
    return {"latent": latent, "lower": lo.tolist(), "upper": hi.tolist(),
            "Ws": [m.weight.detach().numpy().T.tolist() for m in layers], "bs": [m.bias.detach().numpy().tolist() for m in layers]}


def evaluate(decoder, s, queries, n=512, seed=0):
    """Per held-out query: fraction of collision-free samples and mean distance from the true path's states to the
    nearest sample, for CVAE vs uniform samples (same count)."""
    rng = np.random.default_rng(seed)
    rows = []
    for q in queries:
        path = densify(np.array(q["path"]))
        sets = {"cvae": decoder.sample(np.array(q["start"]), np.array(q["goal"]), n, rng), "uniform": s.sample(rng, n)}
        row = {}
        for k, S in sets.items():
            row[f"{k}_free_fraction"] = float(np.mean([not s.in_collision(x) for x in S]))
            row[f"{k}_path_to_nearest_sample_rad"] = float(np.linalg.norm(path[:, None] - S[None], axis=2).min(1).mean())
        rows.append(row)
    return {k: float(np.mean([r[k] for r in rows])) for k in rows[0]}


def main():
    s = Scene()
    allq = json.loads((OUT / "queries.json").read_text())
    train_q = allq["profile"] + allq["train_extra"]
    rng = np.random.default_rng(50)
    order = rng.permutation(len(train_q))
    n_hold = len(train_q) // 10
    hold, fit = [train_q[i] for i in order[:n_hold]], [train_q[i] for i in order[n_hold:]]
    X, C = build(fit, s.lower, s.upper)
    dec = train_cvae(X, C, s.lower, s.upper)
    (OUT / "cvae_decoder.json").write_text(json.dumps(dec))
    ev = evaluate(Decoder(OUT / "cvae_decoder.json"), s, hold)
    ev_fit = evaluate(Decoder(OUT / "cvae_decoder.json"), s, fit[:n_hold])  # same count of training queries: generalization gap
    print("cvae trained", len(fit), "queries,", len(X), "states; held-out:", ev, "train:", ev_fit, flush=True)

    variants = {"RRTConnect": {"planner": "RRTConnect"}}
    for lam in (0.0,) + LAMBDAS:  # lam=0: same Python sampler, uniform only -> isolates the cost of the Python glue
        variants[f"RRTConnect+sampler(lam={lam})"] = {"planner": "RRTConnect", "decoder": str(OUT / "cvae_decoder.json"), "lam": lam}
    runs = bench.run(variants, allq["val"], budgets=[5.0], seeds=range(5))
    summ = {}
    for v in variants:
        rs = [r for r in runs if r["variant"] == v]
        t = [r["time"] for r in rs if r["solved"]]
        summ[v] = {"runs": len(rs), "success": float(np.mean([r["solved"] for r in rs])), "median_time_solved": float(np.median(t)),
                   "mean_time_solved": float(np.mean(t)), "mean_time_all": float(np.mean([r["time"] for r in rs]))}
    best = min(LAMBDAS, key=lambda l: (-summ[f"RRTConnect+sampler(lam={l})"]["success"], summ[f"RRTConnect+sampler(lam={l})"]["mean_time_all"]))
    res = {"train_queries": len(fit), "train_states": len(X), "heldout_queries": len(hold), "heldout_eval": ev, "train_queries_eval": ev_fit,
           "lambda_sweep_on_val (budget 5 s, 5 seeds)": summ, "chosen_lambda": best, "val_runs": runs}
    (OUT / "stage4.json").write_text(json.dumps(res, indent=1))
    print(json.dumps({k: v for k, v in res.items() if k != "val_runs"}, indent=1))


if __name__ == "__main__":
    main()
