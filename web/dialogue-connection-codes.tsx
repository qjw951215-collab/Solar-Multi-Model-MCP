import {useEffect,useRef,useState} from "react";
type CodeEntry={id:string;label:string;created_at:number};
type CodeListing={ok:boolean;configured:boolean;can_issue:boolean;secure_origin:boolean;codes:CodeEntry[]};
type IssueResult={ok:boolean;code:string;entry:CodeEntry};
const failureMessages:Record<string,string>={
 invalid_label:"名称须为 1–40 个文字、字母、数字、空格、下划线、点或短横线。",
 invalid_custom_token:"旧版随机密钥格式不再支持，请使用新版连接码。",
 invalid_custom_content:"自定义内容须为 1–128 个可见字符。",
 legacy_custom_token_disabled:"旧连接规则已停用，请生成新版 XT2 连接码。",
 token_unavailable:"该密钥不可用：请不要复用现有或已撤销的密钥，并重新生成随机值。",
 dialogue_not_configured:"管理员访问配置不可用，请检查服务设置。",
 https_origin_required:"请从你自己的公开 HTTPS 控制台打开此功能（Node / Docker 需 HTTPS 代理）。",
 storage_unavailable:"连接码存储暂不可用，请确保已完成数据库迁移。",
 generation_failed:"生成失败，请重新尝试。"
};
async function action<T>(payload:Record<string,unknown>,signal?:AbortSignal):Promise<T>{
 const r=await fetch("/api/dialogue-codes",{method:"POST",credentials:"same-origin",cache:"no-store",headers:{"Content-Type":"application/json"},body:JSON.stringify(payload),signal});
 if(r.status===401||r.status===403)throw Error("请重新登录控制台。");
 const data=await r.json().catch(()=>null);
 if(!r.ok||!data?.ok)throw Error(failureMessages[data?.reason]??"操作未完成，请重新尝试。");
 return data as T;
}
export function DialogueConnectionCodePanel({initialOpen=false}:{initialOpen?:boolean}){
 const [open,setOpen]=useState(initialOpen),[listing,setListing]=useState<CodeListing|null>(null),[busy,setBusy]=useState(false),[notice,setNotice]=useState("");
 const [label,setLabel]=useState(""),[confirmed,setConfirmed]=useState(false),[custom,setCustom]=useState(false),[customContent,setCustomContent]=useState("");
 const [issued,setIssued]=useState<IssueResult|null>(null),[revokeID,setRevokeID]=useState<string|null>(null),pending=useRef(false);
 const request=useRef<AbortController|null>(null);
 const updated=async(signal?:AbortSignal)=>setListing(await action<CodeListing>({action:"list"},signal));
 useEffect(()=>{
  if(!open)return;
  const c=new AbortController();request.current=c;pending.current=true;setBusy(true);setNotice("");
  void updated(c.signal).catch(e=>{if(!c.signal.aborted)setNotice(e instanceof Error?e.message:"暂无法读取连接码。")}).finally(()=>{if(!c.signal.aborted){pending.current=false;setBusy(false)}});
  return()=>{c.abort();request.current?.abort();pending.current=false};
 },[open]);
 const issue=async()=>{
  if(!listing?.can_issue||!listing.secure_origin||!label.trim()||!confirmed||pending.current)return;
  pending.current=true;setBusy(true);setNotice("");setIssued(null);
  const c=new AbortController();request.current=c;
  const payload={action:"issue",label:label.trim(),confirmed:true,...(custom?{custom_content:customContent}:{})};
  setCustomContent("");setConfirmed(false);
  try{
   const result=await action<IssueResult>(payload,c.signal);
   if(c.signal.aborted)return;
   // Store only in current mounted component memory, never URL or local storage.
   setIssued(result);setListing(v=>v?{...v,configured:true,codes:[result.entry,...v.codes]}:v);
   setLabel("");setCustom(false);setNotice("新版 XT2 连接码已生成，仅本次显示，请复制到新版 XT。");
  }catch(e){if(!c.signal.aborted)setNotice(e instanceof Error?e.message:"生成未完成。")}
  finally{if(!c.signal.aborted){pending.current=false;setBusy(false)}}
 };
 const revoke=async(id:string)=>{
  if(pending.current)return;
  pending.current=true;setBusy(true);setNotice("");
  const c=new AbortController();request.current=c;
  try{
   await action({action:"revoke",id},c.signal);
   if(c.signal.aborted)return;
   setListing(v=>v?{...v,codes:v.codes.filter(x=>x.id!==id)}:v);
   setIssued(v=>v?.entry.id===id?null:v);setRevokeID(null);setNotice("已撤销，持有该连接码的设备将无法发起新的对话。");
   try{await updated(c.signal)}catch{/* local list already reflect successful revocation */}
  }catch(e){if(!c.signal.aborted)setNotice(e instanceof Error?e.message:"撤销未完成。")}
  finally{if(!c.signal.aborted){pending.current=false;setBusy(false)}}
 };
 const copy=async()=>{
  if(!issued)return;
  try{await navigator.clipboard.writeText(issued.code);setNotice("已复制；请在 XT 的 MCP 模式粘贴连接码。")}
  catch{setNotice("剪贴板不可用，请手动选中并复制连接码。")}
 };
 const toggle=()=>{
  if(open&&busy)return;
  if(open){setIssued(null);setCustomContent("");setConfirmed(false);setRevokeID(null);setNotice("");setListing(null)}
  setOpen(v=>!v);
 };
 return <section className="xt-code-manager" aria-label="XT 连接码管理">
  <button type="button" aria-expanded={open} className="xt-code-expand" onClick={toggle} disabled={busy}><b>XT 专用连接码</b><span>{open?"收起":"生成与管理 ›"}</span></button>
  {open&&<div className="xt-code-content">
   <p className="page-note">在新版 XT 的 MCP 模式粘贴生成的 XT2 连接码即可，无需分别填写地址和密钥；MCP 模式的 App 与 Siri 分别使用控制台自己的模型设置。生成、读取目录和验证连接不自动调用付费模型，实际对话使用你已授权的模型路线与额度。</p>
   {!listing?<p>{busy?"正在读取连接码…":"读取失败，请收起后重新打开。"}</p>:<>
    {!listing.configured&&listing.can_issue&&<p role="status">XT 尚未启用，生成第一个连接码即可启用接入，不需要另外设置 App 密钥。</p>}
    {!listing.secure_origin&&<p role="status">生成连接码需要自己的公开 HTTPS 控制台域名；Node / Docker 请配置 HTTPS 代理。</p>}
    <label className="dialogue-select">连接名称<input aria-label="XT 连接名称" value={label} onChange={e=>setLabel(e.target.value)} maxLength={40} placeholder="例如：我的 iPhone" autoComplete="off" disabled={busy}/></label>
    <label className="dialogue-fallback"><span><b>自定义连接码内容</b><small>填写你喜欢的文字或数字，系统会加入独立随机密钥并生成安全 XT2 连接码；不是直接把短文字当访问密钥。请勿填写已有密码或密钥。</small></span><input type="checkbox" checked={custom} onChange={e=>{setCustom(e.target.checked);setCustomContent("")}} disabled={busy}/></label>
    {custom&&<label className="dialogue-select">自定义内容<input aria-label="XT 自定义内容" type="password" value={customContent} onChange={e=>setCustomContent(e.target.value)} placeholder="任意文字或数字" maxLength={128} autoComplete="off" spellCheck={false} disabled={busy}/></label>}
    <label className="dialogue-fallback"><span>我确认该连接码可使用我的已授权模型，实际调用可能产生费用。仅交给可信设备，泄露后立即撤销。</span><input type="checkbox" checked={confirmed} onChange={e=>setConfirmed(e.target.checked)} disabled={busy}/></label>
    <button type="button" className="primary-button" disabled={busy||!listing.can_issue||!listing.secure_origin||!label.trim()||!confirmed||(custom&&(!customContent.trim()||/[\p{Cc}\p{Cf}]/u.test(customContent)))} onClick={()=>void issue()}>{busy?"处理中…":"生成 XT 连接码"}</button>
    {issued&&<div className="xt-code-secret">
      <b>仅本次显示 · {issued.entry.label}</b>
      <textarea aria-label="生成的 XT 连接码" value={issued.code} readOnly rows={4} autoComplete="off" spellCheck={false} onFocus={e=>e.target.select()}/>
      <div className="xt-code-actions"><button type="button" onClick={()=>void copy()}>复制连接码</button><button type="button" onClick={()=>setIssued(null)}>已保存，隐藏</button></div>
      <small>连接码等同访问密钥，不要公开分享；页面刷新后不可再次读取。</small>
    </div>}
    <h4>已启用的连接码</h4>
    {listing.codes.length===0?<p>暂无已发行连接码。</p>:<ul className="xt-code-list">{listing.codes.map(row=><li key={row.id}><span><b>{row.label}</b><small>{new Date(row.created_at).toLocaleDateString("zh-CN")} · {row.id.slice(0,8)}</small></span>{revokeID===row.id?<div className="xt-code-actions"><button disabled={busy} type="button" onClick={()=>void revoke(row.id)}>确认撤销</button><button disabled={busy} type="button" onClick={()=>setRevokeID(null)}>取消</button></div>:<button disabled={busy} type="button" onClick={()=>setRevokeID(row.id)}>撤销</button>}</li>)}</ul>}
   </>}
   {notice&&<p role="status">{notice}</p>}
  </div>}
 </section>;
}
