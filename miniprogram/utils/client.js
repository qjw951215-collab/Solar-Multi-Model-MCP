const config=require('../config');
const TOKEN_KEY='solaros_read_session_v1';
const re=/^solar-view-[a-f0-9]{64}$/;
function resolveOrigin(){
 const origin=String(config.origin||'').replace(/\/$/,'');
 if(!/^https:\/\/[a-z0-9.-]+(?::443)?$/i.test(origin))throw new Error('尚未配置合法的 SolarOS HTTPS 域名');
 return origin;
}
function stored(){try{const t=wx.getStorageSync(TOKEN_KEY);return typeof t==='string'&&re.test(t)?t:''}catch{return ''}}
function save(t){if(!re.test(t))throw new Error('授权响应无效');wx.setStorageSync(TOKEN_KEY,t);}
function clear(){wx.removeStorageSync(TOKEN_KEY)}
function request(path,method='GET',data,token=stored()){
 return new Promise((resolve,reject)=>{
  let url;try{url=resolveOrigin()+'/api/miniapp/'+path}catch(e){reject(e);return}
  const header={'Content-Type':'application/json'};
  if(token)header.Authorization='Bearer '+token;
  wx.request({url,method,data,header,timeout:15000,success(r){
   if(r.statusCode===401){const e=new Error('授权无效或已过期');e.status=401;reject(e);return}
   if(r.statusCode<200||r.statusCode>=300||!r.data||typeof r.data!=='object'){reject(new Error('暂时无法读取 SolarOS'));return}
   resolve(r.data);
  },fail(){reject(new Error('网络连接失败，请稍后刷新'))}});
 });
}
module.exports={stored,save,clear,request,resolveOrigin,TOKEN_KEY};
