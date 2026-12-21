#!/usr/bin/env bash
# Regenerates every number in planning/results/ from fixed seeds. Linux / WSL only (no Windows wheels for pin, coal, ompl).
# On WSL keep this in one attached session: WSL stops the distro once no wsl.exe session is attached.
set -euo pipefail
cd "$(dirname "$0")"
VENV="${VENV:-$HOME/venvs/planning}"
[ -x "$VENV/bin/python" ] || python3 -m venv "$VENV"
"$VENV/bin/python" -m pip install -q -r planning/requirements.txt --extra-index-url https://download.pytorch.org/whl/cpu
ulimit -v 8000000  # trimesh can allocate many GB; fail with MemoryError instead of taking WSL down

PY="$VENV/bin/python" planning/ext/build.sh   # LazyPRM binding (the ompl wheel does not expose it); needs cmake, g++

"$VENV/bin/python" -u -m planning.stage1   # ~6 min -> planning/results/stage1.json
"$VENV/bin/python" -u -m planning.stage2   # query sets + profile -> queries.json, stage2.json, stage2_pyspy.txt
"$VENV/bin/python" -u -m planning.stage3   # learned filters -> stage3.json, filter_{fastron,mlp}.json
"$VENV/bin/python" -u -m planning.stage4   # CVAE sampler -> cvae_decoder.json, stage4.json
"$VENV/bin/python" -u -m planning.stage5   # benchmark -> stage5.json, bench_logs/*.log, benchmark.db

# Stage 6 needs URSim (docker start ursim, remote control mode, table safety plane: see README); skipped when unreachable
if (exec 3<>/dev/tcp/"${ROBOT_IP:-127.0.0.1}"/30004) 2>/dev/null; then
  "$VENV/bin/python" -u -m planning.stage6 "${ROBOT_IP:-127.0.0.1}"   # -> stage6.json, stage6_rtde_log.npz
else
  echo "URSim not reachable on ${ROBOT_IP:-127.0.0.1}:30004: Stage 6 not run"
fi
