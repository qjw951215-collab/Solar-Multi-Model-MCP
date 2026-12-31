#!/usr/bin/env python3
"""Local runner preflight and pinned public dependency fetch. No inference."""
import argparse, hashlib, json, os, pathlib, shutil, struct, subprocess, tarfile
from collections import Counter

HERE=pathlib.Path(__file__).resolve().parent
LOCK=json.loads((HERE/'model-lock.json').read_text())
GIB=1024**3
def dump(path,value):
    path.parent.mkdir(parents=True,exist_ok=True)
    tmp=path.with_suffix('.tmp');tmp.write_text(json.dumps(value,ensure_ascii=False,indent=2)+'\n');tmp.replace(path)
def sha(path):
    with path.open('rb') as f:return hashlib.file_digest(f,'sha256').hexdigest()
def available_ram():
    lines=pathlib.Path('/proc/meminfo').read_text().splitlines()
    host=int(next(x.split()[1] for x in lines if x.startswith('MemAvailable:')))*1024
    # A container/cgroup can have less RAM than /proc/meminfo reports.
    for limit_path,used_path in [('/sys/fs/cgroup/memory.max','/sys/fs/cgroup/memory.current'),
                                 ('/sys/fs/cgroup/memory/memory.limit_in_bytes','/sys/fs/cgroup/memory/memory.usage_in_bytes')]:
        try:
            limit=pathlib.Path(limit_path).read_text().strip()
            if limit!='max':host=min(host,max(0,int(limit)-int(pathlib.Path(used_path).read_text().strip())))
        except (OSError,ValueError):pass
    return host
def fetch(url,path,size,digest):
    # No authentication, model API, private payload or mutable revision.
    if path.exists():
        if path.stat().st_size==size and sha(path)==digest:return
        raise RuntimeError('existing file does not have pinned digest; not overwriting automatically')
    tmp=path.with_name(path.name+'.part')
    if tmp.exists():raise RuntimeError('unexpected previous incomplete download; inspect first')
    subprocess.run(['curl','--disable','--fail','--show-error','--silent','--location','--proto','=https','--proto-redir','=https','--tlsv1.2','--connect-timeout','30','--output',str(tmp),url],check=True)
    if tmp.stat().st_size!=size or sha(tmp)!=digest:raise RuntimeError('public dependency size/digest mismatch')
    tmp.replace(path)
def gguf_inventory(path):
    """Read bounded header/tensor table only, no tensor data or tokenizer text emitted."""
    with path.open('rb') as f:
        def r(fmt):
            b=f.read(struct.calcsize('<'+fmt));return struct.unpack('<'+fmt,b)[0]
        def string():
            n=r('Q')
            if n>32*1024*1024:raise ValueError('GGUF metadata string too large to audit')
            return f.read(n)
        formats={0:'B',1:'b',2:'H',3:'h',4:'I',5:'i',6:'f',7:'?',10:'Q',11:'q',12:'d'}
        def value(t):
            if t in formats:return r(formats[t])
            if t==8:return string()
            if t==9:
                k,n=r('I'),r('Q')
                if n>4_000_000:raise ValueError('GGUF metadata array too large to audit')
                if k in formats:f.seek(n*struct.calcsize('<'+formats[k]),1)
                else:
                    for _ in range(n):value(k)
                return None
            raise ValueError('unknown GGUF metadata value type')
        if f.read(4)!=b'GGUF':raise ValueError('not GGUF')
        version,nt,nm=r('I'),r('Q'),r('Q')
        if version!=3 or nt>100000 or nm>100000:raise ValueError('unexpected GGUF version/table size')
        meta={}
        for _ in range(nm):
            key,t=string().decode(),r('I');v=value(t)
            if key in ('general.architecture','general.file_type','general.name') or key.endswith('.context_length'):
                meta[key]=v.decode() if isinstance(v,bytes) else v
        tensors=Counter();parameters=Counter()
        for _ in range(nt):
            string();nd=r('I')
            if nd>8:raise ValueError('invalid tensor rank')
            num=1
            for j in range(nd):num*=r('Q')
            kind=r('I');r('Q');tensors[kind]+=1;parameters[kind]+=num
        # GGML type 0=FP32 and 30=BF16; reject any lower-precision weight,
        # even if the filename says BF16. No post-download conversion.
        if not tensors[30] or set(tensors)-{0,30}:raise RuntimeError('unexpected weight tensor precision; test blocked')
        return {'version':version,'tensors':dict(tensors),'parameters':dict(parameters),'metadata':meta,'table_end_bytes':f.tell()}
