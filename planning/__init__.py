import os

# Single-threaded BLAS for every timing in this package (set before numpy loads): OpenBLAS threads are created at
# import, ignore a later per-process core pin, and busy-wait on other benchmark workers' cores.
os.environ.setdefault("OPENBLAS_NUM_THREADS", "1")
