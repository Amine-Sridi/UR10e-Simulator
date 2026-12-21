"""Exact collision checker for the work cell: Pinocchio FK + coal on the URDF STL collision meshes."""
import json
from itertools import combinations
from pathlib import Path

import coal
import numpy as np
import pinocchio as pin

REPO = Path(__file__).resolve().parents[1]
SCENE_FILE = REPO / "public" / "models" / "workcell.json"


class Scene:
    def __init__(self, scene_file=SCENE_FILE, use_acm=True, margin=None, apply_joint_limits=True, min_distances=None):
        """margin: uniform security margin (default: the scene file's). min_distances: apply the scene file's per-pair
        minimum distances (controller rules such as UR clamping protection); default only when margin is the scene's."""
        scene_file = Path(scene_file)
        self.spec = json.loads(scene_file.read_text())
        self.urdf = str(scene_file.parent / self.spec["urdf"])
        self.model = pin.buildModelFromUrdf(self.urdf)
        self.geom = pin.buildGeomFromUrdf(self.model, self.urdf, pin.COLLISION, package_dirs=[str(scene_file.parent)])
        frame = self.model.getFrameId(self.spec["frame"])
        assert self.model.frames[frame].parentJoint == 0 and self.model.frames[frame].placement.isIdentity()

        # name each geometry by its link (robot) or obstacle name; parentJoint 0 = static
        self.names = [self.model.frames[g.parentFrame].name for g in self.geom.geometryObjects]
        for ob in self.spec["obstacles"]:
            placement = pin.SE3(np.eye(3), np.array(ob["center"], float))
            self.geom.addGeometryObject(pin.GeometryObject(ob["name"], 0, frame, placement, coal.Box(*ob["size"])))
            self.names.append(ob["name"])
        self.index = {n: i for i, n in enumerate(self.names)}
        assert len(self.index) == len(self.names), "one collision geometry per link expected"

        static = [g.parentJoint == 0 for g in self.geom.geometryObjects]
        self.candidate_pairs = [(i, j) for i, j in combinations(range(len(self.names)), 2) if not (static[i] and static[j])]
        self.acm = {frozenset(e["pair"]) for e in self.spec["allowed_collisions"]}
        assert all(len(p) == 2 and p <= set(self.names) for p in self.acm), "ACM names an unknown geometry"
        pairs = [p for p in self.candidate_pairs if not use_acm or self.pair_names(p) not in self.acm]
        for i, j in pairs:
            self.geom.addCollisionPair(pin.CollisionPair(i, j))
        self.pairs = pairs
        self.data = self.model.createData()
        self.gdata = pin.GeometryData(self.geom)
        self.margin = self.spec["security_margin_m"] if margin is None else margin
        for r in self.gdata.collisionRequests:
            r.security_margin = self.margin
            r.enable_cached_gjk_guess = False  # result must depend on q only, not on the previous query (~5% slower)
        if margin is None if min_distances is None else min_distances:
            for e in self.spec.get("min_distances", []):
                k = next(k for k, p in enumerate(pairs) if self.pair_names(p) == frozenset(e["pair"]))  # requests follow pair order
                self.gdata.collisionRequests[k].security_margin = max(self.margin, e["m"])
        self.lower = self.model.lowerPositionLimit.copy()
        self.upper = self.model.upperPositionLimit.copy()
        if apply_joint_limits:
            for name, (lo, hi) in self.spec.get("joint_limits_deg", {}).items():
                k = self.model.getJointId(name) - 1
                self.lower[k], self.upper[k] = max(self.lower[k], np.radians(lo)), min(self.upper[k], np.radians(hi))
        self._check_static_pairs(static)

    def pair_names(self, p):
        return frozenset((self.names[p[0]], self.names[p[1]]))

    def _check_static_pairs(self, static):
        # static-vs-static pairs are never checked at plan time, so they must be free once, here
        # (obstacle-vs-obstacle is skipped: boxes rest on the table by design)
        n_robot = len(self.names) - len(self.spec["obstacles"])
        robot_static = [i for i in range(n_robot) if static[i]]
        pin.updateGeometryPlacements(self.model, self.data, self.geom, self.gdata, pin.neutral(self.model))
        tf = lambda k: coal.Transform3s(self.gdata.oMg[k].rotation, self.gdata.oMg[k].translation)
        for i, j in ((i, j) for i in robot_static for j in range(n_robot, len(self.names))):
            if frozenset((self.names[i], self.names[j])) in self.acm:
                continue
            r = coal.CollisionResult()
            coal.collide(self.geom.geometryObjects[i].geometry, tf(i), self.geom.geometryObjects[j].geometry, tf(j), coal.CollisionRequest(), r)
            assert not r.isCollision(), f"static geometries {self.names[i]} and {self.names[j]} overlap"

    def sample(self, rng, n):
        return rng.uniform(self.lower, self.upper, size=(n, self.model.nq))

    def in_collision(self, q):
        return pin.computeCollisions(self.model, self.data, self.geom, self.gdata, q, True)

    def pair_collisions(self, q):
        """Collision flag for every active pair (no early exit)."""
        pin.computeCollisions(self.model, self.data, self.geom, self.gdata, q, False)
        return np.array([r.isCollision() for r in self.gdata.collisionResults])

    def pair_distances(self, q):
        """coal min_distance for every active pair; colliding pairs report <= 0."""
        pin.computeDistances(self.model, self.data, self.geom, self.gdata, q)
        return np.array([r.min_distance for r in self.gdata.distanceResults])

    def tool_pose(self, q, ref="base", tip="tool0"):
        pin.framesForwardKinematics(self.model, self.data, q)
        return self.data.oMf[self.model.getFrameId(ref)].actInv(self.data.oMf[self.model.getFrameId(tip)])
