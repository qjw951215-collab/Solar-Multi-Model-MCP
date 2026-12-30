import {hubActive,hubModels,hubRoute} from './aihubmix.mjs';
import {tackleActive,tackleModels} from './tacklekey.mjs';
export const migratedProvider=(env,id)=>tackleActive(env,id)?'tacklekey':hubActive(env,id)?'aihubmix':null;
export const migratedActive=(env,id)=>!!migratedProvider(env,id);
export const migratedRoute=(r,env)=>r&&tackleActive(env,r.id)?{...r,provider:'tacklekey',model:tackleModels[r.id]}:hubRoute(r,env);
export const migratedModelIds=Object.freeze([...new Set([...Object.keys(hubModels),...Object.keys(tackleModels)])]);
export const aggregatorId=p=>p==='aihubmix'||p==='tacklekey';

// Evidence comes only from an authenticated managed AES-GCM provider record.
// The record's verified IDs are produced by successful exact-model owner probes,
// not by catalog enumeration. It is intentionally not health/cooldown state.
// Model maps are unchanged from the pre-provider-scoped deployment; a future
// model-ID migration must invalidate/reauthorize the corresponding probe record.
export const MANAGED_PROVIDER_PROBE_EVIDENCE=Symbol("managed-provider-probe-evidence");
export const MANAGED_PROVIDER_PROBE_REVISION=Symbol("managed-provider-probe-revision");
export function managedProbeRecord(env,id,provider,model){
 const models=provider==='tacklekey'?tackleModels:provider==='aihubmix'?hubModels:null;
 const record=env?.[MANAGED_PROVIDER_PROBE_EVIDENCE]?.[provider];
 if(!models||!Object.hasOwn(models,id)||models[id]!==model||!record||!Number.isSafeInteger(record.updatedAt)||record.updatedAt<=0)return null;
 return record;
}
export function actualProviderVerification(env,id,provider,model,health,now=Date.now()){
 const r=managedProbeRecord(env,id,provider,model);
 // The exact scoped result must postdate the managed settings revision; a
 // replacement key must not inherit an earlier successful call. No fake time.
 if(!r||health?.last_status!=='ok'||health.consecutive_failures!==0||health.cooldown_until>now||!Number.isSafeInteger(health.updated_at)||health.updated_at<r.updatedAt)return undefined;
 return {source:'actual_provider_success',provider_id:provider,model,verified_at:health.updated_at};
}
export function historicalProviderVerification(env,id,provider,model,health,legacy,now=Date.now()){
 const r=managedProbeRecord(env,id,provider,model);
 // Only the migration gap: old logical health was successful, no newer
 // provider-scoped row exists, and this exact provider/model/key had passed a
 // managed short-answer probe. Legacy alone, manual env IDs or catalog do
 // not prove it. A historical success is not a fresh liveness result.
 if(!r||!r.verified.includes(id)||health?.last_status||health?.updated_at||legacy?.last_status!=='ok'||legacy.consecutive_failures!==0||legacy.cooldown_until>now)return undefined;
 return {source:'managed_provider_probe',provider_id:provider,model,verified_at:null};
}
