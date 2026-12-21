"""Time-parametrize planned paths with TOPP-RA under UR10e limits.
Each straight segment of the path gets its own rest-to-rest profile, so the executed geometry is exactly the
collision-checked polyline (a spline through all waypoints would cut corners)."""
import numpy as np
import pinocchio as pin
import toppra as ta
import toppra.algorithm as algo
import toppra.constraint as constraint

ta.setup_logging("WARNING")
V_MAX = np.radians([120, 120, 180, 180, 180, 180])  # UR10e datasheet, max joint speed
# UR publishes no joint acceleration limit (datasheet, URDF). 1.4 rad/s^2 is the URScript movej default
# (https://www.universal-robots.com/manuals/EN/HTML/SW5_24/Content/prod-scriptmanual/all_scripts/movej_qa14v105t0r.htm)
A_MAX = np.full(6, 1.4)
DT = 0.002  # e-Series controller / RTDE period (500 Hz)
CART_SPEED_MAX = 1.0  # m/s for tool0 and elbow; chosen margin under URSim's safety speed limits (not a UR number)


def _segment(a, b, vmax, amax):
    path = ta.SplineInterpolator([0.0, 1.0], np.vstack([a, b]), bc_type="clamped")  # straight line, zero end speed
    inst = algo.TOPPRA([constraint.JointVelocityConstraint(vmax), constraint.JointAccelerationConstraint(amax)], path,
                       parametrizer="ParametrizeConstAccel")
    traj = inst.compute_trajectory()
    t = np.append(np.arange(DT, traj.duration, DT), traj.duration)
    return t, traj(t)


def cartesian_speeds(scene, t, q):
    """Max speed of tool0 and of the elbow (forearm_link origin) along a sampled trajectory, m/s."""
    m, d = scene.model, scene.data
    ids = [m.getFrameId("tool0"), m.getFrameId("forearm_link")]
    P = []
    for x in q:
        pin.framesForwardKinematics(m, d, x)
        P.append([d.oMf[i].translation.copy() for i in ids])
    keep = np.diff(t) > 1e-9
    v = np.linalg.norm(np.diff(np.array(P), axis=0), axis=2)[keep] / np.diff(t)[keep, None]
    return v.max(0)


def time_parametrize(path, scene, vmax=V_MAX, amax=A_MAX):
    """path: (n, 6) waypoints. Returns dict(t, q, scale) sampled every DT, with Cartesian speeds <= CART_SPEED_MAX.
    vmax / amax may only tighten the UR10e limits."""
    path = np.asarray(path, float)
    vmax, amax = np.minimum(vmax, V_MAX), np.minimum(amax, A_MAX)
    ts, qs = [np.zeros(1)], [path[:1]]
    for a, b in zip(path[:-1], path[1:]):
        if np.allclose(a, b):
            continue
        t, q = _segment(a, b, vmax, amax)
        ts.append(ts[-1][-1] + t)
        qs.append(q)
    t, q = np.concatenate(ts), np.vstack(qs)
    v_tool, v_elbow = cartesian_speeds(scene, t, q)
    scale = max(1.0, v_tool / CART_SPEED_MAX, v_elbow / CART_SPEED_MAX)
    if scale > 1.0:  # stretch time uniformly: joint speed / scale, acceleration / scale^2, both still within limits
        t_new = np.append(np.arange(0, t[-1] * scale, DT), t[-1] * scale)
        q = np.column_stack([np.interp(t_new / scale, t, q[:, j]) for j in range(6)])
        t = t_new
    keep = np.diff(t) > 1e-9
    vel = np.abs(np.diff(q, axis=0))[keep] / np.diff(t)[keep, None]
    assert (vel <= vmax * 1.01).all(), "time parametrization exceeds joint speed limits"
    return {"t": t, "q": q, "scale": scale, "duration": float(t[-1])}
