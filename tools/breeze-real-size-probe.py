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
import resource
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
    "voices/female_zh.json": (27628, "1b0b12ab0f12cb294dc9fae2506a5d8b10edd820aa08ce319f7592de36cf1045"),
}
# Actual native profile sizes, no user text or actual prompt arrays.
FLOW_CASES = [(692, 5), (712, 5), (786, 5), (845, 5), (878, 5), (692, 10)]
LLM_CASES = [(23, 194), (23, 206), (23, 249), (30, 283), (30, 302)]
ABBA = (0, 4, 4, 0)
LAYERS = 14

def download(path, name):
    size, sha = FILES[name]
    path.parent.mkdir(parents=True, exist_ok=True)
    digest = hashlib.sha256()
    count = 0
    with urllib.request.urlopen(BASE + name, timeout=120) as response, path.open("wb") as out:
        while chunk := response.read(1024 * 1024):
            count += len(chunk)
            if count > size:
                raise RuntimeError("oversized model fixture")
            out.write(chunk)
            digest.update(chunk)
    if count != size or digest.hexdigest() != sha:
        raise RuntimeError("model fixture SHA-256 mismatch")

def session(path, blocks, flow, arena=True):
    options = ort.SessionOptions()
    options.intra_op_num_threads = 3
    options.inter_op_num_threads = 1
    options.execution_mode = ort.ExecutionMode.ORT_SEQUENTIAL
    options.graph_optimization_level = ort.GraphOptimizationLevel.ORT_ENABLE_ALL
    options.enable_cpu_mem_arena = arena
    options.enable_mem_pattern = flow
    options.add_session_config_entry("session.dynamic_block_base", str(blocks))
    started = time.perf_counter()
    model = ort.InferenceSession(str(path), sess_options=options,
                                 providers=["CPUExecutionProvider"])
    return model, time.perf_counter() - started

def flow_samples(model, length, steps):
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
    trajectory = []
    for i in range(steps):
        t = 1 - math.cos((i / steps) * math.pi / 2)
        dt = 1 - math.cos(((i + 1) / steps) * math.pi / 2) - t
        xx[0] = x
        xx[1] = x
        tv[:] = t
        started = time.perf_counter()
        dphi, = model.run(["dphi"], feed)
        timings.append(time.perf_counter() - started)
        if dphi.shape != (2, 80, length) or not np.isfinite(dphi).all():
            raise RuntimeError("bad flow tensor")
        x += np.float32(dt) * (np.float32(1.7) * dphi[0] - np.float32(0.7) * dphi[1])
        trajectory.append(dphi.copy())
    if not np.isfinite(x).all():
        raise RuntimeError("nonfinite final flow")
    return (x.copy(), np.stack(trajectory)), timings

def llm_samples(model, prefix_count, speech_count):
    rng = np.random.default_rng(61064 + prefix_count + speech_count)
    names = [f"past_{kind}_{i}" for i in range(LAYERS) for kind in ("key", "value")]
    presents = [f"present_{kind}_{i}" for i in range(LAYERS) for kind in ("key", "value")]
    caches = [np.empty((1, 16, 0, 64), dtype=np.float16) for _ in names]
    # Teacher-forced deterministic tensors rather than random token sampling.
    # Actual profiled prefix and teacher-forced 194–302 synthetic rows.
    prefill = rng.normal(0, 0.1, (1, prefix_count, 1024)).astype(np.float16)
    rows = rng.normal(0, 0.1, (speech_count, 1, 1, 1024)).astype(np.float16)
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
    # Compare every final KV element, not just a representative subset.
    for cache in caches:
        if cache.shape != (1, 16, prefix_count + speech_count, 64) or not np.isfinite(cache).all():
            raise RuntimeError("bad final LLM cache")
    sample = np.concatenate([np.asarray(c.ravel(), dtype=np.float16) for c in caches])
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

def peak_rss_mb():
    raw = resource.getrusage(resource.RUSAGE_SELF).ru_maxrss
    # macOS reports bytes, Linux KiB; cumulative process high-water mark.
    return round(raw / 1024 / 1024 if platform.system() == "Darwin" else raw / 1024, 2)

def main():
    ort.disable_telemetry_events()
    print("BREEZE_REAL_SIZE_HOST", platform.platform(), "cpu_count", os.cpu_count(),
          "ORT", ort.__version__, flush=True)
    if os.cpu_count() != 3:
        raise RuntimeError("controlled experiment requires the same 3-core host as prior runs")
    with tempfile.TemporaryDirectory() as temp:
        work = pathlib.Path(temp)
        for name in FILES:
            download(work / name, name)
        flow_path = work / "flow_estimator.onnx"
        llm_path = work / "llm_step.onnx"
        voice = json.loads((work / "voices/female_zh.json").read_text())
        prefix_base = len(voice["prompt_speech_token"]) + len(voice["prompt_text"]) + 3
        del voice
        print("BREEZE_REAL_SIZE_PREFIX_BASE",prefix_base,flush=True)
        flow_ref = {}
        llm_ref = {}
        for order, blocks in enumerate(ABBA):
            model, load_s = session(flow_path, blocks, True)
            for length, steps in FLOW_CASES:
                value, times = flow_samples(model,length,steps)
                key = (length,steps)
                if key not in flow_ref:
                    flow_ref[key] = value
                previous = flow_ref[key]
                print("BREEZE_REAL_SIZE_FLOW",json.dumps({
                    "order":order, "dynamic_block_base":blocks, "threads":3, "optimization":"ALL",
                    "T":length, "steps":steps, "load_s":round(load_s,5),
                    "timing":timings(times), "final":compare(value[0],previous[0]),
                    "all_steps":compare(value[1],previous[1]), "peak_process_rss_mb":peak_rss_mb()
                },sort_keys=True),flush=True)
            del model
        # Actual app often does not enable the LLM arena because the worst-case
        # predicted KV budget exceeds its safe short-path threshold. Test arena
        # OFF first, plus arena ON as an isolated experimental factor.
        for arena in (False, True):
            for order, blocks in enumerate(ABBA):
                model, load_s = session(llm_path,blocks,False,arena)
                for target_count, speech_count in LLM_CASES:
                    prefix_count = prefix_base + target_count
                    value, times = llm_samples(model,prefix_count,speech_count)
                    key = (prefix_count,speech_count)
                    if key not in llm_ref:
                        llm_ref[key] = value
                    previous = llm_ref[key]
                    print("BREEZE_REAL_SIZE_LLM",json.dumps({
                        "arena":arena, "order":order, "dynamic_block_base":blocks,
                        "threads":3,"optimization":"ALL",
                        "prefix_count":prefix_count,"speech_count":speech_count,
                        "load_s":round(load_s,5),"timing":timings(times),
                        "logits":compare(value[0],previous[0]),
                        "full_final_kv":compare(value[1],previous[1]),
                        "argmax_match":float(np.mean(np.argmax(value[0],axis=1)==np.argmax(previous[0],axis=1))),
                        "peak_process_rss_mb":peak_rss_mb()
                    },sort_keys=True),flush=True)
                del model
    print("BREEZE_REAL_SIZE_COMPLETE", "Host synthetic tensors; not an iPhone or audio quality measurement.", flush=True)

if __name__ == "__main__":
    main()
