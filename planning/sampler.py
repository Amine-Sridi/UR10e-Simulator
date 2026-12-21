"""Learned sampler: CVAE decoder conditioned on (start, goal), mixed with uniform sampling at ratio lam."""
import json

import numpy as np
from ompl import base as ob


def scaled(q, lo, hi):
    """Joint bounds -> [-1, 1]. The planning space is not periodic (joints span +-2pi), so raw angles, not sin/cos:
    q and q +- 2pi share sin/cos but are different planning states."""
    return 2 * (np.atleast_2d(q) - lo) / (hi - lo) - 1


def condition(start, goal, lo, hi):
    return np.hstack([scaled(start, lo, hi), scaled(goal, lo, hi)])


class Decoder:
    """NumPy forward pass of the CVAE decoder: [z, scaled(start), scaled(goal)] -> q (tanh, scaled to joint bounds)."""

    def __init__(self, path):
        d = json.loads(open(path).read())
        self.Ws = [np.asarray(w, np.float32) for w in d["Ws"]]
        self.bs = [np.asarray(b, np.float32) for b in d["bs"]]
        self.latent, self.lo, self.hi = d["latent"], np.array(d["lower"]), np.array(d["upper"])

    def sample(self, start, goal, n, rng):
        c = condition(start, goal, self.lo, self.hi).astype(np.float32)
        h = np.hstack([rng.standard_normal((n, self.latent)).astype(np.float32), np.repeat(c, n, 0)])
        for W, b in zip(self.Ws[:-1], self.bs[:-1]):
            h = np.maximum(h @ W + b, 0)
        u = np.tanh(h @ self.Ws[-1] + self.bs[-1])
        return self.lo + (u + 1) / 2 * (self.hi - self.lo)


class MixedSampler(ob.StateSampler):
    """With probability lam: next CVAE sample for this query (decoded in batches of 512); else uniform."""

    def __init__(self, space, ctx):
        super().__init__(space)
        self.ctx, self.pool = ctx, np.empty((0, 6))

    def _set(self, state, q):
        for i in range(6):
            state[i] = float(q[i])

    def _uniform(self):
        return self.ctx["rng"].uniform(self.ctx["lower"], self.ctx["upper"])

    def sampleUniform(self, state):
        c = self.ctx
        if c["rng"].random() < c["lam"]:
            if len(self.pool) == 0:
                self.pool = c["decoder"].sample(c["start"], c["goal"], 512, c["rng"])
            q, self.pool = self.pool[0], self.pool[1:]
        else:
            q = self._uniform()
        self._set(state, q)

    def sampleUniformNear(self, state, near, distance):
        q = np.array([near[i] for i in range(6)])
        self._set(state, np.clip(q + self.ctx["rng"].uniform(-distance, distance, 6), self.ctx["lower"], self.ctx["upper"]))

    def sampleGaussian(self, state, mean, std):
        q = np.array([mean[i] for i in range(6)])
        self._set(state, np.clip(q + self.ctx["rng"].normal(0, std, 6), self.ctx["lower"], self.ctx["upper"]))
