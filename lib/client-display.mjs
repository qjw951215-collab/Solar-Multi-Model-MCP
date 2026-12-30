// Cosmetic metadata only. Never use a reported client name as authentication.
// Store/expose a fixed family code, not raw client names, IPs, IDs or user agents.
export const clientLabels=Object.freeze({solar:"Solar",dialogue:"Solar Dialogue",chatgpt:"GPT",claude:"Claude",gemini:"Gemini",doubao:"豆包",deepseek:"DeepSeek",cursor:"Cursor",copilot:"Copilot",cherry:"Cherry",other:"Solar",multi:"多客户端"});
export function clientFamily(name){
 const n=typeof name==="string"?name.slice(0,160).toLowerCase():"";
 if(/\b(?:chatgpt|openai|codex)\b/.test(n))return "chatgpt";
 if(/\b(?:claude|anthropic)\b/.test(n))return "claude";
 if(/\b(?:gemini|antigravity)\b/.test(n))return "gemini";
 if(/\b(?:doubao|coze)\b|豆包/.test(n))return "doubao";
 if(/\bdeepseek\b/.test(n))return "deepseek";
 if(/\bcursor\b/.test(n))return "cursor";
 if(/\b(?:copilot|vscode|vs code)\b/.test(n))return "copilot";
 if(/\bcherry[ -]?studio\b/.test(n))return "cherry";
 if(/\bsolar[ -]?mcp\b/.test(n))return "solar";
 return "other";
}
export function safeClientFamily(value){return typeof value==="string"&&Object.hasOwn(clientLabels,value)&&value!=="multi"?value:"other"}
export function displayClient(active=[],recent=null,last=null,manual="auto"){
 if(manual!=="auto")return {family:safeClientFamily(manual),source:"manual"};
 const families=[...new Set(active.map(safeClientFamily))];
 if(families.length>1)return {family:"multi",source:"active"};
 if(families.length)return {family:families[0],source:"active"};
 if(recent)return {family:safeClientFamily(recent),source:"recent"};
 if(last)return {family:safeClientFamily(last),source:"last"};
 return {family:"solar",source:"default"};
}
