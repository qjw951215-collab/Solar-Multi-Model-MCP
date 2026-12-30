const stableVersion=v=>typeof v==="string"&&v.length<=32&&/^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.test(v)&&v.split(".").every(n=>Number.isSafeInteger(Number(n)));
// A repository scope is explicitly chosen by the owner in private deployment
// environment settings. No private repository or access token is built in.
export function appReleaseRepository(env){
 const repo=env.SOLAR_APP_RELEASE_REPOSITORY;
 return typeof repo==="string"&&/^[A-Za-z0-9][A-Za-z0-9-]{0,38}\/[A-Za-z0-9][A-Za-z0-9_.-]{0,99}$/.test(repo)&&!repo.split("/").some(x=>x==="."||x==="..")?repo:null;
}
export function appUpdateManifest(value,env){
 if(!value||typeof value!=="object"||Array.isArray(value)||Object.keys(value).length!==6||Object.keys(value).some(k=>!["version","build","download_url","sha256","size_bytes","release_notes"].includes(k)))return null;
 const {version,build,download_url,sha256,size_bytes,release_notes}=value,repo=appReleaseRepository(env);
 if(!repo||!stableVersion(version)||!Number.isSafeInteger(build)||build<1||!Number.isSafeInteger(size_bytes)||size_bytes<1||size_bytes>2_000_000_000||typeof sha256!=="string"||!/^[a-f0-9]{64}$/i.test(sha256)||typeof release_notes!=="string"||release_notes.length>600||/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(release_notes)||typeof download_url!=="string"||download_url.length>512)return null;
 const prefix="https://github.com/"+repo+"/releases/download/";
 if(!download_url.startsWith(prefix))return null;
 const [tag,file,...rest]=download_url.slice(prefix.length).split("/");
 if(rest.length||!/^[A-Za-z0-9][A-Za-z0-9._-]{0,119}$/.test(tag??"")||!/^[A-Za-z0-9][A-Za-z0-9._-]{0,119}\.ipa$/.test(file??""))return null;
 try{const u=new URL(download_url);if(u.href!==download_url||u.origin!=="https://github.com"||u.username||u.password||u.search||u.hash)return null}catch{return null}
 return {version,build,download_url,sha256:sha256.toLowerCase(),size_bytes,release_notes};
}
export async function readAppUpdate(env){
 if(!env.DB||!appReleaseRepository(env))return null;
 try{
  const row=(await env.DB.prepare("SELECT manifest_json FROM app_release_manifest WHERE id=1").bind().all()).results?.[0];
  return row?appUpdateManifest(JSON.parse(row.manifest_json),env):null;
 }catch{return null}
}
export async function updateAppRelease(env,args){
 if(!args||typeof args!=="object"||Array.isArray(args)||args.confirmed!==true||!env.DB)return {ok:false,reason:"invalid_release"};
 try{
  if(args.action==="clear"&&Object.keys(args).length===2){
   await env.DB.prepare("DELETE FROM app_release_manifest WHERE id=1").bind().run();return {ok:true,app_update:null};
  }
  const m=args.action==="save"&&Object.keys(args).length===3?appUpdateManifest(args.manifest,env):null;
  if(!m)return {ok:false,reason:"invalid_release"};
  // Owner attests artifact was actually built/published and checksum verified.
  // Do not fetch the URL or supply credentials. Client downloads using its own
  // authorized GitHub session, then verifies/signs by its legitimate workflow.
  await env.DB.prepare("INSERT INTO app_release_manifest(id,manifest_json,updated_at) VALUES(1,?,?) ON CONFLICT(id) DO UPDATE SET manifest_json=excluded.manifest_json,updated_at=excluded.updated_at").bind(JSON.stringify(m),Date.now()).run();
  return {ok:true,app_update:m};
 }catch{return {ok:false,reason:"storage_unavailable"}}
}
