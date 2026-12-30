import {WorkflowEntrypoint} from 'cloudflare:workers';
import {runModelJob,markJobUnknown,clearExpiredJobs} from '../lib/async-jobs.mjs';
import {invokeBackgroundModel} from '../lib/async-runner.mjs';
import {loadProviderSettings} from './provider-settings.mjs';
export function workflowScheduler(env){if(!env.SOLAR_MODEL_JOBS)return undefined;return {reconcileQueued:true,async schedule(id,owner){try{await env.SOLAR_MODEL_JOBS.create({id,params:{id,owner}})}catch{const instance=await env.SOLAR_MODEL_JOBS.get(id);await instance.status()}},async reconcile(id){const {status}=await(await env.SOLAR_MODEL_JOBS.get(id)).status();return ['complete','errored','terminated'].includes(status)}}}
export class SolarModelJob extends WorkflowEntrypoint {async run(event,step){const {id,owner}=event.payload;try{await step.do('execute-once',{retries:{limit:0,delay:0},timeout:'30 minutes'},async()=>{const state=await loadProviderSettings(this.env);await runModelJob(state.env,id,owner,(...args)=>invokeBackgroundModel(state.env,...args));return null})}catch{await step.do('mark-unknown',async()=>{await markJobUnknown(this.env,id);return null})}}}
export async function cleanupBackgroundJobs(env){await clearExpiredJobs(env)}
