#!/usr/bin/env bash
# Builds planning/_lazyprm*.so against the ompl wheel's libompl.so. Needs the OMPL 2.0.3 headers (source tarball)
# and nanobind 2.10.2, the release whose internals ABI (v17) matches the wheel's _ompl module.
set -euo pipefail
cd "$(dirname "$0")"
PY="${PY:-python}"
SRC="${OMPL_SRC:-$HOME/src/ompl-2.0.3}"
if [ ! -d "$SRC/src/ompl" ]; then
  mkdir -p "$(dirname "$SRC")"
  curl -sSfL https://github.com/ompl/ompl/archive/refs/tags/2.0.3.tar.gz | tar xz -C "$(dirname "$SRC")" --wildcards 'ompl-2.0.3/src/ompl/*'
fi
"$PY" -m pip install -q nanobind==2.10.2 cmeel-eigen  # Eigen headers (OMPL's ProjectionEvaluator.h includes them)
# Boost / Eigen headers come from the cmeel packages that pin already installed
EXTRA="$("$PY" -c 'import sysconfig, os; p=os.path.join(sysconfig.get_paths()["purelib"], "cmeel.prefix", "include"); print(p + ";" + os.path.join(p, "eigen3"))')"
cmake -S . -B build -DPython_EXECUTABLE="$("$PY" -c 'import sys; print(sys.executable)')" -DOMPL_INCLUDE="$SRC/src" \
      -DEXTRA_INCLUDES="$EXTRA" -DCMAKE_BUILD_TYPE=Release > build.log
cmake --build build -j 4 >> build.log
cp build/_lazyprm*.so ..
