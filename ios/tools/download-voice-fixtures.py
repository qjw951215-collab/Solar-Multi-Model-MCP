#!/usr/bin/env python3
"""Download and validate immutable public test data; no inference or credentials."""
import re, pathlib, hashlib, subprocess, concurrent.futures, sys
root=pathlib.Path(__file__).resolve().parent.parent
dest=pathlib.Path(sys.argv[1])
spec=(root/'Core/VoicePackCatalog.swift').read_text()
jobs=[]
for pack,repo,rev,body in re.findall(r'VoicePackManifest\(pack:\.(\w+),repository:"([^"]+)",revision:"([0-9a-f]{40})",files:\[(.*?)\]\)',spec,re.S):
    for path,size,digest in re.findall(r'\.init\("([^"]+)",(\d+),"([0-9a-f]{64})"\)',body):
        p=dest/f'{pack}-{rev}'/path
        jobs.append((p,f'https://huggingface.co/{repo}/resolve/{rev}/{path}',int(size),digest))
assert len(jobs)==19 and sum(x[2] for x in jobs)==910228903
def get(job):
    p,url,size,digest=job
    p.parent.mkdir(parents=True,exist_ok=True)
    if not p.exists():subprocess.run(['curl','--proto','=https','--proto-redir','=https','-fsSL','--retry','2','--max-time','300','--max-filesize',str(size),url,'-o',str(p)],check=True)
    assert p.stat().st_size==size
    with p.open('rb') as f:assert hashlib.file_digest(f,'sha256').hexdigest()==digest
    print('Verified',p.name,size,flush=True)
with concurrent.futures.ThreadPoolExecutor(max_workers=4) as ex:list(ex.map(get,jobs))
