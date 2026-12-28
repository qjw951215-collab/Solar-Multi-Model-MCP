import {hubModels} from '../lib/aihubmix.mjs';
import {tackleModels} from '../lib/tacklekey.mjs';
import {freeSF,paidSF} from '../lib/siliconflow.mjs';
import {brandUri,providerMark} from '../web/brand-marks.mjs';
// No scripts, third-party fonts, trackers, or client-side credential storage.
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
 const renderCard=p=>{
  const detail=p.models.map(m=>'<span class="model '+(m.ready?'ready':'off')+'">'+esc(m.name)+'</span>').join('');
  const mark=brandUri(providerMark(p.id));
  const logo=mark?'<span class="provider-logo"><img alt="" src="'+esc(mark)+'"></span>':'<span class="provider-logo">'+esc(p.label.slice(0,2))+'</span>';
  const status=p.corrupt?'配置损坏':p.models.length===0?(p.configured?'备用密钥':'未配置'):p.enabled?'已启用':p.configured?'已停用':'未配置';
  const nvidia=p.id==='openrouter'?'<label class="check"><input type="checkbox" name="nvidia" value="yes" '+(p.nvidia?'checked':'')+'> 已接受 NVIDIA 免费试用条款；不发送敏感信息</label>':'';
  const account=p.id==='cloudflare'?'<label>Account ID（留空不修改）<input name="account" type="text" autocomplete="off" maxlength="32" placeholder="32 位 Cloudflare Account ID"></label>':'';
  const restore=p.managed?'<div class="restore"><label class="check"><input type="checkbox" name="restore" value="yes"> 确认恢复原部署密钥和原启用状态</label><button name="action" value="restore" class="secondary" formnovalidate>恢复原部署配置</button></div>':'';
  const paid=p.id==='siliconflow'?'<label class="check"><input type="checkbox" name="paid" value="yes" '+(p.paid?'checked':'')+'> 启用 9 条按量付费线路。开启硅基流动优先时，自动选模、同款请求、交叉验证和 Siri 都可能产生费用。' + paidNote + '按标准价预留，实际扣费以硅基流动账单为准。</label>':'';
  const probes=p.id==='siliconflow'&&p.enabled?'<details class="test-tools"><summary>模型连通性测试</summary><form method="post" action="/setup/sf-test"><p>每次仅发送一条测试，使用付费线路会产生费用。</p><label>测试长度 <select name="test_mode"><option value="short">8 Token（快速连通性）</option><option value="normal">128 Token（正常问答对照）</option></select></label>'+[...Object.keys(freeSF),...(p.paid?Object.keys(paidSF):[])].map(id=>'<button name="model" value="'+id+'">测试 '+id+'</button>').join(' ')+'</form></details>':'';
  const agg=p.id==='tacklekey'?{label:'TackleKey',models:tackleModels,path:'/setup/tackle-test'}:p.id==='aihubmix'?{label:'AIHubMix',models:hubModels,path:'/setup/aihub-test'}:null;
  const hubProbes=agg&&p.enabled?'<details class="test-tools" open><summary>'+agg.label+' 同型号测试与迁移</summary><form method="post" action="'+agg.path+'"><p>每款发送一次 128 Token 上限短问题，付费型号可能扣费。成功后迁移相同型号，失败保留原接口。已验证 '+(p.verified?.length??0)+'/'+Object.keys(agg.models).length+'</p>'+Object.keys(agg.models).reduce((groups,id,i)=>{if(i%3===0)groups.push([]);groups.at(-1).push(id);return groups},[]).map((ids,i)=>'<button name="models" value="'+esc(ids.join(','))+'">测试第 '+(i+1)+' 组 · '+ids.map(id=>esc(agg.models[id])).join(' / ')+'</button>').join('')+'</form></details>':'';
  const form=editable?'<form method="post" action="/setup/save" autocomplete="off" class="edit"><input type="hidden" name="provider" value="'+esc(p.id)+'">'+
    '<label>新 API Key（留空保留当前密钥）<input name="key" type="password" autocomplete="new-password" spellcheck="false" autocapitalize="none" maxlength="512" placeholder="只填写新密钥"></label>'+account+
    '<p class="rule">'+esc(p.rule)+'</p><label class="check"><input type="checkbox" name="confirmed" value="yes"> 我已核实上述授权及计费条件</label>'+nvidia+paid+
    '<label>重新验证访问口令<input name="token" type="password" autocomplete="current-password" minlength="32" required placeholder="输入独立站访问口令"></label>'+
    '<div class="buttons"><button name="action" value="save">保存并启用</button><button class="secondary" name="action" value="disable">停用提供商</button></div>'+restore+'</form>':
    '<p class="rule">管理员尚未启用网页加密存储，现有密钥无法在这里修改。</p>';
  return '<details class="card"><summary>'+logo+'<span class="provider"><strong>'+esc(p.label)+'</strong><small>'+p.models.length+' 款模型 · '+esc(p.source)+'</small></span><span class="badge '+(p.enabled?'on':'off')+'">'+status+'</span><span class="chevron">›</span></summary><div class="inside"><div class="models">'+detail+'</div><small>这里只显示提供商配置；实际路由是否启用、是否冷却，请在监控的「模型」页查看。</small>'+form+probes+hubProbes+'<p class="providerLink"><a href="'+esc(p.url)+'" rel="noreferrer" target="_blank">前往官方密钥管理 ↗</a></p></div></details>';
 };
 const migrated=providers.some(p=>['aihubmix','tacklekey'].includes(p.id)&&p.verified?.length);
 const visible=providers.filter(p=>!migrated||['aihubmix','tacklekey'].includes(p.id)||p.models.length>0);
 const archived=providers.filter(p=>!visible.includes(p));
 const cards=visible.map(renderCard).join('')+(archived.length?'<details class="card"><summary>已归档重复供应商（'+archived.length+'）</summary><div class="inside">'+archived.map(renderCard).join('')+'</div></details>':'');
 const active=providers.filter(p=>p.enabled).length;
 const models=providers.reduce((n,p)=>n+p.models.filter(m=>m.ready).length,0);
 return `<style>
 body{max-width:700px;margin:0 auto;padding:22px 16px 40px;background:#08111f;color:#ecf5ff}
 header{display:flex;align-items:center;justify-content:space-between;gap:12px;margin:8px 0 22px}
 h1{font-size:26px;letter-spacing:-.7px;margin:3px 0}h2{font-size:18px}h1+small{color:#9fb5cd}
 .topnav{color:#9acbff;text-decoration:none;font-size:14px;padding:11px;border:1px solid #29425e;border-radius:12px;white-space:nowrap}
 .hero{border:1px solid #2a4360;background:#111f33;border-radius:17px;padding:17px;margin-bottom:18px}
 .row{display:grid;grid-template-columns:repeat(3,1fr);gap:8px}.row div{border-right:1px solid #29425e}.row div:last-child{border:none}
 .row strong{font-size:22px;display:block;color:#d6edff}.row small{font-size:12px}
 .hero p{font-size:13px;margin:14px 0 0;color:#b4c5d7;line-height:1.6}.alert{background:#3d311b;border:1px solid #96734d;padding:12px;border-radius:10px}
 .success{background:#133627;border:1px solid #34795b;padding:12px;border-radius:10px;color:#b4f7d8}
 .card{border:1px solid #29425e;background:#111e30;border-radius:15px;overflow:hidden;margin:10px 0}
 summary{display:flex;align-items:center;gap:12px;padding:15px;cursor:pointer;list-style:none}summary::-webkit-details-marker{display:none}.provider{flex:1}.provider strong{display:block;font-size:17px}.provider small{display:block;color:#9cb1ca;font-size:12px;margin-top:4px}
 .badge{border-radius:8px;padding:6px 10px;font-size:12px;white-space:nowrap}.badge.on{background:#143c32;color:#a3edd1}.badge.off{background:#303d50;color:#d3dfec}.chevron{color:#a8c3dd;font-size:23px}details[open] .chevron{transform:rotate(90deg)}
 .inside{border-top:1px solid #29425e;padding:15px}.models{display:flex;flex-wrap:wrap;gap:6px;margin:0 0 8px}.model{padding:5px 8px;border-radius:7px;font-size:12px;background:#20344b;color:#b8cfe8}.model.ready{border-left:2px solid #55cda3}.model.off{opacity:.65}
 .edit{margin-top:17px}.edit label{font-size:14px;color:#bfd0e4}.edit label input:not([type=checkbox]){display:block;margin:7px 0 0;background:#0b1728;border:1px solid #38536e;color:#f7fbff;font-size:16px;outline-color:#80c7ff}
 .edit .check{display:flex;align-items:flex-start;gap:8px;line-height:1.55}.check input{margin-top:4px;width:17px;height:17px;flex-shrink:0}.rule{font-size:13px;color:#a9bfd7;line-height:1.55}
 .buttons{display:flex;gap:8px}.buttons button{flex:1;margin:0;min-height:44px}.secondary{background:#203349;color:#b9d9f4;border-color:#38526c}.restore{border-top:1px dashed #38526c;margin-top:16px;padding-top:12px}.restore button{width:100%}
 .providerLink{margin:16px 0 0;font-size:13px}.foot{font-size:13px;color:#96afcb;padding:12px 0}.logout{background:transparent;color:#9db8d7;border-color:#34516e}
 @media(prefers-color-scheme:light){body{background:#f2f5fa;color:#172638}.topnav,a{color:#205e9c}.hero,.card{background:#fff;border-color:#dce5ee}.row div,.inside{border-color:#e7edf3}.row strong,h1+small{color:#172638}.hero p,.provider small,.edit label,.rule,.foot{color:#526579}.model{background:#e8eef6;color:#263d56}.edit label input:not([type=checkbox]){background:#f4f7fb;color:#172638;border-color:#bbcbdc}.secondary,.logout{background:#e8eef6;color:#205e9c;border-color:#c5d2e0}.chevron{color:#526579}.badge.off{background:#e3eaf2;color:#526579}}
 @media(max-width:370px){body{padding:14px 10px}h1{font-size:22px}summary{padding:12px;gap:6px}.provider strong{font-size:15px}}
 *{box-sizing:border-box}body{font-family:-apple-system,system-ui,sans-serif;padding-bottom:max(32px,env(safe-area-inset-bottom))}
 .provider{min-width:0;overflow-wrap:anywhere}.inside{overflow-wrap:anywhere}.buttons{flex-wrap:wrap}.buttons button{flex-basis:130px}
 .inside form[action="/setup/sf-test"]{display:grid;grid-template-columns:repeat(auto-fit,minmax(140px,1fr));gap:8px;margin-top:20px}
 form[action="/setup/sf-test"] :is(label,p){grid-column:1/-1}form[action="/setup/sf-test"] button{font-size:13px;margin:0;overflow-wrap:anywhere;min-height:44px}
 select{font:inherit;max-width:100%}summary{min-height:62px}.hero p{line-height:1.5}
 /* Focus native appearance; credentials and POST behavior are unchanged. */
 :root{color-scheme:light dark;--page:#f3f5f9;--card:#fff;--ink:#151c2c;--muted:#58657b;--border:#e1e6ee;--fill:#edf1f7;--accent:#0964d8;--green:#168058;--danger:#b82e43}
 @media(prefers-color-scheme:dark){:root{--page:#0b0d12;--card:#1a1e27;--ink:#f3f5fa;--muted:#a9b4c6;--border:#303745;--fill:#252d3a;--accent:#70aaff;--green:#64d5a3;--danger:#ff8a9b}}
 body{max-width:860px;background:var(--page);color:var(--ink);padding: max(20px,env(safe-area-inset-top)) 16px max(32px,env(safe-area-inset-bottom));margin:0 auto}
 header{margin:0 0 20px;align-items:flex-start}header h1{font-size:30px}header small{font-size:12px;color:var(--muted)}
 .topnav,a{color:var(--accent)}.topnav{background:var(--card);border-color:var(--border);border-radius:12px;min-height:44px;display:flex;align-items:center}
 .hero,.card{background:var(--card);border-color:var(--border);border-radius:18px}.row div,.inside{border-color:var(--border)}
 .row strong{color:var(--ink);font-size:28px;letter-spacing:-.04em}.row small,.hero p,.provider small,.edit label,.rule,.foot{color:var(--muted)}
 .provider-logo{background:#f4f8fb;border:1px solid #d4dce8;width:42px;height:42px;flex:0 0 42px;display:grid;place-items:center;border-radius:11px;padding:7px;color:#263744;font-size:12px;font-weight:700}
 .provider-logo img{width:100%;height:100%;object-fit:contain}
 .badge.on{color:var(--green);background:var(--fill)}.badge.off,.model{background:var(--fill);color:var(--muted)}.chevron{color:var(--muted)}
 .edit label input:not([type=checkbox]),input:not([type=checkbox]),select{color:var(--ink);background:var(--fill);border:1px solid var(--border);border-radius:12px;min-height:44px}
 input[type=checkbox]{accent-color:var(--accent)}.edit .check{min-height:44px;align-items:center}.check input{width:22px;height:22px}
 button{border:0;background:#0964d8;color:white;min-height:44px;border-radius:12px;font-weight:650}
 .secondary,.logout{background:var(--fill);color:var(--accent);border:1px solid var(--border)}.restore{border-top-color:var(--border)}
 .test-tools{border:1px solid var(--border);border-radius:12px;margin-top:16px;padding:0 12px}.test-tools>summary{font-size:15px;font-weight:650;color:var(--accent);padding:10px 0}
 .success,.alert{background:var(--card);border-color:var(--border);color:var(--green)}.alert{color:var(--danger)}
 @media(max-width:370px){header h1{font-size:24px}.provider-logo{width:34px;height:34px;flex-basis:34px}.badge{padding:5px;font-size:11px}.row strong{font-size:22px}}
 </style>
 <header><div><small>SOLAR MCP · 私人管理</small><h1>API 密钥管理</h1></div><a class="topnav" href="/monitor">返回监控</a></header>
 ${message?'<p class="'+(message==='saved'?'success':'alert')+'">'+esc(message==='saved'?'操作已保存。模型配置已更新。':reasons[message]||'操作未完成，请重试。')+'</p>':''}
 ${state.error==='storage_unavailable'?'<p class="alert">加密存储异常，所有模型已安全停用。请检查 Worker 密钥和数据库。</p>':state.error==='provider_corrupt'?'<p class="alert">部分提供商加密配置损坏，已隔离该提供商；其他已验证配置仍可使用。请为损坏提供商重新录入密钥。</p>':''}
 <section class="hero"><div class="row"><div><strong>${visible.length}</strong><small>当前提供商</small></div><div><strong>${active}/${visible.length}</strong><small>已启用</small></div><div><strong>${models}/${providers.reduce((n,p)=>n+p.models.length,0)}</strong><small>已确认配置</small></div></div><p>每家提供商共享一套 API Key。单个模型启停请返回监控「模型」页。密钥只写不读，网页不会回显；新密钥在服务器端加密保存。每次修改都需要你的访问口令。免费条件需由所有者核实；未勾选付费授权时不会启用付费模型。</p></section>
 ${cards}<p class="foot">MCP 与监控地址保持不变。不要将密钥或口令粘贴至对话、截图或公共仓库。恢复功能仅用于本站，原 Cloudflare Worker Secrets 不会被修改。</p><form method="post" action="/logout"><button class="logout">退出登录</button></form>`;
}
