"use client";
import {useEffect,useId,useRef,useState} from "react";
import type {ReactNode,CSSProperties} from "react";
import {springStep,springSettled,type SpringConfig,type SpringState} from "./spring-physics";
import "./file-disclosure.css";

export interface FileDisclosureProps {
 filename:string;
 subtitle?:ReactNode;
 entries?:readonly {path:string;detail?:string;kind?:"file"|"folder"}[];
 changes?:readonly {kind:"before"|"after";text:string;detail?:string}[];
 command?:string;
 children?:ReactNode;
 defaultOpen?:boolean;
 open?:boolean;
 onOpenChange?:(open:boolean)=>void;
 theme?:"dark"|"light";
 spring?:SpringConfig;
 className?:string;
 style?:CSSProperties;
}
const DEFAULT_FILE_SPRING:SpringConfig={stiffness:230,damping:24,mass:1};
function FileIcon({folder=false}:{folder?:boolean}){
 return <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.25" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={folder?"M2.5 5h6l2 2h7v9h-15z":"M5 2.5h6l4 4v11H5zM11 2.5v4h4M8 10h4m-4 3h4"}/></svg>
}
/** Native disclosure semantics, interruptible spring geometry, and caller-owned content. */
export function FileDisclosure({filename,subtitle,entries=[],changes=[],command,children,defaultOpen=false,open,onOpenChange,theme="dark",spring=DEFAULT_FILE_SPRING,className="",style}:FileDisclosureProps){
 const [localOpen,setLocalOpen]=useState(defaultOpen);
 const expanded=open??localOpen;
 const [retained,setRetained]=useState(expanded),[progress,setProgress]=useState(expanded?1:0),[height,setHeight]=useState(0),[reduced,setReduced]=useState(false);
 const [status,setStatus]=useState<"idle"|"copied"|"failed">("idle");
 const body=useRef<HTMLDivElement>(null),summary=useRef<HTMLElement>(null),motionState=useRef<SpringState>({position:expanded?1:0,velocity:0});
 const resetTimer=useRef<ReturnType<typeof setTimeout>|undefined>(undefined),request=useRef(0),panelId=useId();
 const present=expanded||retained;
 useEffect(()=>{
  const mq=matchMedia("(prefers-reduced-motion: reduce)"),sync=()=>setReduced(mq.matches);
  sync();mq.addEventListener("change",sync);return()=>mq.removeEventListener("change",sync);
 },[]);
 useEffect(()=>{
  const el=body.current;if(!el||!present)return;
  const measure=()=>{const h=el.getBoundingClientRect().height;if(h>0)setHeight(h)};
  measure();const ro=new ResizeObserver(measure);ro.observe(el);return()=>ro.disconnect();
 },[present]);
 useEffect(()=>{
  const target=expanded?1:0;
  if(expanded)setRetained(true);
  if(!expanded&&body.current?.contains(document.activeElement))summary.current?.focus({preventScroll:true});
  let frame=0,last=performance.now();
  const finish=()=>{motionState.current={position:target,velocity:0};setProgress(target);if(!expanded)setRetained(false)};
  if(reduced||springSettled(motionState.current,target)){finish();return}
  function tick(now:number){
   const dt=Math.max(0,(now-last)/1000);last=now;
   const next=springStep(motionState.current,target,dt,spring);
   if(springSettled(next,target)){finish();return}
   motionState.current=next;setProgress(next.position);frame=requestAnimationFrame(tick);
  }
  frame=requestAnimationFrame(tick);return()=>cancelAnimationFrame(frame);
 },[expanded,reduced,spring.stiffness,spring.damping,spring.mass]);
 useEffect(()=>()=>{request.current++;clearTimeout(resetTimer.current)},[]);
 function change(next:boolean){if(open===undefined)setLocalOpen(next);onOpenChange?.(next)}
 async function copy(){
  if(!command)return;const token=++request.current;clearTimeout(resetTimer.current);
  let next:"copied"|"failed";
  try{await navigator.clipboard.writeText(command);next="copied"}catch{next="failed"}
  if(token!==request.current)return;setStatus(next);
  if(next==="copied")resetTimer.current=setTimeout(()=>{if(token===request.current)setStatus("idle")},1800);
 }
 const phase=Math.max(0,Math.min(1,progress)),settled=expanded&&progress===1;
 return <details className={"q-file-disclosure "+className} open={present} data-theme={theme} data-expanded={expanded} data-progress={progress.toFixed(4)} style={style}>
  <summary ref={summary} aria-expanded={expanded} aria-controls={panelId} onClick={e=>{e.preventDefault();change(!expanded)}}>
   <span className="q-file-icon"><FileIcon/></span>
   <span className="q-file-heading"><span className="q-file-name">{filename}</span>{subtitle&&<small>{subtitle}</small>}</span>
   <svg className="q-file-chevron" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{transform:"rotate("+phase*90+"deg)"}}><path d="m6 3 5 5-5 5"/></svg>
  </summary>
  <div id={panelId} className="q-file-clip" inert={!expanded} aria-hidden={!expanded} style={{height:settled?"auto":Math.max(0,progress)*height,opacity:phase}}>
   <div ref={body} className="q-file-body">
    {entries.length>0&&<ul>{entries.map(item=><li key={item.path}><span className="q-file-entry"><FileIcon folder={item.kind==="folder"||item.kind===undefined&&item.path.endsWith("/")}/><code>{item.path}</code></span>{item.detail&&<small>{item.detail}</small>}</li>)}</ul>}
    {changes.length>0&&<div className="q-file-diff">{changes.map((change,i)=><div key={i} data-kind={change.kind}><code>{(change.kind==="before"?"− ":"+ ")+change.text}</code>{change.detail&&<small>{change.detail}</small>}</div>)}</div>}
    {children}
    {command&&<div className="q-file-command"><code>{command}</code><button type="button" data-status={status} onClick={copy}><svg width="13" height="13" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.25" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={status==="copied"?"m4 10 4 4 8-8":"M7 6h9v11H7zM4 13H3V3h9v1"}/></svg>{status==="copied"?"Copied":status==="failed"?"Retry copy":"Copy"}</button></div>}
    <span role="status" className="q-file-sr">{status==="failed"?"Copy unavailable. Select the command manually.":status==="copied"?"Copied command":""}</span>
   </div>
  </div>
 </details>
}