def main():
    a=argparse.ArgumentParser();a.add_argument('--model',choices=LOCK['models'],required=True);a.add_argument('--directory',type=pathlib.Path,required=True);a.add_argument('--summary',type=pathlib.Path,required=True);args=a.parse_args()
    d=args.directory.resolve();d.mkdir(parents=True,exist_ok=True);model=LOCK['models'][args.model];rt=LOCK['runtime']
    status={'model':args.model,'scope':model['scope'],'lock':model,'runtime_lock':rt,'status':'preflight','cpu_count':os.cpu_count(),'available_ram_bytes':available_ram(),'free_disk_bytes':shutil.disk_usage(d).free}
    # Conservative resource preflight, NOT model limits. No OS cleanup or data removal.
    # Enough for exact file, verified runtime and temporary/evidence overhead;
    # memory needs model weights + 3 GiB headroom for 8K diagnostic context.
    disk_needed=model['bytes']+rt['bytes']+GIB
    ram_needed=model['bytes']+3*GIB
    status.update(required_free_disk_bytes=disk_needed,required_available_ram_bytes=ram_needed)
    if status['available_ram_bytes']<ram_needed or status['free_disk_bytes']<disk_needed:
        status.update(status='blocked',reason='insufficient actual free RAM/disk before download')
        dump(d/'preflight.json',status)
        print('XT_LOCAL_PREFLIGHT '+json.dumps(status,ensure_ascii=False),flush=True)
        with open(os.environ['GITHUB_OUTPUT'],'a') as f:f.write('ready=false\n')
        return
    try:
        runtime=d/'runtime.tar.gz';fetch(rt['url'],runtime,rt['bytes'],rt['sha256'])
        out=d/'runtime';out.mkdir(exist_ok=True)
        # Python's data filter prevents absolute paths, traversal, devices etc.
        with tarfile.open(runtime,'r:gz') as tar:tar.extractall(out,filter='data')
        candidates=list(out.rglob('llama-server'))
        if len(candidates)!=1 or sha(candidates[0])!=rt['server_sha256']:raise RuntimeError('runtime executable digest mismatch')
        server=candidates[0].resolve()
        weight=d/'weights.gguf'
        url='https://huggingface.co/'+model['repo']+'/resolve/'+model['revision']+'/'+model['file']
        fetch(url,weight,model['bytes'],model['sha256'])
        inventory=gguf_inventory(weight)
        if model.get('architecture') and inventory['metadata'].get('general.architecture')!=model['architecture']:raise RuntimeError('model architecture mismatch')
        mem=available_ram()
        status.update(status='ready',weight_sha256=model['sha256'],weight_bytes=weight.stat().st_size,tensor_inventory=inventory,server_path=str(server),weight_path=str(weight),available_ram_after_download_bytes=mem,free_disk_after_download_bytes=shutil.disk_usage(d).free)
        if mem<ram_needed:
            status.update(status='blocked',reason='insufficient available RAM after download; no model load')
        dump(d/'preflight.json',status)
        print('XT_LOCAL_PREFLIGHT '+json.dumps(status,ensure_ascii=False),flush=True)
        with open(os.environ['GITHUB_OUTPUT'],'a') as f:f.write('ready='+('true' if status['status']=='ready' else 'false')+'\n')
    except Exception as e:
        status.update(status='blocked',reason=type(e).__name__+': '+str(e)[:300]);dump(d/'preflight.json',status)
        print('XT_LOCAL_PREFLIGHT '+json.dumps(status,ensure_ascii=False),flush=True)
        with open(os.environ['GITHUB_OUTPUT'],'a') as f:f.write('ready=false\n')
        raise
if __name__=='__main__':main()
