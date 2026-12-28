import {hubActive,hubModels,hubRoute} from './aihubmix.mjs';
import {tackleActive,tackleModels} from './tacklekey.mjs';
export const migratedProvider=(env,id)=>tackleActive(env,id)?'tacklekey':hubActive(env,id)?'aihubmix':null;
export const migratedActive=(env,id)=>!!migratedProvider(env,id);
export const migratedRoute=(r,env)=>r&&tackleActive(env,r.id)?{...r,provider:'tacklekey',model:tackleModels[r.id]}:hubRoute(r,env);
export const migratedModelIds=Object.freeze([...new Set([...Object.keys(hubModels),...Object.keys(tackleModels)])]);
export const aggregatorId=p=>p==='aihubmix'||p==='tacklekey';
