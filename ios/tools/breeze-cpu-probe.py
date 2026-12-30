#!/usr/bin/env python3
"""Developer-only pinned model CPU benchmark. No user text/audio, no API calls.
Host timings are not iPhone/SIMD claims. Only one ORT graph/session resident.
"""
import hashlib
import json
import math
import os
import pathlib
import platform
import statistics
import tempfile
import time
import urllib.request

# Match the native runtime's privacy opt-out before importing ORT.
os.environ["ORT_DISABLE_TELEMETRY"] = "1"
import numpy as np
import onnxruntime as ort

BASE = "https://huggingface.co/gnehs/BreezyVoice-ONNX/resolve/ad76c6f99b9fe151545c37305082aa8aa1e40dea/"
FILES = {
    "flow_estimator.onnx": (165054327, "b877b8e69376b6fc1b1522c839bb1482d184a14c0db54a586d6fdd7d6fa6bc4b"),
    "llm_step.onnx": (147773898, "e961ff966e8c1e9ef59e283fac9ed0814d18cca99a475564e30a106d1e9e9fc7"),
}
BASELINE = (3, 0, "ALL")
CONFIGS = [BASELINE] + [
    (threads, dynamic, opt) for threads in (2, 3, 4)
    for dynamic in (0, 4) for opt in ("EXTENDED", "ALL")
    if (threads, dynamic, opt) != BASELINE
]
LAYERS = 14

def download(path):
    size, sha = FILES[path.name]
    digest = hashlib.sha256()
    count = 0
    with urllib.request.urlopen(BASE + path.name, timeout=120) as response, path.open("wb") as out:
        while chunk := response.read(1024 * 1024):
            count += len(chunk)
            if count > size:
                raise RuntimeError("oversized model fixture")
            out.write(chunk)
            digest.update(chunk)
    if count != size or digest.hexdigest() != sha:
        raise RuntimeError("model fixture SHA-256 mismatch")

def session(path, config, flow):
    threads, dynamic, opt = config
    options = ort.SessionOptions()
    options.intra_op_num_threads = threads
    options.inter_op_num_threads = 1
    options.execution_mode = ort.ExecutionMode.ORT_SEQUENTIAL
    options.graph_optimization_level = (
        ort.GraphOptimizationLevel.ORT_ENABLE_ALL if opt == "ALL"
        else ort.GraphOptimizationLevel.ORT_ENABLE_EXTENDED)
    options.enable_cpu_mem_arena = True
    options.enable_mem_pattern = flow
    options.add_session_config_entry("session.dynamic_block_base", str(dynamic))
    started = time.perf_counter()
    model = ort.InferenceSession(str(path), sess_options=options,
                                 providers=["CPUExecutionProvider"])
    return model, time.perf_counter() - started

def flow_samples(model, length):
    rng = np.random.default_rng(8451 + length)
    x = rng.normal(0, 1, (80, length)).astype(np.float32)
    xx = np.empty((2, 80, length), dtype=np.float32)
    tv = np.empty((2,), dtype=np.float32)
    feed = {"x": xx, "t": tv,
            "mask": np.ones((2, 1, length), dtype=np.float32),
            "mu": rng.normal(0, 0.1, (2, 80, length)).astype(np.float32),
            "spks": rng.normal(0, 0.1, (2, 80)).astype(np.float32),
            "cond": rng.normal(0, 0.1, (2, 80, length)).astype(np.float32)}
    timings = []
    for i in range(5):
        t = 1 - math.cos((i / 5) * math.pi / 2)
        dt = 1 - math.cos(((i + 1) / 5) * math.pi / 2) - t
        xx[0] = x
        xx[1] = x
        tv[:] = t
        started = time.perf_counter()
        dphi, = model.run(["dphi"], feed)
        timings.append(time.perf_counter() - started)
        if dphi.shape != (2, 80, length) or not np.isfinite(dphi).all():
            raise RuntimeError("bad flow tensor")
        x += np.float32(dt) * (np.float32(1.7) * dphi[0] - np.float32(0.7) * dphi[1])
    if not np.isfinite(x).all():
        raise RuntimeError("nonfinite final flow")
    return x.copy(), timings

