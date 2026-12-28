import type {ReactNode} from "react";
// All dashboard pages use these primitives; no independent card styles or themes.
export function PageHeading({title,description,action}:{title:string;description:string;action?:ReactNode}){
 return <header className="section-head ds-page-heading"><div><h2>{title}</h2><p>{description}</p></div>{action}</header>;
}
export function SectionHeading({title,action}:{title:ReactNode;action?:ReactNode}){
 return <div className="ds-section-heading"><h3>{title}</h3>{action}</div>;
}
export function Surface({children,className="",label}:{children:ReactNode;className?:string;label?:string}){
 return <div className={"surface ds-surface "+className} aria-label={label}>{children}</div>;
}
export function SectionGroup({title,action,children,className=""}:{title:ReactNode;action?:ReactNode;children:ReactNode;className?:string}){
 return <section className={"ds-section-group "+className}><SectionHeading title={title} action={action}/>{children}</section>;
}
export function Status({children,tone="neutral"}:{children:ReactNode;tone?:"neutral"|"success"|"warning"|"error"}){
 return <span className={"ds-status ds-"+tone}>{children}</span>;
}
export function RowValue({value,caption,tone="neutral"}:{value:ReactNode;caption?:ReactNode;tone?:"neutral"|"success"|"warning"|"error"}){
 return <span className="ds-row-value"><strong>{value}</strong>{caption!=null&&<Status tone={tone}>{caption}</Status>}</span>;
}
export function SearchField({value,onChange,placeholder,label}:{value:string;onChange:(v:string)=>void;placeholder:string;label:string}){
 return <label className="ds-search"><svg aria-hidden="true" width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"><circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 5 5"/></svg><input type="search" aria-label={label} placeholder={placeholder} value={value} onChange={e=>onChange(e.target.value)}/></label>;
}
