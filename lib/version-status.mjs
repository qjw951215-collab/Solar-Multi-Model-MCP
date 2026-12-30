// The only optional network request is a fixed, public, unauthenticated
// source-package version probe. It is never a deployed-version attestation.
export const PUBLIC_PACKAGE_URL="https://raw.githubusercontent.com/qjw951215-collab/Solar-Multi-Model-MCP/main/package.json";
export const TOOL_CONTRACT_REVISION="solar-core-4";
export const CHATGPT_REFRESH_URL="https://chatgpt.com/plugins";
export const stableVersion=v=>typeof v==="string"&&v.length<=32&&/^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.test(v)&&v.split(".").every(n=>Number.isSafeInteger(Number(n)));
function compare(a,b){const A=a.split(".").map(Number),B=b.split(".").map(Number);for(let i=0;i<3;i++)if(A[i]!==B[i])return A[i]>B[i]?1:-1;return 0}
const cleanId=v=>typeof v==="string"&&/^[A-Za-z0-9_-]{1,80}$/.test(v)?v:null;
export async function versionStatus(env={},runningVersion,{checkLatest=false,fetcher=fetch}={}){
 const cf=env.CF_VERSION_METADATA;
 const result={server_version:runningVersion,server_build:cleanId(cf?.id),build_source:cleanId(cf?.id)?"cloudflare_worker_version":null,tool_contract_revision:TOOL_CONTRACT_REVISION,
  source_version:null,source_check:checkLatest?"unavailable":"not_checked",update_available:null,
  deployment:"Cloudflare Git 自动部署仅在部署者已启用并完成构建时生效；此检查不会部署。main 源码版本不是运行版本。",
  chatgpt_refresh:{url:CHATGPT_REFRESH_URL,required_when:"工具契约发生变化时，在 ChatGPT 插件页面手动 Refresh。服务无法读取客户端安装版本或自动刷新宿主。"}};
 if(!checkLatest)return result;
 try{
  const r=await fetcher(PUBLIC_PACKAGE_URL,{method:"GET",redirect:"error",signal:AbortSignal.timeout(5000),headers:{Accept:"application/json"}});
  if(!r?.ok||r.redirected||r.url&&r.url!==PUBLIC_PACKAGE_URL||Number(r.headers?.get("Content-Length")??0)>16384)throw Error("version response invalid");
  const reader=r.body?.getReader();if(!reader)throw Error("version response empty");
  const decoder=new TextDecoder();let bytes=0,raw="";
  for(;;){const {done,value}=await reader.read();if(done)break;bytes+=value.byteLength;if(bytes>16384){await reader.cancel();throw Error("version response oversized")}raw+=decoder.decode(value,{stream:true})}
  const data=JSON.parse(raw+decoder.decode());
  if(data.name!=="solar-multi-model-mcp"||!stableVersion(data.version)||!stableVersion(runningVersion))throw Error("version invalid");
  return {...result,source_version:data.version,source_check:"verified",update_available:compare(data.version,runningVersion)>0};
 }catch{return result}
}
