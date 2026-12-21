"""Independent second checker: own URDF parser + NumPy FK + trimesh loading + python-fcl narrowphase.
Shares only the input files (URDF, STL, scene JSON, ACM) with scene.py."""
import json
import xml.etree.ElementTree as ET
from pathlib import Path

import fcl
import numpy as np
import trimesh


def _rot(axis, a):
    k = np.asarray(axis, float) / np.linalg.norm(axis)
    K = np.array([[0, -k[2], k[1]], [k[2], 0, -k[0]], [-k[1], k[0], 0]])
    return np.eye(3) + np.sin(a) * K + (1 - np.cos(a)) * K @ K


def _origin(el):
    T = np.eye(4)
    if el is not None:
        r, p, y = map(float, el.get("rpy", "0 0 0").split())
        T[:3, :3] = _rot([0, 0, 1], y) @ _rot([0, 1, 0], p) @ _rot([1, 0, 0], r)
        T[:3, 3] = list(map(float, el.get("xyz", "0 0 0").split()))
    return T


class FclChecker:
    def __init__(self, scene_file, pair_names):
        scene_file = Path(scene_file)
        spec = json.loads(scene_file.read_text())
        root = ET.parse(scene_file.parent / spec["urdf"]).getroot()
        self.joints = []  # (name, parent, child, T_origin, axis or None), in file order = chain order
        for j in root.findall("joint"):
            axis = j.find("axis")
            self.joints.append((j.get("name"), j.find("parent").get("link"), j.find("child").get("link"), _origin(j.find("origin")),
                                None if j.get("type") == "fixed" else list(map(float, (axis.get("xyz") if axis is not None else "1 0 0").split()))))
        self.actuated = [j[0] for j in self.joints if j[4] is not None]

        self.objs, self.local, self.meshes = {}, {}, {}  # name -> fcl object, geometry offset in its link, trimesh in geometry frame
        for link in root.findall("link"):
            col = link.find("collision")
            if col is None:
                continue
            uri = col.find("geometry/mesh").get("filename").replace("package://", "")
            m = trimesh.load(scene_file.parent / uri, force="mesh")
            bvh = fcl.BVHModel()
            bvh.beginModel(len(m.vertices), len(m.faces))
            bvh.addSubModel(np.asarray(m.vertices, float), np.asarray(m.faces, int))
            bvh.endModel()
            name = link.get("name")
            self.objs[name], self.local[name], self.meshes[name] = fcl.CollisionObject(bvh), _origin(col.find("origin")), m
        self.static_T = {}
        for ob in spec["obstacles"]:
            T = np.eye(4)
            T[:3, 3] = ob["center"]
            self.objs[ob["name"]] = fcl.CollisionObject(fcl.Box(*ob["size"]), fcl.Transform(T[:3, :3], T[:3, 3]))
            self.meshes[ob["name"]] = trimesh.creation.box(extents=ob["size"])
            self.static_T[ob["name"]] = T
        self.pairs = [tuple(sorted(p)) for p in pair_names]

    def poses(self, q):
        """World pose of every collision geometry."""
        link_T, qi = {self.joints[0][1]: np.eye(4)}, iter(q)
        for _, parent, child, T0, axis in self.joints:
            T = link_T[parent] @ T0
            if axis is not None:
                R = np.eye(4)
                R[:3, :3] = _rot(axis, next(qi))
                T = T @ R
            link_T[child] = T
        out = {n: link_T[n] @ self.local[n] for n in self.local}
        out.update(self.static_T)
        return out

    def pair_collisions(self, q):
        P = self.poses(q)
        for n, T in P.items():
            self.objs[n].setTransform(fcl.Transform(T[:3, :3], T[:3, 3]))
        req = fcl.CollisionRequest()
        return np.array([fcl.collide(self.objs[a], self.objs[b], req, fcl.CollisionResult()) > 0 for a, b in self.pairs])

    def pair_distances(self, q):
        P = self.poses(q)
        for n, T in P.items():
            self.objs[n].setTransform(fcl.Transform(T[:3, :3], T[:3, 3]))
        return np.array([fcl.distance(self.objs[a], self.objs[b], fcl.DistanceRequest(), fcl.DistanceResult()) for a, b in self.pairs])

    def containment(self, qs):
        """Surface-only mesh tests miss one solid fully inside another. For configs whose surfaces do not
        intersect, a vertex of x inside y means all of x is inside y. Returns, per config, the (x, y) hits."""
        Ps = [self.poses(q) for q in qs]
        hits = [[] for _ in qs]
        for a, b in self.pairs:
            for x, y in ((a, b), (b, a)):
                v = np.append(self.meshes[x].vertices[0], 1.0)
                pts = np.array([np.linalg.solve(P[y], P[x] @ v)[:3] for P in Ps])
                lo, hi = self.meshes[y].bounds
                cand = np.flatnonzero(((pts >= lo) & (pts <= hi)).all(1))
                for c in np.array_split(cand, len(cand) // 1000 + 1):  # trimesh memory grows with rays x triangles
                    if len(c):
                        for k in c[self.meshes[y].contains(pts[c])]:
                            hits[k].append((x, y))
        return hits
