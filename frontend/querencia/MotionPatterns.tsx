"use client";
import {useEffect,useId,useRef,useState} from "react";
import type {CSSProperties,KeyboardEvent,ReactNode} from "react";
import {AnimatePresence,LayoutGroup,motion,useReducedMotion} from "motion/react";
import "./motion-patterns.css";

export type PatternTheme = CSSProperties & {
 "--mp-surface"?:string; "--mp-ink"?:string; "--mp-muted"?:string;
 "--mp-border"?:string; "--mp-accent"?:string; "--mp-on-accent"?:string;
 "--mp-radius"?:string; "--mp-success"?:string; "--mp-warning"?:string; "--mp-error"?:string;
};
type Styled={className?:string;style?:PatternTheme};
const clamp=(n:number,min=0,max=1)=>Math.min(max,Math.max(min,n));
const spring={type:"spring" as const,stiffness:420,damping:33,mass:.75};
const calm={duration:.16,ease:"easeOut" as const};
const cx=(base:string,extra?:string)=>base+(extra?" "+extra:"");
function Glyph({name,size=16}:{name:"plus"|"search"|"check"|"close"|"chevron"|"arrow"|"clock";size?:number}){
 const paths={plus:"M12 5v14M5 12h14",search:"M16 16l5 5M10.5 18a7.5 7.5 0 1 0 0-15 7.5 7.5 0 0 0 0 15",check:"m5 12 4 4L19 6",close:"m6 6 12 12M18 6 6 18",chevron:"m8 10 4 4 4-4",arrow:"M5 12h14m-6-6 6 6-6 6",clock:"M12 7v5l3 2M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20"};
 return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={paths[name]}/></svg>
}

export type MenuAction={id:string;label:string;description?:string;icon?:ReactNode;disabled?:boolean};
export type LiquidMenuProps=Styled&{label:string;icon?:ReactNode;items:readonly MenuAction[];onSelect:(id:string)=>void;align?:"start"|"center"|"end";disabled?:boolean};
/** A spring-open action menu, independent of application navigation or backend. */
export function LiquidMenu({label,icon,items,onSelect,align="end",disabled,className,style}:LiquidMenuProps){
 const id=useId(),reduce=useReducedMotion(),root=useRef<HTMLDivElement>(null),trigger=useRef<HTMLButtonElement>(null),list=useRef<HTMLDivElement>(null),[open,setOpen]=useState(false),[focusIndex,setFocusIndex]=useState(0);
 const usable=items.filter(i=>!i.disabled);
 const close=(restore=false)=>{setOpen(false);if(restore)trigger.current?.focus()};
 useEffect(()=>{if(!open)return;const pointer=(e:PointerEvent)=>{if(!root.current?.contains(e.target as Node))close()};document.addEventListener("pointerdown",pointer);return()=>document.removeEventListener("pointerdown",pointer)},[open]);
 useEffect(()=>{if(open)list.current?.querySelectorAll<HTMLButtonElement>('[role="menuitem"]:not(:disabled)')[focusIndex]?.focus()},[open,focusIndex]);
 function show(last=false){setFocusIndex(last?Math.max(0,usable.length-1):0);setOpen(true)}
 function keys(e:KeyboardEvent){if(e.key==="Escape"){e.preventDefault();e.stopPropagation();close(true)}else if(e.key==="Tab"){setOpen(false)}else if(["ArrowDown","ArrowUp","Home","End"].includes(e.key)){e.preventDefault();setFocusIndex(i=>e.key==="Home"?0:e.key==="End"?Math.max(0,usable.length-1):usable.length?(i+(e.key==="ArrowDown"?1:-1)+usable.length)%usable.length:0)}else if(e.key.length===1&&!e.ctrlKey&&!e.metaKey){const next=usable.findIndex(i=>i.label.toLowerCase().startsWith(e.key.toLowerCase()));if(next>=0){e.preventDefault();setFocusIndex(next)}}}
 const filterId="goo-"+id.replace(/[^a-zA-Z0-9_-]/g,"");
 return <div ref={root} className={cx("mp mp-liquid",className)} style={style} data-align={align} onBlur={e=>{if(e.relatedTarget&&!root.current?.contains(e.relatedTarget as Node))close()}}>
  <motion.button ref={trigger} type="button" className="mp-trigger" disabled={disabled||!usable.length} aria-haspopup="menu" aria-expanded={open} aria-controls={id} whileTap={reduce?undefined:{scale:.96}} onClick={()=>open?close():show()} onKeyDown={e=>{if(e.key==="ArrowDown"||e.key==="ArrowUp"){e.preventDefault();show(e.key==="ArrowUp")}else if(e.key==="Escape")close(true)}}>
   <motion.span className="mp-trigger-icon" animate={{rotate:reduce?0:open?45:0}} transition={reduce?calm:spring}>{icon??<Glyph name="plus"/>}</motion.span>{label}
  </motion.button>
  <AnimatePresence initial={false}>{open&&<motion.div key="menu" className="mp-liquid-pop" initial={reduce?{opacity:0}:{opacity:0,scaleX:.32,scaleY:.08,y:-16}} animate={{opacity:1,scaleX:1,scaleY:1,y:0}} exit={reduce?{opacity:0}:{opacity:0,scaleX:.4,scaleY:.12,y:-12}} transition={reduce?calm:spring}>
   <svg className="mp-liquid-bridge" viewBox="0 0 90 45" aria-hidden="true"><defs><filter id={filterId} x="-40%" y="-60%" width="180%" height="220%"><feGaussianBlur in="SourceGraphic" stdDeviation="5"/><feColorMatrix type="matrix" values="1 0 0 0 0 0 1 0 0 0 0 0 1 0 0 0 0 0 18 -8"/></filter></defs><g filter={"url(#"+filterId+")"} fill="currentColor"><rect x="22" width="50" height="20" rx="10"/><rect x="12" y="15" width="70" height="29" rx="12"/><rect x="35" y="8" width="24" height="30" rx="10"/></g></svg>
   <div ref={list} id={id} className="mp-liquid-list" role="menu" aria-label={label} onKeyDown={keys}>
    {items.map((item,i)=><motion.button type="button" role="menuitem" key={item.id} disabled={item.disabled} tabIndex={-1} initial={reduce?false:{opacity:0,y:-7}} animate={{opacity:1,y:0}} transition={reduce?calm:{...spring,delay:i*.035}} onFocus={()=>{const n=usable.findIndex(x=>x.id===item.id);if(n>=0)setFocusIndex(n)}} onClick={()=>{onSelect(item.id);close(true)}}>{item.icon&&<span className="mp-item-icon">{item.icon}</span>}<span className="mp-item-label">{item.label}{item.description&&<small>{item.description}</small>}</span><Glyph name="arrow" size={14}/></motion.button>)}
   </div>
  </motion.div>}</AnimatePresence>
 </div>
}

