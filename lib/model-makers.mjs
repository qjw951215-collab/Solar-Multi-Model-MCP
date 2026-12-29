// Model developer metadata belongs to the logical catalog ID, never to the
// reseller actually receiving a request. Unknown new models remain unknown.
const families=Object.freeze({
 'Anthropic':['claude_opus_56','claude_sonnet_56','claude_fable_52','claude_haiku_55'],
 'Google':['gemini','gemini_helium','gemini_hydrogen','gemma_4','gemma_26'],
 '字节跳动':['doubao'],
 '深度求索':['deepseek','orca_deepseek','sf_deepseek','sf_deepseek_pro'],
 '阿里巴巴':['amd_qwen4','amd_qwen_flash','cf_qwen_coder','qwen_38','sf_qwen','sf_qwen3_8b'],
 '小米':['amd_mimo'],
 '腾讯':['amd_hy','sf_hy_flash','sf_hunyuan_mt'],
 'Meta':['amd_muse','cf_llama4','cf_llama_33'],
 'IBM':['cf_granite'],
 'Mistral AI':['cf_mistral_small'],
 'NVIDIA':['nemotron_ultra','nemotron_lightning','nemotron_super_vl','nemotron_nano_omni','nim_bolt','nim_ultra','nim_lightning','nim_super_vl','nim_nano_omni'],
 'MiniMax':['nim_minimax_m31'],
 '阶跃星辰':['nim_step5'],
 'Thinking Machines Lab':['nim_inkling_small','nim_inkling_mini'],
 '智谱 AI':['glm_53','amd_glm_53_flash','glm_47_flash','sf_glm_flash','sf_glm','sf_glm_z1'],
 'Prime Intellect':['intellect_4'],
 'Particle AI':['particle_1'],
 'Recursive':['flint_11'],
 'Liquid AI':['liquid_lfm3'],
 '月之暗面':['sf_kimi_code','sf_kimi_26'],
 '美团':['sf_longcat'],
 'OpenAI':['gpt_oss_120b','gpt_oss_20b']
});
const makers=Object.fromEntries(Object.entries(families).flatMap(([company,ids])=>ids.map(id=>[id,company])));
export function modelMaker(id){return makers[String(id??'').replace(/_ask$/,'')]??null;}
export const makerAliases=Object.freeze({'深度求索':'DeepSeek','阿里巴巴':'Alibaba 通义千问 Qwen','小米':'Xiaomi MiMo','腾讯':'Tencent 混元 Hunyuan','字节跳动':'ByteDance 豆包 Coze','阶跃星辰':'StepFun','智谱 AI':'Zhipu GLM Z.ai','月之暗面':'Moonshot Kimi','美团':'Meituan LongCat'});
