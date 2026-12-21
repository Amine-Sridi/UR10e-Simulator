"""OMPL planning on the work cell with instrumented validity checking.
Every exact check is counted and timed by kind: 'config' (new endpoint of a motion) or 'edge' (interpolated state)."""
import time
from functools import lru_cache

import numpy as np
from ompl import base as ob
from ompl import geometric as og
from ompl import util as ou

from .scene import Scene

# Max joint-space (L2) step between checked states on an edge. Point displacement per step is bounded by
# ||dq||_2 * ||r||_2 with r_i the farthest robot point from joint i's axis (~2.2 m for the UR10e): <= 2.2 cm.
RESOLUTION = 0.01
FILTER_CHUNK = 16  # edge states per batched filter call
ou.setLogLevel(ou.LOG_WARN)
# Planner served to the browser and executed on URSim: the Stage 5 winner (README, planning/results/stage5.json).
SHIPPED = {"planner": "RRTConnect"}


class Checker:
    """Exact collision check with optional learned reject-only filter in front. Counts everything."""

    KINDS = ("config", "edge")

    def __init__(self, scene, filt=None):
        self.scene, self.filt = scene, filt
        self.exempt = ()  # the query's start and goal: given, so only the exact checker may judge them
        self.reset()

    def reset(self):
        # per kind: calls, exact checks, exact collisions, exact seconds on free, exact seconds on colliding,
        #           filter rejections, filter seconds
        self.stats = {k: dict(calls=0, exact=0, exact_coll=0, t_free=0.0, t_coll=0.0, rejected=0, t_filter=0.0) for k in self.KINDS}

    def prefilter(self, qs, kind):
        """Batch reject-only filter (an edge is invalid if any of its states is rejected). True = rejected."""
        st = self.stats[kind]
        t0 = time.perf_counter()
        reject = self.filt.reject_any(qs)
        st["t_filter"] += time.perf_counter() - t0
        st["rejected"] += reject
        return reject

    def valid(self, q, kind, use_filter=True):
        st = self.stats[kind]
        st["calls"] += 1
        if use_filter and self.filt is not None and not any(np.array_equal(q, e) for e in self.exempt):
            t0 = time.perf_counter()
            reject = self.filt.reject(q)
            st["t_filter"] += time.perf_counter() - t0
            if reject:
                st["rejected"] += 1
                return False
        t0 = time.perf_counter()
        coll = self.scene.in_collision(q)
        dt = time.perf_counter() - t0
        st["exact"] += 1
        if coll:
            st["exact_coll"] += 1
            st["t_coll"] += dt
        else:
            st["t_free"] += dt
        return not coll


def to_np(state, n=6):
    return np.array([state[i] for i in range(n)])


class EdgeValidator(ob.MotionValidator):
    """Same semantics as OMPL's DiscreteMotionValidator (endpoint first, then interior states coarse-to-fine),
    with a fixed absolute resolution and per-kind accounting."""

    def __init__(self, si, checker):
        super().__init__(si)
        self.c = checker

    def checkMotion(self, s1, s2):
        a, b = to_np(s1), to_np(s2)
        n = int(np.ceil(np.linalg.norm(b - a) / RESOLUTION))
        interior = a + (b - a) * (np.array(_bisection_order(n), float)[:, None] / n) if n > 1 else np.empty((0, 6))
        states = np.vstack([b, interior])
        # filter runs one chunk ahead of the exact checker, in the same coarse-to-fine order, so a colliding edge
        # (usually caught within the first few exact checks) costs at most FILTER_CHUNK inferences
        step = FILTER_CHUNK if self.c.filt is not None else len(states)
        for i in range(0, len(states), step):
            chunk = states[i:i + step]
            if self.c.filt is not None and self.c.prefilter(chunk, "edge"):
                return False
            for j, q in enumerate(chunk):
                if not self.c.valid(q, "config" if i + j == 0 else "edge", use_filter=False):
                    return False
        return True