export type IslandActivity={id:string;title:string;detail?:string;progress?:number;status?:"pending"|"success"|"error";icon?:ReactNode};
export type ActivityIslandProps=Styled&{activities:readonly IslandActivity[];onDismiss?:(id:string)=>void;onSelect?:(id:string)=>void;label?:string;emptyLabel?:string;closeOnOutside?:boolean};
/** Container-local, expandable activity indicator. The caller owns every event. */
export function ActivityIsland({activities,onDismiss,onSelect,label="Activity",emptyLabel="No activity",closeOnOutside=true,className,style}:ActivityIslandProps){
 const reduce=useReducedMotion(),uid=useId(),[open,setOpen]=useState(false),trigger=useRef<HTMLButtonElement>(null),root=useRef<HTMLDivElement>(null);
 const current=activities.find(a=>a.status!=="success"&&a.status!=="error")??activities[0];
 const expanded=open&&!!current;
 useEffect(()=>{if(!activities.length)setOpen(false)},[activities.length]);
 useEffect(()=>{if(!expanded||!closeOnOutside)return;const f=(e:PointerEvent)=>{if(!root.current?.contains(e.target as Node))setOpen(false)};document.addEventListener("pointerdown",f);return()=>document.removeEventListener("pointerdown",f)},[expanded,closeOnOutside]);
 const statusIcon=(a:IslandActivity)=>a.icon??<span className="mp-island-status" data-status={a.status??"pending"}>{a.status==="success"?<Glyph name="check" size={14}/>:a.status==="error"?<Glyph name="close" size={14}/>:<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" opacity=".18" strokeWidth="2.5"/><circle cx="12" cy="12" r="9" pathLength="100" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeDasharray={clamp(a.progress??.12)*100+" 100"} transform="rotate(-90 12 12)"/></svg>}</span>;
 return <div ref={root} className={cx("mp mp-island-host",className)} style={style} onKeyDown={e=>{if(e.key==="Escape"){setOpen(false);trigger.current?.focus()}}}>
  <motion.div layout={reduce?false:true} className="mp-island" data-expanded={expanded} transition={reduce?calm:spring}>
   <button ref={trigger} type="button" className="mp-island-toggle" aria-label={label} aria-expanded={expanded} aria-controls={uid} disabled={!current} onClick={()=>setOpen(v=>!v)}>
    {current?statusIcon(current):<Glyph name="clock" size={18}/>}
    <AnimatePresence mode="popLayout" initial={false}><motion.span key={current?.id??"empty"} className="mp-island-copy" initial={{opacity:0}} animate={{opacity:1}} exit={{opacity:0}} transition={calm}><b>{expanded?label:current?.title??emptyLabel}</b>{!expanded&&current?.detail&&<small>{current.detail}</small>}</motion.span></AnimatePresence>
    {current&&<span className="mp-island-count">{activities.length>1?activities.length:<Glyph name="chevron" size={14}/>}</span>}
   </button>
   <AnimatePresence initial={false}>{expanded&&<motion.div id={uid} className="mp-island-detail" initial={{height:0,opacity:0}} animate={{height:"auto",opacity:1}} exit={{height:0,opacity:0}} transition={reduce?{duration:0}:spring}>
    {activities.map(a=><div key={a.id} className="mp-island-row" data-status={a.status??"pending"}>{statusIcon(a)}<div className="mp-island-copy">{onSelect?<button className="mp-inline-action" onClick={()=>onSelect(a.id)}>{a.title}</button>:<b>{a.title}</b>}{a.detail&&<small>{a.detail}</small>}{a.progress!==undefined&&a.status!=="error"&&<div className="mp-progress" role="progressbar" aria-label={a.title+" progress"} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(clamp(a.progress)*100)}><span style={{width:clamp(a.progress)*100+"%"}}/></div>}</div>{onDismiss&&<button type="button" className="mp-icon-button" aria-label={"Dismiss "+a.title} onClick={()=>onDismiss(a.id)}><Glyph name="close" size={14}/></button>}</div>)}
   </motion.div>}</AnimatePresence>
  </motion.div>
 </div>
}

