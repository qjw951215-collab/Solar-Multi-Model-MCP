// One logical text route per exact release. No aliases, batch or free endpoints.
export const claude=Object.freeze({
 claude_opus_56:['Claude Opus 5.6','anthropic/claude-opus-5.6','claude-opus-5-6'],
 claude_sonnet_56:['Claude Sonnet 5.6','anthropic/claude-sonnet-5.6','claude-sonnet-5-6'],
 claude_fable_52:['Claude Fable 5.2','anthropic/claude-fable-5.2','claude-fable-5-2'],
 claude_haiku_55:['Claude Haiku 5.5','anthropic/claude-haiku-5.5','claude-haiku-5-5']
});
export const claudeIds=Object.freeze(Object.keys(claude));
export const isClaude=id=>Object.hasOwn(claude,id);
export const claudeModels=column=>Object.fromEntries(claudeIds.map(id=>[id,claude[id][column]]));

// Request output ceilings include possible reasoning. Tiny health-test presets remain unchanged.
export const claudeOutputTokens=id=>id==='claude_haiku_55'?4096:id==='claude_sonnet_56'?8192:12288;
// Owner-only deployment env; no client arguments, no implicit complexity
// guessing. This bounded accepted range is a software input guard, not proof
// that any upstream model/channel accepts the configured value.
export const INTERNAL_CLAUDE_RESERVE=Symbol("solar-private-claude-output-reserve");
export function tackleClaudeOutputTokens(env,id){
 const base=claudeOutputTokens(id);
 if(!isClaude(id))return base;
 const raw=env["TACKLEKEY_"+id.toUpperCase()+"_MAX_TOKENS"];
 if(typeof raw!=="string"||!/^\d{1,5}$/.test(raw))return base;
 const n=Number(raw);
 return n>=base&&n<=32768?n:base;
}
