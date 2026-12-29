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