export type RollingNumberProps=Styled&{value:number;format?:(value:number)=>string;digitHeight?:string;label?:string};
/** Digit-wheel number transition, supporting caller-supplied formatting. */
export function RollingNumber({value,format=v=>v.toLocaleString("en-US"),digitHeight="1.18em",label,className,style}:RollingNumberProps){
 const reduce=useReducedMotion(),text=format(value);
 let n=0;const slots=Array.from(text).reverse().map((char,index)=>({char,key:/^[0-9]$/.test(char)?"digit-"+n++:"char-"+index+"-"+char})).reverse();
 return <span className={cx("mp mp-number",className)} style={{"--mp-digit-height":digitHeight,...style} as CSSProperties} aria-label={label?label+": "+text:text}><span aria-hidden="true" className="mp-number-inner"><AnimatePresence initial={false} mode="popLayout">{slots.map(({char,key})=>/^[0-9]$/.test(char)?<motion.span layout={reduce?false:true} key={key} className="mp-digit-window" initial={reduce?false:{opacity:0,scale:.85}} animate={{opacity:1,scale:1}} exit={{opacity:0}} transition={reduce?{duration:0}:spring}><motion.span className="mp-digit-strip" animate={{y:-Number(char)*10+"%"}} initial={false} transition={reduce?{duration:0}:spring}>{Array.from({length:10},(_,i)=><span key={i}>{i}</span>)}</motion.span></motion.span>:<motion.span layout={reduce?false:true} className="mp-number-char" key={key} initial={false} animate={{opacity:1}} exit={{opacity:0}}>{char}</motion.span>)}</AnimatePresence></span></span>
}

