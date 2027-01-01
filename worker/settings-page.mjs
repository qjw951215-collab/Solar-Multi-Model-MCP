import {tideAdminHeader} from "../lib/web-brand.mjs";
import releasePackage from '../package.json' with {type:'json'};
import {claudeIds,isClaude} from '../lib/claude.mjs';
import {hubModels,hubPaid} from '../lib/aihubmix.mjs';
import {tackleModels} from '../lib/tacklekey.mjs';
import {nativeOutput} from '../lib/output-policy.mjs';
import {freeSF,paidSF} from '../lib/siliconflow.mjs';
import {brandUri,providerMark} from '../web/brand-marks.mjs';
// No scripts, third-party fonts, trackers, or client-side credential storage.
const displayVersion=releasePackage.version.split('.').slice(0,2).join('.');
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';');
const reasons={
 invalid_action:'无效操作。',confirm_restore:'请先确认恢复原部署密钥和原有启用状态。',
 confirm_free:'请先确认该提供商的免费保护条件。',invalid_key:'密钥格式不正确。请使用提供商颁发的 API Key。',
 missing_key:'请填写新的 API Key。',invalid_account:'Cloudflare 账户 ID 必须为 32 位十六进制字符。',
 storage_unavailable:'密钥管理存储暂不可用；请检查加密配置。',provider_corrupt:'该提供商已隔离，请重新录入密钥或明确确认恢复原部署配置。',reauth:'访问口令错误，请重试。'
};
export function settingsBody(providers,state,message=''){
 const editable=state.editable;
 const paidNote=state.env?.SOLAR_LOCAL_QUOTAS==="off"?"MCP 点名、Siri 付费备用和后台测试均无本地消费上限。":"MCP 点名付费无本地金额上限。后台测试与 Siri 备用共享每日 0.65 元、每月 20 元本地预算。";
 const useNative=nativeOutput(state.env??{});
 const probeNote=useNative?'每款只发送一次短问题，使用模型官方输出策略，不人为设置 128 Token 测试上限。':'每款发送一次 128 Token 上限短问题（TackleKey GLM 4.7 Flash 为 1024 Token）。';
 const renderCard=p=>{
  const detail=p.models.map(m=>'<span class="model '+(m.ready?'ready':'off')+'">'+esc(m.name)+'</span>').join('');
  const mark=brandUri(providerMark(p.id));
  const logo=mark?'<span class="provider-logo"><img alt="" src="'+esc(mark)+'"></span>':'<span class="provider-logo">'+esc(p.label.slice(0,2))+'</span>';
  const status=p.corrupt?'配置损坏':p.models.length===0?(p.configured?'备用密钥':'未配置'):p.enabled?'已启用':p.configured?'已停用':'未配置';
  const nvidia=p.id==='openrouter'?'<label class="check"><input type="checkbox" name="nvidia" value="yes" '+(p.nvidia?'checked':'')+'> 已接受 NVIDIA 免费试用条款；不发送敏感信息</label>':'';
  const account=p.id==='cloudflare'?'<label>Account ID（留空不修改）<input name="account" type="text" autocomplete="off" maxlength="32" placeholder="32 位 Cloudflare Account ID"></label>':'';
  const restore=p.managed?'<div class="restore"><label class="check"><input type="checkbox" name="restore" value="yes"> 确认恢复原部署密钥和原启用状态</label><button name="action" value="restore" class="secondary" formnovalidate>恢复原部署配置</button></div>':'';
  const paid=p.id==='siliconflow'?'<label class="check"><input type="checkbox" name="paid" value="yes" '+(p.paid?'checked':'')+'> 启用 9 条按量付费线路。开启硅基流动优先时，自动选模、同款请求、交叉验证和 Siri 都可能产生费用。' + paidNote + '按标准价预留，实际扣费以硅基流动账单为准。</label>':'';
  const catalog=['siliconflow','aihubmix'].includes(p.id)&&p.configured?'<form method="post" action="'+(p.id==='siliconflow'?'/setup/sf-catalog':'/setup/aihub-catalog')+'" class="test-tools"><p>检查当前密钥与官方模型目录（仅 GET，不推理、无模型额度消耗，不查询余额）。</p><button name="confirm" value="yes">只读检查密钥与模型目录</button></form>':'';
  const specialistOff=p.id==='siliconflow'?'<form method="post" action="/setup/sf-skills-disable" class="test-tools"><p>只停用新增独立技能，不修改任何原模型、提供商或密钥设置。</p><button name="confirm" value="yes" class="secondary">停用全部独立技能</button></form>':'';
  const probes=p.id==='siliconflow'&&p.enabled?'<details class="test-tools"><summary>模型连通性测试</summary><form method="post" action="/setup/sf-test"><p>每次仅发送一条测试，使用付费线路会产生费用。</p><label>测试长度 <select name="test_mode">'+(useNative?'<option value="native" selected>模型原生输出（默认）</option>':'')+'<option value="short">8 Token（主动选择低成本试探）</option><option value="normal">128 Token（主动选择短问答）</option></select></label>'+[...(p.paidOnly?[]:Object.keys(freeSF)),...(p.paid?Object.keys(paidSF):[])].map(id=>'<button name="model" value="'+id+'">测试 '+id+'</button>').join(' ')+'</form></details>':'';
  const agg=p.id==='tacklekey'?{label:'TackleKey',models:tackleModels,path:'/setup/tackle-test'}:p.id==='aihubmix'?{label:'AIHubMix',models:p.paidOnly?Object.fromEntries(Object.entries(hubModels).filter(([id])=>hubPaid(id))):hubModels,path:'/setup/aihub-test'}:null;
  const visionProbe=agg&&p.paidOnly&&p.managed&&p.verified?.includes('claude_sonnet_56')?'<form method="post" action="'+agg.path+'"><p>Claude Sonnet 5.6 图片能力：'+(p.visionVerified?'已单独验证':'尚未验证')+'。仅发送固定合成双色图片一次（'+(useNative?'模型原生输出策略':'1024 Token 上限')+'），可能扣费；不发送用户图片。</p><input type="hidden" name="models" value="claude_sonnet_56"><input type="hidden" name="test_mode" value="vision"><button name="consent" value="yes">同意付费 · 测试 Sonnet 图片</button></form>':'';
  // Single-model submitters are explicit: the existing owner-only POST endpoint
  // receives only this button value, so already healthy siblings are never tested.
  const proven=new Set([...(p.verified??[]),...(p.actualVerified??[])]),actualExtra=(p.actualVerified??[]).filter(id=>!(p.verified??[]).includes(id));
  const pendingSingles=agg?Object.keys(agg.models).filter(id=>!isClaude(id)&&!proven.has(id)).map(id=>'<button name="models" value="'+esc(id)+'">单测 '+esc(agg.models[id])+'</button>').join(''):'';
  const hubProbes=agg&&p.enabled?'<details class="test-tools" open><summary>'+agg.label+' 同型号测试与迁移</summary><form method="post" action="'+agg.path+'"><p>'+probeNote+' 付费型号可能扣费。后台短答验证 '+(p.verified?.length??0)+'/'+Object.keys(agg.models).length+'；真实调用验证补充 '+actualExtra.length+'；已知验证证据 '+proven.size+'/'+Object.keys(agg.models).length+'。'+(actualExtra.length?'真实调用成功（非后台短答）：'+actualExtra.map(id=>esc(agg.models[id])).join(' / ')+'。':'')+'</p>'+(pendingSingles?'<p>待验证型号：每个单测按钮只调用当前型号一次。</p>'+pendingSingles:'')+(actualExtra.length?'<details><summary>已真实调用成功 · 可选单款重测（可能扣费）</summary>'+actualExtra.map(id=>'<button name="models" value="'+esc(id)+'">重测 '+esc(agg.models[id])+'</button>').join('')+'</details>':'')+'<p>下方为批量组，会分别调用组内所有型号（可能含已验证型号）。</p>'+'<button name="models" value="'+claudeIds.join(',')+'">测试 Claude 四款 · '+agg.label+'</button>'+claudeIds.map(id=>'<button name="models" value="'+id+'">单测 '+esc(agg.models[id])+'</button>').join('')+Object.keys(agg.models).filter(id=>!isClaude(id)).reduce((groups,id,i)=>{if(i%3===0)groups.push([]);groups.at(-1).push(id);return groups},[]).map((ids,i)=>'<button name="models" value="'+esc(ids.join(','))+'">测试第 '+(i+1)+' 组 · '+ids.map(id=>esc(agg.models[id])).join(' / ')+'</button>').join('')+'</form>'+visionProbe+'</details>':'';
  const form=editable?'<form method="post" action="/setup/save" autocomplete="off" class="edit"><input type="hidden" name="provider" value="'+esc(p.id)+'">'+
    '<label>新 API Key（留空保留当前密钥）<input name="key" type="password" autocomplete="new-password" spellcheck="false" autocapitalize="none" maxlength="512" placeholder="只填写新密钥"></label>'+account+
    '<p class="rule">'+esc(p.rule)+'</p><label class="check"><input type="checkbox" name="confirmed" value="yes"> 我已核实上述授权及计费条件</label>'+nvidia+paid+
    '<label>重新验证后台应急口令<input name="token" type="password" autocomplete="current-password" minlength="32" required placeholder="输入独立后台应急口令"></label>'+
    '<div class="buttons"><button name="action" value="save">保存并启用</button><button class="secondary" name="action" value="disable">停用提供商</button></div>'+restore+'</form>':
    '<p class="rule">'+(state.localReauthEnabled===false?'未设置独立后台应急口令，涉及密钥的修改只能在部署端完成。':'管理员尚未启用网页加密存储，现有密钥无法在这里修改。')+'</p>';
  return '<details class="card"><summary>'+logo+'<span class="provider"><strong>'+esc(p.label)+'</strong><small>'+p.models.length+' 款模型 · '+esc(p.source)+'</small></span><span class="badge '+(p.enabled?'on':'off')+'">'+status+'</span><span class="chevron">›</span></summary><div class="inside"><div class="models">'+detail+'</div><small>这里只显示提供商配置；实际路由是否启用、是否冷却，请在监控的「模型」页查看。</small>'+form+catalog+specialistOff+probes+hubProbes+'<p class="providerLink"><a href="'+esc(p.url)+'" rel="noreferrer" target="_blank">前往官方密钥管理 ↗</a></p></div></details>';
 };
 const migrated=providers.some(p=>['aihubmix','tacklekey'].includes(p.id)&&p.verified?.length);
 const visible=providers.filter(p=>!migrated||['aihubmix','tacklekey'].includes(p.id)||p.models.length>0);
 const archived=providers.filter(p=>!visible.includes(p));
 const cards=visible.map(renderCard).join('')+(archived.length?'<details class="card"><summary>已归档重复供应商（'+archived.length+'）</summary><div class="inside">'+archived.map(renderCard).join('')+'</div></details>':'');
 const active=providers.filter(p=>p.enabled).length;
 const models=providers.reduce((n,p)=>n+p.models.filter(m=>m.ready).length,0);
 return `<style>
 body{max-width:860px;margin:0 auto;padding:max(20px,env(safe-area-inset-top)) var(--space-4) max(32px,env(safe-area-inset-bottom));background-color:var(--bg);background-image:var(--canvas);background-attachment:fixed;color:var(--text)}
 header{display:flex;align-items:center;justify-content:space-between;gap:var(--space-3);margin:0 0 var(--space-5)}
 header h1{font-size:var(--page-title);margin:4px 0}header small{font-size:var(--caption);color:var(--muted)}
 .topnav{color:var(--blue);background:var(--panel);border:1px solid var(--line);border-radius:var(--control-radius);min-height:var(--tap);display:flex;align-items:center;padding:10px 12px;white-space:nowrap;text-decoration:none}
 .hero,.card{border:1px solid var(--line);background:var(--panel);border-radius:var(--radius);box-shadow:var(--shadow)}
 .hero{padding:var(--space-4);margin-bottom:var(--space-4)}
 .row{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px;text-align:center}.row div:not(:last-child){border-right:1px solid var(--line)}
 .row strong{display:block;font-size:26px;letter-spacing:-.04em;color:var(--text)}.row small{font-size:var(--caption)}
 .hero p,.provider small,.edit label,.rule,.foot{font-size:var(--caption);color:var(--muted);line-height:1.55}.hero p{margin:14px 0 0}
 .card{overflow:hidden;margin:8px 0}
 summary{display:flex;align-items:center;gap:10px;padding:12px 14px;min-height:var(--row-height);cursor:pointer;list-style:none}summary::-webkit-details-marker{display:none}
 .provider{flex:1;min-width:0;overflow-wrap:anywhere}.provider strong{display:block;font-size:var(--row-title)}.provider small{display:block;margin-top:4px}
 .provider-logo{background:#f4f8fb;border:1px solid var(--line);width:34px;height:34px;flex:0 0 34px;display:grid;place-items:center;border-radius:var(--badge-radius);padding:5px;color:#263744;font-size:12px;font-weight:700}
 .provider-logo img{width:100%;height:100%;object-fit:contain}
 .badge{border-radius:8px;padding:5px 8px;font-size:12px;white-space:nowrap;background:var(--tint);color:var(--muted)}.badge.on{color:var(--green)}
 .chevron{color:var(--muted);font-size:20px;flex:none}details[open]>summary>.chevron{transform:rotate(90deg)}
 .inside{border-top:1px solid var(--line);padding:var(--space-4);overflow-wrap:anywhere}
 .models{display:flex;flex-wrap:wrap;gap:6px;margin:0 0 8px}.model{padding:5px 8px;border-radius:8px;font-size:12px;background:var(--tint);color:var(--muted)}.model.ready{border-left:2px solid var(--green)}.model.off{opacity:.65}
 .edit{margin-top:var(--space-4)}.edit label{font-size:14px}.edit label input:not([type=checkbox]){display:block;margin:7px 0 0;background:var(--tint);border:1px solid var(--line);color:var(--text);font-size:16px;outline-color:var(--blue)}
 .edit .check{display:flex;align-items:center;gap:8px;line-height:1.55;min-height:var(--tap)}.check input{width:22px;height:22px;flex-shrink:0}
 .buttons{display:flex;gap:8px;flex-wrap:wrap}.buttons button{flex:1 1 130px;margin:0;min-height:var(--tap)}
 .secondary,.logout{background:var(--tint);color:var(--blue);border:1px solid var(--line)}.restore{border-top:1px solid var(--line);margin-top:16px;padding-top:12px}.restore button{width:100%}
 .providerLink{margin:16px 0 0;font-size:13px}.foot{padding:12px 0}
 .test-tools{border:1px solid var(--line);border-radius:var(--control-radius);margin-top:16px;padding:0 12px}.test-tools>summary{font-size:14px;font-weight:650;color:var(--blue);padding:10px 0;min-height:var(--tap)}
 .test-tools form{display:grid;grid-template-columns:repeat(auto-fit,minmax(140px,1fr));gap:8px;margin:0 0 12px}.test-tools form :is(label,p){grid-column:1/-1}.test-tools button{font-size:13px;margin:0;overflow-wrap:anywhere}
 select{font:inherit;max-width:100%;color:var(--text);background:var(--tint)}
 .success,.alert{border:1px solid var(--line);background:var(--panel);border-radius:var(--control-radius);padding:12px;color:var(--green)}.alert{color:var(--red)}
 @media(max-width:370px){body{padding-inline:12px}header h1{font-size:24px}summary{padding:10px;gap:7px}.badge{padding:4px;font-size:11px}.row strong{font-size:22px}}
 </style>
 ${tideAdminHeader("API 密钥管理",{hubConfigured:state.hubConfigured===true,version:displayVersion})}
 ${message?'<p class="'+(message==='saved'?'success':'alert')+'">'+esc(message==='saved'?'操作已保存。模型配置已更新。':reasons[message]||'操作未完成，请重试。')+'</p>':''}
 ${state.error==='storage_unavailable'?'<p class="alert">加密存储异常，所有模型已安全停用。请检查 Worker 密钥和数据库。</p>':state.error==='provider_corrupt'?'<p class="alert">部分提供商加密配置损坏，已隔离该提供商；其他已验证配置仍可使用。请为损坏提供商重新录入密钥。</p>':''}
 <section class="hero"><div class="row"><div><strong>${visible.length}</strong><small>当前提供商</small></div><div><strong>${active}/${visible.length}</strong><small>已启用</small></div><div><strong>${models}/${providers.reduce((n,p)=>n+p.models.length,0)}</strong><small>已确认配置</small></div></div><p>每家提供商共享一套 API Key。单个模型启停请返回监控「模型」页。密钥只写不读，网页不会回显；新密钥在服务器端加密保存。每次修改都需要你的访问口令。${state.env?.SOLAR_PAID_ONLY==='true'?'仅使用付费接口，不回退到免费模型。':'免费条件需由所有者核实；未勾选付费授权时不会启用付费模型。'}</p></section>
 ${cards}<p class="foot">MCP 与监控地址保持不变。不要将密钥或口令粘贴至对话、截图或公共仓库。恢复功能仅用于本站，原 Cloudflare Worker Secrets 不会被修改。</p><form method="post" action="/logout"><button class="logout">退出登录</button></form>`;
}
