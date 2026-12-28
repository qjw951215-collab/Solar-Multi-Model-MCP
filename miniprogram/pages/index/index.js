const api=require('../../utils/client'),v=require('../../utils/view');
const nav=[{id:'overview',label:'概览',icon:'⌂'},{id:'models',label:'模型',icon:'▦'},{id:'siri',label:'Siri',icon:'∿'},{id:'quota',label:'额度',icon:'▤'},{id:'history',label:'记录',icon:'◷'}];
const EMPTY={models:[],enabled:[],ready:[],events:[],today:{},failure:{},siri:{mode:'auto',reviewers:[]},sf:null};
Page({
 data:{nav,tab:'overview',auth:false,loading:false,error:'',code:'',theme:'light',overview:EMPTY,rows:[],paid:[],free:[],history:[],query:'',filtered:[],nowLabel:'',expanded:'',expiresLabel:''},
 onLoad(){this.setTheme();this.themeListener=e=>this.setTheme(e.theme);if(wx.onThemeChange)wx.onThemeChange(this.themeListener);},
 onShow(){this.visible=true;this.setTheme();if(api.stored()){this.setData({auth:true});this.refresh();}else this.setData({auth:false});this.startClock()},
 onHide(){this.visible=false;this.stopClock()},
 onUnload(){this.visible=false;this.stopClock();if(wx.offThemeChange&&this.themeListener)wx.offThemeChange(this.themeListener)},
 setTheme(theme){if(!theme){try{theme=(wx.getAppBaseInfo?wx.getAppBaseInfo():wx.getSystemInfoSync()).theme}catch{}}theme=theme==='dark'?'dark':'light';this.setData({theme});wx.setNavigationBarColor({frontColor:theme==='dark'?'#ffffff':'#000000',backgroundColor:theme==='dark'?'#0d1016':'#f4f6f9'});},
 startClock(){this.stopClock();this.interval=setInterval(()=>{if(!this.visible||!this.data.auth)return;this.tick();const now=Date.now();if(this.data.tab==='quota'){if(now-(this.lastQuotaAttempt||0)>120000)this.refresh()}else if(this.data.tab==='history'){if(now-(this.historyAt||0)>45000&&!this.data.error)this.refresh()}else if(now-(this.overviewAt||0)>45000&&!this.data.error)this.refresh();},1000)},
 stopClock(){if(this.interval){clearInterval(this.interval);this.interval=null}},
 tick(){if(this.data.tab!=='quota'||!this.data.expanded||!this.quotaTime)return;const now=this.quotaTime.server+Math.max(0,Date.now()-this.quotaTime.received);const row=this.data.rows.find(q=>q.id===this.data.expanded);if(!row||!row.resetPlan)return;const timer=v.countdown(row.resetPlan.nextAt-now);if(timer!==row.timer){this.updateRows(this.data.rows.map(q=>q.id===row.id?{...q,timer}:q));}if(row.resetPlan.nextAt<=now&&Date.now()-(this.lastQuotaAttempt||0)>30000)this.refresh(true);},
 input(e){this.setData({code:e.detail.value})},
 async pair(){if(this.data.loading)return;const code=this.data.code.trim().toLowerCase();if(!/^[a-f0-9]{48}$/.test(code)){this.setData({error:'请粘贴完整的一次性配对码'});return}this.setData({loading:true,error:''});try{const res=await api.request('pair','POST',{code},'');api.save(res.token);this.setData({auth:true,code:'',loading:false,expiresLabel:v.beijing(res.expiresAt)});await this.refresh(true);}catch(e){this.setData({error:e.status===401?'配对码已失效，请重新生成':e.message,loading:false})}},
 copyLink(){try{wx.setClipboardData({data:api.resolveOrigin()+'/miniapp/link'})}catch(e){this.setData({error:e.message})}},
 async select(e){const tab=e.currentTarget.dataset.id;if(tab===this.data.tab)return;this.setData({tab,query:'',expanded:'',error:''});this.updateRows(this.data.rows);this.filter();if(this.data.auth)await this.refresh();},
 updateRows(rows){const exp=this.data.expanded;rows=rows.map(q=>({...q,open:q.id===exp}));this.setData({rows,paid:rows.filter(q=>q.billingMode==='paid'),free:rows.filter(q=>q.billingMode!=='paid')})},
 toggleQuota(e){const id=e.currentTarget.dataset.id;this.setData({expanded:this.data.expanded===id?'':id});this.updateRows(this.data.rows);this.tick()},
 copyOfficial(e){const url=e.currentTarget.dataset.url;if(typeof url==='string'&&/^https:\/\//.test(url))wx.setClipboardData({data:url})},
 search(e){this.setData({query:e.detail.value});this.filter()},
 filter(){const q=this.data.query.trim().toLowerCase();const items=this.data.overview.models.filter(x=>[x.label,x.model,x.provider,x.displayState].join(' ').toLowerCase().includes(q));this.setData({filtered:items})},
 expire(){api.clear();this.overviewAt=0;this.quotaTime=null;this.historyAt=0;this.setData({auth:false,overview:EMPTY,rows:[],paid:[],free:[],history:[],filtered:[],code:'',error:'会话已失效，请重新配对'})},
 async refresh(force=false){
  if(this.busy||!api.stored()||!this.visible)return;this.busy=true;const tab=this.data.tab;this.setData({loading:true,error:''});
  try{
   if(tab==='quota'){
    if(force||!this.quotaTime||Date.now()-this.quotaTime.received>=120000){this.lastQuotaAttempt=Date.now();const r=await api.request('quotas');this.quotaTime={server:r.serverTime,received:Date.now()};this.updateRows(v.quotaRows(r));this.setData({expiresLabel:v.beijing(r.sessionExpiresAt),nowLabel:v.beijing(r.serverTime)})}
   }else if(tab==='history'){
    if(force||!this.historyAt||Date.now()-this.historyAt>45000){const r=await api.request('history');this.historyAt=Date.now();this.setData({history:(r.events||[]).map(v.eventView),expiresLabel:v.beijing(r.sessionExpiresAt),nowLabel:v.beijing(r.serverTime)})}
   }else if(force||!this.overviewAt||Date.now()-this.overviewAt>45000){
    const r=await api.request('overview');this.overviewAt=Date.now();this.setData({overview:v.overviewView(r),expiresLabel:v.beijing(r.sessionExpiresAt),nowLabel:v.beijing(r.serverTime)});this.filter();
   }
  }catch(e){if(e.status===401)this.expire();else this.setData({error:e.message+'；如有旧数据，将保留上次读取。'})}
  finally{this.busy=false;this.setData({loading:false});if(wx.stopPullDownRefresh)wx.stopPullDownRefresh();if(this.visible&&this.data.auth&&this.data.tab!==tab)this.refresh();}
 },
 manual(){this.refresh(true)},
 onPullDownRefresh(){this.refresh(true)},
 async logout(){if(!this.data.auth)return;try{await api.request('logout','POST',{});this.expire();this.setData({error:''})}catch(e){if(e.status===401){this.expire();this.setData({error:''})}else this.setData({error:'无法确认服务器已撤销授权，请联网后重试。'})}},
});
