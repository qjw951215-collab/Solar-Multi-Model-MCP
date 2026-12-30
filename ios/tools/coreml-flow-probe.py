#!/usr/bin/env python3
"""Developer-only flow graph compatibility / latency probe. Synthetic tensors.
Does not test an iPhone or prove Neural Engine use; never changes App routing.
"""
import hashlib
import json
import math
import pathlib
import tempfile
import time
import urllib.request
import numpy as np
import onnxruntime as ort

URL = "https://huggingface.co/gnehs/BreezyVoice-ONNX/resolve/ad76c6f99b9fe151545c37305082aa8aa1e40dea/flow_estimator.onnx"
SIZE = 165054327
SHA = "b877b8e69376b6fc1b1522c839bb1482d184a14c0db54a586d6fdd7d6fa6bc4b"

def download(path):
    digest = hashlib.sha256()
    count = 0
    with urllib.request.urlopen(URL, timeout=120) as response, path.open("wb") as out:
        while chunk := response.read(1024 * 1024):
            count += len(chunk)
            if count > SIZE:
                raise RuntimeError("oversized fixture")
            out.write(chunk)
            digest.update(chunk)
    if count != SIZE or digest.hexdigest() != SHA:
        raise RuntimeError("fixture integrity check failed")

def session(path, work, provider, run):
    options = ort.SessionOptions()
    options.intra_op_num_threads = 3
    options.inter_op_num_threads = 1
    options.graph_optimization_level = ort.GraphOptimizationLevel.ORT_ENABLE_ALL
    options.enable_profiling = True
    options.profile_file_prefix = str(work / (provider + "-" + run))
    options.enable_mem_pattern = True
    options.enable_cpu_mem_arena = True
    providers = ["CPUExecutionProvider"]
    if provider == "CoreML":
        providers.insert(0, ("CoreMLExecutionProvider", {
            "ModelFormat": "MLProgram",
            "MLComputeUnits": "ALL",
            "RequireStaticInputShapes": "0",
            "ModelCacheDirectory": str(work / SHA),
        }))
    started = time.perf_counter()
    model = ort.InferenceSession(str(path), sess_options=options, providers=providers)
    return model, time.perf_counter() - started

def generate(model, length):
    rng = np.random.default_rng(8451 + length)
    x = rng.normal(0, 1, (80, length)).astype(np.float32)
    feed = {
        "mask": np.ones((2, 1, length), dtype=np.float32),
        "mu": rng.normal(0, 0.1, (2, 80, length)).astype(np.float32),
        "spks": rng.normal(0, 0.1, (2, 80)).astype(np.float32),
        "cond": rng.normal(0, 0.1, (2, 80, length)).astype(np.float32),
    }
    started = time.perf_counter()
    for i in range(5):
        t = 1 - math.cos((i / 5) * math.pi / 2)
        dt = 1 - math.cos(((i + 1) / 5) * math.pi / 2) - t
        feed["x"] = np.stack([x, x])
        feed["t"] = np.array([t, t], dtype=np.float32)
        dphi, = model.run(["dphi"], feed)
        if dphi.shape != (2, 80, length) or not np.isfinite(dphi).all():
            raise RuntimeError("invalid native flow output")
        x += np.float32(dt) * (np.float32(1.7) * dphi[0] - np.float32(0.7) * dphi[1])
    if not np.isfinite(x).all():
        raise RuntimeError("nonfinite flow")
    return x, time.perf_counter() - started

def assignments(model):
    events = json.loads(pathlib.Path(model.end_profiling()).read_text())
    counts = {}
    for event in events:
        p = event.get("args", {}).get("provider")
        if p:
            counts[p] = counts.get(p, 0) + 1
    return counts

def main():
    available = ort.get_available_providers()
    print("COREML_PROBE_RUNTIME", ort.__version__, available, flush=True)
    if "CoreMLExecutionProvider" not in available:
        print("COREML_PROBE_UNAVAILABLE: host runtime does not expose provider", flush=True)
        return
    with tempfile.TemporaryDirectory() as temp:
        work = pathlib.Path(temp)
        path = work / "flow_estimator.onnx"
        download(path)
        cpu, cpu_load = session(path, work, "CPU", "cold")
        reference = {n: generate(cpu, n) for n in (128, 256)}
        print("COREML_PROBE_CPU", cpu_load, {n: value[1] for n, value in reference.items()}, assignments(cpu), flush=True)
        del cpu
        for run in ("cold", "cached"):
            try:
                model, load = session(path, work, "CoreML", run)
                results = {}
                for n, (expected, cpu_seconds) in reference.items():
                    actual, seconds = generate(model, n)
                    delta = actual - expected
                    results[n] = {
                        "seconds": round(seconds, 4),
                        "cpu_seconds": round(cpu_seconds, 4),
                        "rms_delta": float(np.sqrt(np.mean(delta * delta))),
                        "max_delta": float(np.max(np.abs(delta))),
                    }
                used = assignments(model)
                print("COREML_PROBE_RESULT", run, json.dumps({
                    "load_seconds": round(load, 4), "samples": results, "provider_event_counts": used,
                    "note": "Host-only synthetic flow graph; not an iPhone, audio or ANE benchmark."
                }), flush=True)
                del model
            except Exception as exc:
                print("COREML_PROBE_INCOMPATIBLE", run, type(exc).__name__, flush=True)
                return
if __name__ == "__main__":
    main()