@lru_cache(maxsize=4096)
def _bisection_order(n):
    """Interior indices 1..n-1, coarse to fine (finds a collision in the middle of an edge early, like OMPL)."""
    out, seen, queue = [], set(), [(1, n - 1)]
    while queue:
        lo, hi = queue.pop(0)
        if lo > hi:
            continue
        mid = (lo + hi) // 2
        if mid not in seen:
            seen.add(mid)
            out.append(mid)
        queue += [(lo, mid - 1), (mid + 1, hi)]
    return tuple(out)


class Planning:
    """One OMPL SimpleSetup for the scene. planner: 'RRTConnect' | 'RRTstar' | 'LazyPRM'."""

    def __init__(self, scene=None, filt=None, sampler_ctx=None):
        """sampler_ctx: dict(decoder, lam, rng) -> learned MixedSampler; None -> OMPL's C++ uniform sampler."""
        self.scene = scene or Scene()
        self.space = ob.RealVectorStateSpace(6)
        bounds = ob.RealVectorBounds(6)
        for i in range(6):
            bounds.setLow(i, float(self.scene.lower[i]))
            bounds.setHigh(i, float(self.scene.upper[i]))
        self.space.setBounds(bounds)
        self.sampler_ctx = sampler_ctx
        if sampler_ctx is not None:
            from .sampler import MixedSampler
            sampler_ctx.update(lower=self.scene.lower, upper=self.scene.upper, alive=[])

            def alloc(space):
                s = MixedSampler(space, sampler_ctx)
                sampler_ctx["alive"].append(s)  # C++ holds it; keep the Python object alive too
                return s
            self.space.setStateSamplerAllocator(alloc)
        self.ss = og.SimpleSetup(self.space)
        self.si = self.ss.getSpaceInformation()
        self.checker = Checker(self.scene, filt)
        self.ss.setStateValidityChecker(lambda s: self.checker.valid(to_np(s), "config"))
        self.mv = EdgeValidator(self.si, self.checker)
        self.si.setMotionValidator(self.mv)

    def _state(self, q):
        s = self.space.allocState()
        for i, v in enumerate(q):
            s[i] = float(v)
        return s

    def solve(self, start, goal, budget, planner="RRTConnect", simplify=True):
        """Returns dict with solved flag, times, raw/simplified paths and check stats."""
        self.ss.clear()
        if self.sampler_ctx is not None:
            self.sampler_ctx.update(start=np.asarray(start), goal=np.asarray(goal), alive=[])
        self.ss.setStartAndGoalStates(self._state(start), self._state(goal))
        self.checker.exempt = (np.asarray(start, float), np.asarray(goal, float))
        if planner == "LazyPRM":
            from . import _lazyprm  # built by planning/ext/build.sh
            self.ss.setPlanner(_lazyprm.LazyPRM(self.si))
        else:
            self.ss.setPlanner(getattr(og, planner)(self.si))
        self.checker.reset()
        t0 = time.perf_counter()
        status = self.ss.solve(budget)
        t_plan = time.perf_counter() - t0
        exact = bool(status) and self.ss.haveExactSolutionPath()
        plan_stats = {k: dict(v) for k, v in self.checker.stats.items()}
        out = dict(solved=exact, t_plan=t_plan, plan_stats=plan_stats)
        if not exact:
            return out
        path = self.ss.getSolutionPath()
        out["raw"] = np.array([to_np(path.getState(i)) for i in range(path.getStateCount())])
        if simplify:
            self.checker.reset()
            t0 = time.perf_counter()
            ps = og.PathSimplifier(self.si)
            ps.reduceVertices(path)
            ps.partialShortcutPath(path)
            out["t_simplify"] = time.perf_counter() - t0
            out["simplify_stats"] = {k: dict(v) for k, v in self.checker.stats.items()}
            out["path"] = np.array([to_np(path.getState(i)) for i in range(path.getStateCount())])
        return out


def path_length(path):
    return float(np.linalg.norm(np.diff(path, axis=0), axis=1).sum())


def dense_valid(scene, path, step=0.001):
    """Re-check a path at 10x finer resolution than planning. Returns index of first colliding segment or None."""
    for k in range(len(path) - 1):
        a, b = path[k], path[k + 1]
        n = max(1, int(np.ceil(np.linalg.norm(b - a) / step)))
        for i in range(n + 1):
            if scene.in_collision(a + (b - a) * (i / n)):
                return k
    return None
