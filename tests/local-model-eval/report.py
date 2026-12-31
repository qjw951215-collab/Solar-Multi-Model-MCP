#!/usr/bin/env python3
import argparse,json,pathlib
def read(path,default):
    try:return json.loads(path.read_text())
    except (OSError,ValueError):return default
def main():
    p=argparse.ArgumentParser();p.add_argument('--model',required=True);p.add_argument('--directory',type=pathlib.Path,required=True);p.add_argument('--summary',type=pathlib.Path,required=True);a=p.parse_args()
    pre=read(a.directory/'preflight.json',{});run=read(a.directory/'run.json',{});rows=read(a.directory/'results.json',[])
    status=run.get('status',pre.get('status','blocked'))
    expected=run.get('expected_cases',[])
    passed=sum(bool(x.get('pass')) for x in rows)
    with a.summary.open('a') as f:
        f.write(f'## XT {a.model}: {status}\n\n')
        f.write('Synthetic local *text* integration; never complete multimodal or physical-device proof. No artifact/weight upload.\n\n')
        f.write(f'Scope: {pre.get("scope","preflight unavailable")}\n\n')
        f.write(f'Actual preflight RAM available {pre.get("available_ram_bytes","unavailable")} bytes; disk free {pre.get("free_disk_bytes","unavailable")} bytes.\n\n')
        f.write(f'Load {run.get("load_s","unmeasured")} s; peak RSS {run.get("VmHWM_kib","unmeasured")} KiB; elapsed {run.get("elapsed_s","unmeasured")} s.\n\n')
        f.write(f'{passed}/{len(rows)} recorded cases passed; {len(expected) or 17} planned. Missing or watchdog results are not answers.\n\n')
        f.write('| synthetic case | result | elapsed s | finish | cumulative HWM KiB |\n|---|---|---:|---|---:|\n')
        for r in rows:
            f.write(f'| {r["id"]} | {r.get("outcome","unknown")} | {r.get("wall_s","—")} | {r.get("finish","—")} | {r.get("VmHWM_kib","—")} |\n')
        f.write('\nRaw synthetic final outputs, exact tool call objects and usage timings are emitted as JSON lines in the Actions log. Model outputs are untrusted and automated heuristics require human review.\n')
    print('XT_LOCAL_GATE '+json.dumps({'model':a.model,'status':status,'passed':passed,'recorded':len(rows),'planned':len(expected) or 17}),flush=True)
    if status!='completed' or len(rows)!=17 or passed!=17:raise SystemExit(1)
if __name__=='__main__':main()