export type SearchItem={id:string;label:string;description?:string;keywords?:string;icon?:ReactNode;disabled?:boolean};
export type SpotlightSearchProps=Styled&{items:readonly SearchItem[];onSelect:(item:SearchItem)=>void;placeholder?:string;label?:string;emptyLabel?:string;maxResults?:number;triggerLabel?:string};
/** A compact local search surface with keyboard selection and focus restoration. */
export function SpotlightSearch({items,onSelect,placeholder="Search…",label="Search",emptyLabel="No results",maxResults=8,triggerLabel=label,className,style}:SpotlightSearchProps){
 const reduce=useReducedMotion(),id=useId(),root=useRef<HTMLDivElement>(null),trigger=useRef<HTMLButtonElement>(null),field=useRef<HTMLInputElement>(null),restoreFocus=useRef(false),[open,setOpen]=useState(false),[query,setQuery]=useState(""),[active,setActive]=useState(0);
 const terms=query.trim().toLowerCase().split(/\s+/).filter(Boolean);
 const matches=items.filter(i=>terms.every(t=>(i.label+" "+(i.description??"")+" "+(i.keywords??"")).toLowerCase().includes(t))).slice(0,maxResults);
 const choices=matches.filter(i=>!i.disabled),chosen=choices[Math.min(active,Math.max(0,choices.length-1))];
 const close=(restore=false)=>{restoreFocus.current=restore;setOpen(false);setQuery("");setActive(0)};
 useEffect(()=>{if(!open&&restoreFocus.current){restoreFocus.current=false;trigger.current?.focus()}},[open]);
 useEffect(()=>{if(!open)return;field.current?.focus();const click=(e:PointerEvent)=>{if(!root.current?.contains(e.target as Node))close()};document.addEventListener("pointerdown",click);return()=>document.removeEventListener("pointerdown",click)},[open]);
 function select(i:SearchItem){if(i.disabled)return;onSelect(i);close(true)}
 function keys(e:KeyboardEvent){if(e.key==="Escape"){e.preventDefault();close(true)}else if(e.key==="ArrowDown"||e.key==="ArrowUp"){e.preventDefault();if(choices.length)setActive(a=>(a+(e.key==="ArrowDown"?1:-1)+choices.length)%choices.length)}else if(e.key==="Enter"&&chosen){e.preventDefault();select(chosen)}}
 return <div ref={root} className={cx("mp mp-spotlight",className)} style={style} onBlur={e=>{if(e.relatedTarget&&!root.current?.contains(e.relatedTarget as Node))close()}}>
  <motion.div layout={reduce?false:true} className="mp-spotlight-shell" data-open={open} transition={reduce?calm:spring}>
   {!open?<button ref={trigger} type="button" className="mp-search-trigger" onClick={()=>setOpen(true)} aria-haspopup="listbox" aria-expanded={false}><Glyph name="search"/><span>{triggerLabel}</span><kbd>↵</kbd></button>:<><div className="mp-search-field"><Glyph name="search"/><input ref={field} role="combobox" aria-label={label} aria-expanded="true" aria-autocomplete="list" aria-controls={id} aria-activedescendant={chosen?id+"-"+chosen.id:undefined} placeholder={placeholder} value={query} onChange={e=>{setQuery(e.target.value);setActive(0)}} onKeyDown={keys}/><button type="button" className="mp-icon-button" aria-label="Close search" onClick={()=>close(true)}><Glyph name="close"/></button></div>
   <motion.div initial={reduce?false:{opacity:0,y:-5}} animate={{opacity:1,y:0}} transition={reduce?calm:spring} className="mp-search-results" role="listbox" id={id} aria-label={label+" results"}>{matches.length?matches.map(item=><div role="option" id={id+"-"+item.id} aria-selected={item.id===chosen?.id} aria-disabled={item.disabled||undefined} key={item.id} className="mp-search-option" onMouseEnter={()=>{const n=choices.indexOf(item);if(n>=0)setActive(n)}} onMouseDown={e=>e.preventDefault()} onClick={()=>select(item)}>{item.icon&&<span className="mp-item-icon">{item.icon}</span>}<span className="mp-item-label">{item.label}{item.description&&<small>{item.description}</small>}</span>{item.id===chosen?.id&&<Glyph name="arrow" size={15}/>}</div>):<div className="mp-search-empty" role="status">{emptyLabel}</div>}</motion.div></>}
  </motion.div>
 </div>
}

