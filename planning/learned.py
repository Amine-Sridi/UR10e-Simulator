"""Learned reject-only collision filters: Fastron (kernel perceptron + active learning) and an MLP.
Both score sin/cos joint features; score > threshold => predicted colliding => reject without exact check.
Anything else still goes to the exact checker (enforced in plan.Checker / plan.EdgeValidator)."""
import json

import numpy as np


def features(q):
    q = np.atleast_2d(q)
    return np.hstack([np.sin(q), np.cos(q)])


class Fastron:
    """Das & Yip, 'Learning-Based Proxy Collision Detection for Robot Motion Planning Applications' (T-RO 2020).
    y = +1 colliding, -1 free. Score f(x) = sum_i a_i exp(-gamma |x - s_i|^2)."""

    def __init__(self, gamma=10.0, beta=1.0, max_updates=200_000):  # 20k stopped short of convergence
        self.gamma, self.beta, self.max_updates = gamma, beta, max_updates

    def _K(self, A, B):
        A, B = A.astype(np.float32), B.astype(np.float32)  # float32: a 12k x 12k Gram matrix is 0.6 GB, not 1.2
        d2 = (A * A).sum(1)[:, None] + (B * B).sum(1)[None, :] - 2 * A @ B.T
        return np.exp(-np.float32(self.gamma) * np.maximum(d2, 0))

    def _train(self, X, y):
        G = self._K(X, X)
        a, F = np.zeros(len(X), np.float32), np.zeros(len(X), np.float32)
        for _ in range(self.max_updates):
            m = int(np.argmin(y * F))
            if y[m] * F[m] > 0:
                break
            d = (self.beta if y[m] > 0 else 1.0) * y[m] - F[m]
            a[m] += d
            F += d * G[:, m]
        while True:  # drop support points the rest already classify correctly, largest margin first
            r = np.where(a != 0, y * (F - a), -np.inf)
            i = int(np.argmax(r))
            if r[i] <= 0:
                break
            F -= a[i] * G[:, i]
            a[i] = 0
        return a != 0, a

    def fit_active(self, label, sample_uniform, clip, rng, n0=4000, iters=12, batch=2000, sigma=0.05):
        """Active learning: keep only support points, add batch/2 Gaussian samples around them (exploitation) and
        batch/2 uniform samples (exploration), label with the exact checker, retrain. Returns exact labels used."""
        Q = sample_uniform(rng, n0)
        y = label(Q)
        used = len(Q)
        for _ in range(iters):
            keep, _ = self._train(features(Q), y)
            sp_q, sp_y = Q[keep], y[keep]
            exploit = clip(sp_q[rng.integers(len(sp_q), size=batch // 2)] + rng.normal(0, sigma, (batch // 2, Q.shape[1])))
            new = np.vstack([exploit, sample_uniform(rng, batch - batch // 2)])
            Q, y = np.vstack([sp_q, new]), np.concatenate([sp_y, label(new)])
            used += len(new)
        keep, a = self._train(features(Q), y)
        self.S, self.a = features(Q)[keep], a[keep]
        return used

    def score(self, F):
        return self._K(F, self.S) @ self.a

    def to_dict(self):
        return {"kind": "fastron", "gamma": self.gamma, "S": self.S.tolist(), "a": self.a.tolist()}


class MLP:
    """NumPy forward pass of a trained torch MLP (12 -> h -> h -> h -> 1, ReLU); single queries avoid torch overhead."""

    def __init__(self, Ws, bs):
        self.Ws, self.bs = [np.asarray(w, np.float32) for w in Ws], [np.asarray(b, np.float32) for b in bs]

    def score(self, F):
        h = F.astype(np.float32)
        for W, b in zip(self.Ws[:-1], self.bs[:-1]):
            h = np.maximum(h @ W + b, 0)
        return (h @ self.Ws[-1] + self.bs[-1])[:, 0]

    def to_dict(self):
        return {"kind": "mlp", "Ws": [w.tolist() for w in self.Ws], "bs": [b.tolist() for b in self.bs]}


class RejectFilter:
    """Rejects a configuration (or a batch) iff the model's score exceeds the calibrated threshold."""

    def __init__(self, model, threshold):
        self.model, self.threshold = model, threshold

    def reject(self, q):
        return bool(self.model.score(features(q))[0] > self.threshold)

    def reject_any(self, qs):
        return bool((self.model.score(features(qs)) > self.threshold).any())

    @staticmethod
    def load(path):
        d = json.loads(open(path).read())
        m = d["model"]
        if m["kind"] == "fastron":
            model = Fastron(m["gamma"])
            model.S, model.a = np.array(m["S"]), np.array(m["a"], np.float32)
        else:
            model = MLP(m["Ws"], m["bs"])
        return RejectFilter(model, d["threshold"])