def llm_samples(model):
    rng = np.random.default_rng(61064)
    names = [f"past_{kind}_{i}" for i in range(LAYERS) for kind in ("key", "value")]
    presents = [f"present_{kind}_{i}" for i in range(LAYERS) for kind in ("key", "value")]
    caches = [np.empty((1, 16, 0, 64), dtype=np.float16) for _ in names]
    # Teacher-forced deterministic tensors rather than random token sampling.
    # Prefill plus 48 one-token calls approximate the real short KV path.
    prefill = rng.normal(0, 0.1, (1, 128, 1024)).astype(np.float16)
    rows = rng.normal(0, 0.1, (48, 1, 1, 1024)).astype(np.float16)
    timings = []
    logits = []
    for xs in [prefill, *rows]:
        feed = {"xs": xs, **dict(zip(names, caches))}
        started = time.perf_counter()
        out = model.run(["logp", *presents], feed)
        timings.append(time.perf_counter() - started)
        lp = np.asarray(out[0], dtype=np.float32).ravel()
        if lp.size != 4097 or not np.isfinite(lp).any() or np.isnan(lp).any() or np.isposinf(lp).any():
            raise RuntimeError("bad LLM logits")
        logits.append(lp)
        caches = out[1:]
    # Compare all logits and every final KV tensor's representative fixed stride.
    for cache in caches:
        if cache.shape != (1, 16, 176, 64) or not np.isfinite(cache).all():
            raise RuntimeError("bad final LLM cache")
    sample = np.concatenate([np.asarray(c.ravel()[::97], dtype=np.float32) for c in caches])
    return (np.stack(logits), sample), timings

def compare(actual, reference):
    mask = np.isfinite(reference)
    if actual.shape != reference.shape or not np.array_equal(np.isfinite(actual), mask):
        raise RuntimeError("parity mask mismatch")
    delta = actual[mask].astype(np.float64) - reference[mask].astype(np.float64)
    return {"rms": float(np.sqrt(np.mean(delta * delta))),
            "max_abs": float(np.max(np.abs(delta)))}

def timings(values):
    return {"first_s": round(values[0], 5),
            "remaining_median_s": round(statistics.median(values[1:]), 5),
            "sum_s": round(sum(values), 5), "steps": len(values)}

def main():
    ort.disable_telemetry_events()
    print("BREEZE_CPU_PROBE_HOST", platform.platform(), "cpu_count", os.cpu_count(),
          "ORT", ort.__version__, flush=True)
    with tempfile.TemporaryDirectory() as temp:
        work = pathlib.Path(temp)
        flow_path = work / "flow_estimator.onnx"
        llm_path = work / "llm_step.onnx"
        download(flow_path)
        download(llm_path)
        flow_ref = {}
        llm_ref = None
        for config in CONFIGS:
            model, load = session(flow_path, config, True)
            samples = {}
            for length in (128, 256, 384):
                actual, times = flow_samples(model, length)
                if config == BASELINE:
                    flow_ref[length] = actual
                samples[length] = {**timings(times), **compare(actual, flow_ref[length])}
            del model
            model, llm_load = session(llm_path, config, False)
            value, times = llm_samples(model)
            if llm_ref is None:
                llm_ref = value
            logp, kv = value
            expected_lp, expected_kv = llm_ref
            llm = {**timings(times), "logits": compare(logp, expected_lp),
                   "kv": compare(kv, expected_kv),
                   "argmax_match": float(np.mean(np.argmax(logp,axis=1)==np.argmax(expected_lp,axis=1)))}
            del model
            print("BREEZE_CPU_PROBE_RESULT", json.dumps({
                "config": {"threads": config[0], "dynamic_block_base": config[1], "optimization": config[2]},
                "flow_load_s": round(load,5), "flow": samples,
                "llm_load_s": round(llm_load,5), "llm": llm,
                "note": "Host CPU synthetic inputs only; not audio equivalence, iPhone latency or a provider test."
            }, sort_keys=True), flush=True)

if __name__ == "__main__":
    main()