export type StackNotice={id:string;title:string;description?:string;tone?:"neutral"|"success"|"warning"|"error";icon?:ReactNode;dismissible?:boolean};
export type NotificationStackProps=Styled&{items:readonly StackNotice[];onDismiss?:(id:string)=>void;label?:string;emptyLabel?:string};
/** Overlapping notification cards, expanding on hover or keyboard-accessible toggle. */
export function NotificationStack({items,onDismiss,label="Notifications",emptyLabel="No notifications",className,style}:NotificationStackProps){
 const reduce=useReducedMotion(),[pinned,setPinned]=useState(false),[hover,setHover]=useState(false),expanded=pinned||hover,uid=useId();
 return <div className={cx("mp mp-stack",className)} style={style} onPointerEnter={e=>{if(e.pointerType==="mouse")setHover(true)}} onPointerLeave={()=>setHover(false)}>
 <button type="button" className="mp-stack-toggle" aria-expanded={expanded} aria-controls={uid} onClick={()=>setPinned(v=>!v)}>{label}<span>{items.length}<Glyph name="chevron" size={14}/></span></button>
 <motion.div layout={reduce?false:true} id={uid} className="mp-stack-list" data-expanded={expanded} style={{"--mp-stack-count":Math.min(3,items.length)} as CSSProperties} transition={reduce?calm:spring}>
  <AnimatePresence initial={false}>{items.length?items.map((item,i)=><motion.div layout={reduce?false:true} key={item.id} className="mp-notice" data-tone={item.tone??"neutral"} data-hidden={!expanded&&i>0} initial={reduce?false:{opacity:0,y:-12}} animate={{opacity:expanded||i<3?1:0,y:expanded?0:Math.min(i,2)*8,scale:expanded?1:1-Math.min(i,2)*.045}} exit={{opacity:0,scale:reduce?1:.92}} transition={reduce?{duration:0}:spring} style={{"--mp-stack-index":i,zIndex:items.length-i} as CSSProperties} aria-hidden={!expanded&&i>0||undefined}><span className="mp-notice-icon">{item.icon??<Glyph name={item.tone==="success"?"check":item.tone==="error"?"close":"clock"}/>}</span><span className="mp-item-label"><b>{item.title}</b>{item.description&&<small>{item.description}</small>}</span>{onDismiss&&item.dismissible!==false&&(expanded||i===0)&&<button className="mp-icon-button" type="button" aria-label={"Dismiss "+item.title} onClick={()=>onDismiss(item.id)}><Glyph name="close" size={14}/></button>}</motion.div>):<span className="mp-search-empty" role="status">{emptyLabel}</span>}</AnimatePresence>
 </motion.div>
 </div>
}

export type SpringTab={id:string;label:ReactNode;disabled?:boolean};
export type SpringTabsProps=Styled&{items:readonly SpringTab[];value:string;onChange:(id:string)=>void;label:string};
/** Controlled segmented switch with a shared-element indicator. */
export function SpringTabs({items,value,onChange,label,className,style}:SpringTabsProps){
 const uid=useId(),reduce=useReducedMotion(),root=useRef<HTMLDivElement>(null);
 const enabled=items.filter(i=>!i.disabled);
 function keys(e:KeyboardEvent){if(!["ArrowLeft","ArrowRight","Home","End"].includes(e.key)||!enabled.length)return;e.preventDefault();const at=Math.max(0,enabled.findIndex(i=>i.id===value)),next=e.key==="Home"?0:e.key==="End"?enabled.length-1:(at+(e.key==="ArrowRight"?1:-1)+enabled.length)%enabled.length;onChange(enabled[next].id);root.current?.querySelectorAll<HTMLButtonElement>("button:not(:disabled)")[next]?.focus()}
 return <LayoutGroup id={uid}><div ref={root} className={cx("mp mp-tabs",className)} style={style} role="group" aria-label={label} onKeyDown={keys}>{items.map(item=><button type="button" key={item.id} aria-pressed={value===item.id} disabled={item.disabled} onClick={()=>onChange(item.id)}>{value===item.id&&<motion.span className="mp-tab-indicator" layoutId="indicator" transition={reduce?{duration:0}:spring}/>}<span className="mp-tab-label">{item.label}</span></button>)}</div></LayoutGroup>
}

export type StaggeredTextProps=Styled&{text:string;play?:number;distance?:number;stagger?:number};
/** Caller-supplied typography; hover, focus or replay key launches a one-shot wave. */
export function StaggeredText({text,play=0,distance=9,stagger=.035,className,style}:StaggeredTextProps){
 const reduce=useReducedMotion(),[pulse,setPulse]=useState(0),letters=Array.from(text);
 return <motion.span className={cx("mp mp-wave-text",className)} style={style} aria-label={text} tabIndex={0} onPointerEnter={()=>setPulse(v=>v+1)} onFocus={()=>setPulse(v=>v+1)} onKeyDown={e=>{if(e.key==="Enter"||e.key===" "){e.preventDefault();setPulse(v=>v+1)}}}><span aria-hidden="true" className="mp-wave-letters" key={play+"-"+pulse}>{letters.map((letter,i)=><motion.span key={i} initial={{y:0}} animate={reduce||(!pulse&&!play)?{y:0}:{y:[0,-distance,0]}} transition={{duration:reduce?0:.42,delay:reduce?0:Math.min(i*stagger,.35),ease:[.22,1,.36,1]}}>{letter===" "?"\u00a0":letter}</motion.span>)}</span></motion.span>
}
