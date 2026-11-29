"use client";
import {useEffect,useId,useLayoutEffect,useRef,useState} from "react";
import type {CSSProperties,ReactNode,PointerEvent as PE,KeyboardEvent as KE} from "react";
import {AnimatePresence,motion,useReducedMotion} from "motion/react";
import "./product-interactions.css";

type Styled={className?:string;style?:CSSProperties};
const clamp=(x:number,a:number,b:number)=>Math.max(a,Math.min(b,x));
const spring={type:"spring" as const,stiffness:360,damping:34,mass:.75};
function Frame({title,meta,children,className="",style}:Styled&{title:ReactNode;meta?:ReactNode;children:ReactNode}){
 return <section className={"pi-root "+className} style={style}><header className="pi-header"><b>{title}</b><span>{meta}</span></header>{children}</section>
}
function SymbolIcon({name}:{name:"folder"|"file"|"grip"|"chevron"|"pin"|"trash"|"undo"|"close"|"plus"|"check"}){
 const paths={folder:"M2 5h5l2 2h9v10H2z",file:"M5 2h6l4 4v12H5zM11 2v4h4M8 10h4m-4 4h4",grip:"M7 4h.1M13 4h.1M7 10h.1M13 10h.1M7 16h.1M13 16h.1",chevron:"m7 5 5 5-5 5",pin:"M7 3h6l-1 6 3 3H5l3-3-1-6Zm3 9v6",trash:"M4 6h12M7 6V3h6v3M6 6l1 11h6l1-11M9 9v5m2-5v5",undo:"M8 4 3 9l5 5M3 9h10a4 4 0 0 1 0 8",close:"m5 5 10 10M15 5 5 15",plus:"M4 10h12M10 4v12",check:"m4 10 4 4 8-8"};
 return <svg aria-hidden="true" viewBox="0 0 20 20" width="15" height="15" fill="none" stroke="currentColor" strokeWidth={name==="grip"?2.6:1.35} strokeLinecap="round" strokeLinejoin="round"><path d={paths[name]}/></svg>
}

export type QueryOperator="is"|"is not"|"contains";
export type QueryRule={id:string;kind:"rule";field:string;operator:QueryOperator;value:string};
export type QueryGroup={id:string;kind:"group";mode:"all"|"any";children:QueryNode[]};
export type QueryNode=QueryRule|QueryGroup;
export type QueryField={id:string;label:string;values?:readonly string[]};
export function matchesQuery(query:QueryNode,record:Readonly<Record<string,unknown>>):boolean{
 if(query.kind==="group")return query.mode==="all"?query.children.every(child=>matchesQuery(child,record)):query.children.some(child=>matchesQuery(child,record));
 const actual=String(record[query.field]??"").toLocaleLowerCase(),value=query.value.toLocaleLowerCase();
 return query.operator==="contains"?actual.includes(value):query.operator==="is not"?actual!==value:actual===value;
}
export type SmartQueryComposerProps=Styled&{query:QueryGroup;fields:readonly QueryField[];onChange:(query:QueryGroup)=>void;matchCount?:number;label?:string;maxDepth?:number};
/** Structured, caller-owned query AST. No strings are executed as expressions. */
export function SmartQueryComposer({query,fields,onChange,matchCount,label="Issue filters",maxDepth=3,className="",style}:SmartQueryComposerProps){
 const still=useReducedMotion(),prefix=useId(),counter=useRef(0),newId=()=>prefix+"-"+(++counter.current);
 const update=(id:string,change:(node:QueryNode)=>QueryNode|null)=>{
  const walk=(node:QueryNode):QueryNode|null=>{if(node.id===id)return change(node);return node.kind==="group"?{...node,children:node.children.map(walk).filter((x):x is QueryNode=>x!==null)}:node};
  const result=walk(query);if(result?.kind==="group")onChange(result);
 };
 function makeRule():QueryRule{return {id:newId(),kind:"rule",field:fields[0]?.id??"",operator:"is",value:fields[0]?.values?.[0]??""}}
 const add=(group:QueryGroup,nested:boolean)=>update(group.id,n=>n.kind==="group"?{...n,children:[...n.children,nested?{id:newId(),kind:"group",mode:"any",children:[makeRule()]}:makeRule()]}:n);
 function renderGroup(group:QueryGroup,depth:number):ReactNode{return <div className={"pi-query-group "+(depth?"pi-query-nested":"")} data-query-group={group.id} data-mode={group.mode}>
  <div className="pi-query-group-head"><select aria-label={depth?"Nested match mode":"Match mode"} value={group.mode} onChange={e=>update(group.id,n=>n.kind==="group"?{...n,mode:e.target.value as QueryGroup["mode"]}:n)}><option value="all">Match all</option><option value="any">Match any</option></select>{depth>0&&<button type="button" className="pi-icon" aria-label="Remove group" onClick={()=>update(group.id,()=>null)}><SymbolIcon name="close"/></button>}</div>
  <AnimatePresence initial={false}>{group.children.map((node,i)=><motion.div layout="position" key={node.id} className="pi-query-entry" initial={still?false:{opacity:0,y:-5}} animate={{opacity:1,y:0}} exit={{opacity:0,height:0,overflow:"hidden",pointerEvents:"none",transition:{duration:still?0:.14,ease:"easeOut"}}} transition={still?{duration:0}:spring}>{i>0&&<span className="pi-logic">{group.mode==="all"?"AND":"OR"}</span>}{node.kind==="group"?renderGroup(node,depth+1):<div className="pi-query-rule" data-rule={node.id}>
   <select aria-label="Field" value={node.field} onChange={e=>{const field=fields.find(f=>f.id===e.target.value);update(node.id,n=>n.kind==="rule"?{...n,field:e.target.value,value:field?.values?.[0]??""}:n)}}>{fields.map(f=><option key={f.id} value={f.id}>{f.label}</option>)}</select>
   <select aria-label="Operator" value={node.operator} onChange={e=>update(node.id,n=>n.kind==="rule"?{...n,operator:e.target.value as QueryOperator}:n)}>{["is","is not","contains"].map(op=><option key={op}>{op}</option>)}</select>
   <div className="pi-query-value"><input aria-label="Value" value={node.value} list={prefix+"-values-"+node.id} onChange={e=>update(node.id,n=>n.kind==="rule"?{...n,value:e.target.value}:n)}/><datalist id={prefix+"-values-"+node.id}>{fields.find(f=>f.id===node.field)?.values?.map(v=><option key={v} value={v}/>)}</datalist></div>
   <button type="button" className="pi-icon" aria-label="Remove rule" onClick={()=>update(node.id,()=>null)}><SymbolIcon name="close"/></button>
  </div>}</motion.div>)}</AnimatePresence>
  <motion.div layout="position" transition={still?{duration:0}:spring} className="pi-query-actions"><button type="button" disabled={!fields.length} onClick={()=>add(group,false)}><SymbolIcon name="plus"/> Filter</button>{depth<maxDepth&&<button type="button" disabled={!fields.length} onClick={()=>add(group,true)}><SymbolIcon name="plus"/> Group</button>}</motion.div>
 </div>}
 return <Frame title={label} meta={matchCount==null?undefined:<span aria-live="polite" data-matches={matchCount}>{matchCount} matches</span>} className={"pi-query "+className} style={style}><div className="pi-query-body">{renderGroup(query,0)}</div></Frame>
}

export type DragTreeNode={id:string;label:string;parent:string|null;kind:"file"|"folder";detail?:ReactNode};
export type TreeDrop={target:string;position:"before"|"inside"|"after"};
export function moveTreeNode(nodes:readonly DragTreeNode[],id:string,drop:TreeDrop):DragTreeNode[]|null{
 const item=nodes.find(n=>n.id===id),target=nodes.find(n=>n.id===drop.target);
 if(!item||!target||item.id===target.id||drop.position==="inside"&&target.kind!=="folder")return null;
 const parent=drop.position==="inside"?target.id:target.parent,seen=new Set<string>();let cursor=parent;
 while(cursor!==null){if(cursor===id||seen.has(cursor))return null;seen.add(cursor);const ancestor=nodes.find(n=>n.id===cursor);if(!ancestor||ancestor.kind!=="folder")return null;cursor=ancestor.parent}
 const next=nodes.filter(n=>n.id!==id),at=next.findIndex(n=>n.id===target.id);
 let index=drop.position==="before"?at:at+1;
 if(drop.position==="inside"){const children=next.map((n,i)=>n.parent===parent?i:-1).filter(i=>i>=0);index=children.length?children.at(-1)!+1:at+1}
 next.splice(index,0,{...item,parent});return next;
}
function visibleTree(nodes:readonly DragTreeNode[],expanded:readonly string[]){
 const out:{node:DragTreeNode;depth:number}[]=[],seen=new Set<string>(),open=new Set(expanded);
 function visit(parent:string|null,depth:number){for(const node of nodes){if(node.parent!==parent||seen.has(node.id))continue;seen.add(node.id);out.push({node,depth});if(node.kind==="folder"&&open.has(node.id))visit(node.id,depth+1)}}visit(null,0);return out;
}
export type HierarchicalDragTreeProps=Styled&{nodes:readonly DragTreeNode[];expanded:readonly string[];onExpandedChange:(ids:string[])=>void;onChange:(nodes:DragTreeNode[])=>void;label?:string};
export function HierarchicalDragTree({nodes,expanded,onExpandedChange,onChange,label="Project files",className="",style}:HierarchicalDragTreeProps){
 const root=useRef<HTMLDivElement>(null),gesture=useRef<{id:string;pointer:number;x:number;y:number;moved:boolean;drop:TreeDrop|null}|null>(null),[active,setActive]=useState<string|null>(null),[target,setTarget]=useState<TreeDrop|null>(null),[keyboard,setKeyboard]=useState(false),[announcement,setAnnouncement]=useState(""),[ghost,setGhost]=useState<{x:number;y:number}|null>(null);
 const visible=visibleTree(nodes,expanded),still=useReducedMotion();
 const expand=(id:string)=>{if(!expanded.includes(id))onExpandedChange([...expanded,id])};
 useEffect(()=>{if(!active||target?.position!=="inside"||expanded.includes(target.target))return;const timer=setTimeout(()=>expand(target.target),420);return()=>clearTimeout(timer)},[active,target?.target,target?.position,expanded]);
 function choose(id:string,drop:TreeDrop|null){return drop&&moveTreeNode(nodes,id,drop)?drop:null}
 function down(e:PE<HTMLButtonElement>,id:string){if(e.button!==0||!e.isPrimary)return;e.preventDefault();e.currentTarget.focus();gesture.current={id,pointer:e.pointerId,x:e.clientX,y:e.clientY,moved:false,drop:null};root.current?.setPointerCapture(e.pointerId)}
 function move(e:PE<HTMLDivElement>){const g=gesture.current;if(!g||g.pointer!==e.pointerId)return;if(!g.moved&&Math.hypot(e.clientX-g.x,e.clientY-g.y)<4)return;g.moved=true;setActive(g.id);const bounds=root.current!.getBoundingClientRect();setGhost({x:clamp(e.clientX-bounds.left+root.current!.scrollLeft+10,4,Math.max(4,bounds.width-137)),y:e.clientY-bounds.top+root.current!.scrollTop-13});const row=document.elementFromPoint(e.clientX,e.clientY)?.closest<HTMLElement>("[data-tree-node]");let drop:TreeDrop|null=null;if(row&&root.current?.contains(row)){const rect=row.getBoundingClientRect(),n=nodes.find(n=>n.id===row.dataset.treeNode),fraction=(e.clientY-rect.top)/rect.height;if(n)drop=choose(g.id,{target:n.id,position:n.kind==="folder"&&fraction>.23&&fraction<.77?"inside":fraction<.5?"before":"after"})}g.drop=drop;setTarget(drop)}
 function commit(id:string,drop:TreeDrop|null){if(drop){const result=moveTreeNode(nodes,id,drop);if(result){onChange(result);if(drop.position==="inside")expand(drop.target);setAnnouncement("Moved "+nodes.find(n=>n.id===id)?.label)}}setActive(null);setTarget(null);setKeyboard(false);setGhost(null)}
 function end(e:PE<HTMLDivElement>,cancel=false){const g=gesture.current;if(g?.pointer!==e.pointerId)return;gesture.current=null;commit(g.id,cancel?null:g.drop)}
 function key(e:KE<HTMLButtonElement>,id:string){if(e.key==="Escape"){e.preventDefault();gesture.current=null;commit(id,null);return}if(!keyboard){if(e.key===" "||e.key==="Enter"){e.preventDefault();setActive(id);setKeyboard(true);setAnnouncement("Picked up "+nodes.find(n=>n.id===id)?.label+". Arrow keys choose destination; Enter drops.")}return}
  if(!active)return;
  if(e.key==="Enter"||e.key===" "){e.preventDefault();commit(active,target);return}
  if(!["ArrowUp","ArrowDown","ArrowLeft","ArrowRight"].includes(e.key))return;e.preventDefault();
  let drop=target;
  if(e.key==="ArrowUp"||e.key==="ArrowDown"){const step=e.key==="ArrowUp"?-1:1;let i=visible.findIndex(v=>v.node.id===(target?.target??active));for(i+=step;i>=0&&i<visible.length;i+=step){const n=visible[i].node,candidate=choose(active,{target:n.id,position:n.kind==="folder"?"inside":step<0?"before":"after"});if(candidate){drop=candidate;break}}}
  else if(drop)drop=choose(active,{target:drop.target,position:e.key==="ArrowRight"?"inside":"before"})??drop;
  setTarget(drop);if(drop)setAnnouncement(drop.position+" "+nodes.find(n=>n.id===drop.target)?.label)
 }
 return <Frame title={label} meta={nodes.length+" items"} className={"pi-tree "+className} style={style}><div ref={root} className="pi-tree-body" role="tree" aria-label={label} onPointerMove={move} onPointerUp={e=>end(e)} onPointerCancel={e=>end(e,true)} onLostPointerCapture={e=>end(e,true)}>
  <AnimatePresence initial={false}>{visible.map(({node,depth})=><motion.div layout="position" initial={still?false:{opacity:0,y:-3}} animate={{opacity:1,y:0}} exit={{opacity:0,height:0,pointerEvents:"none",transition:{duration:still?0:.14,ease:"easeOut"}}} transition={still?{duration:0}:spring} key={node.id} role="treeitem" aria-level={depth+1} aria-expanded={node.kind==="folder"?expanded.includes(node.id):undefined} data-tree-node={node.id} data-parent={node.parent??""} data-drop={target?.target===node.id?target.position:undefined} data-dragged={active===node.id} className="pi-tree-row" style={{paddingLeft:Math.min(depth,8)*15+7}}>
   {node.kind==="folder"?<button type="button" className="pi-icon pi-tree-toggle" aria-label={(expanded.includes(node.id)?"Collapse ":"Expand ")+node.label} data-open={expanded.includes(node.id)} onClick={()=>onExpandedChange(expanded.includes(node.id)?expanded.filter(id=>id!==node.id):[...expanded,node.id])}><SymbolIcon name="chevron"/></button>:<span className="pi-tree-spacer"/>}<span className="pi-tree-glyph"><SymbolIcon name={node.kind}/></span><span className="pi-tree-label">{node.label}</span>{node.detail}<button type="button" className="pi-icon pi-tree-grip" aria-label={"Move "+node.label} onPointerDown={e=>down(e,node.id)} onKeyDown={e=>key(e,node.id)}><SymbolIcon name="grip"/></button>
  </motion.div>)}</AnimatePresence>
  {ghost&&active&&<div className="pi-tree-ghost" aria-hidden="true" style={{transform:"translate("+ghost.x+"px,"+ghost.y+"px)"}}><SymbolIcon name={nodes.find(n=>n.id===active)?.kind??"file"}/><span>{nodes.find(n=>n.id===active)?.label}</span></div>}
  </div><div className="pi-sr" aria-live="polite">{announcement}</div></Frame>
}

export type ConstraintSplitPanesProps=Styled&{width:number;collapsed:boolean;onWidthChange:(width:number)=>void;onCollapsedChange:(collapsed:boolean)=>void;sidebar:ReactNode;main:ReactNode;minSidebar?:number;minMain?:number;snapWidths?:readonly number[];collapseThreshold?:number;label?:string;sidebarLabel?:string};
export function ConstraintSplitPanes({width,collapsed,onWidthChange,onCollapsedChange,sidebar,main,minSidebar=104,minMain=132,snapWidths=[120,160,200],collapseThreshold=42,label="Workspace",sidebarLabel="sidebar",className="",style}:ConstraintSplitPanesProps){
 const host=useRef<HTMLDivElement>(null),side=useRef<HTMLElement>(null),still=useReducedMotion(),snapLock=useRef<number|null>(null),[available,setAvailable]=useState(360),drag=useRef<{id:number;start:number;width:number;collapsed:boolean;remembered:number}|null>(null),[held,setHeld]=useState(false);
 const gap=8,space=Math.max(0,available-gap),sideMin=Math.max(0,minSidebar),mainMin=Math.max(0,minMain),ratio=Math.min(1,space/Math.max(1,sideMin+mainMin)),min=sideMin*ratio,max=Math.max(min,space-mainMin*ratio),w=collapsed?0:clamp(width,min,max);
 useLayoutEffect(()=>{const el=host.current;if(!el)return;const measure=()=>setAvailable(el.clientWidth);const ro=new ResizeObserver(measure);ro.observe(el);measure();return()=>ro.disconnect()},[]);
 function resize(raw:number,magnetic=true){if(raw<collapseThreshold+(collapsed&&held?9:0)){snapLock.current=null;onCollapsedChange(true);return}const next=clamp(raw,min,max);if(!magnetic){snapLock.current=null;onWidthChange(next);onCollapsedChange(false);return}let snap=snapLock.current;if(snap===null||snap<min||snap>max||Math.abs(next-snap)>12)snap=snapWidths.filter(x=>x>=min&&x<=max).sort((a,b)=>Math.abs(a-next)-Math.abs(b-next)).find(x=>Math.abs(x-next)<=6)??null;snapLock.current=snap;onWidthChange(snap??next);onCollapsedChange(false)}
 function down(e:PE<HTMLDivElement>){if(!e.isPrimary||e.button!==0)return;e.preventDefault();e.currentTarget.focus();const actual=side.current?.getBoundingClientRect().width??w;snapLock.current=null;drag.current={id:e.pointerId,start:e.clientX,width:actual,collapsed,remembered:width};if(!collapsed)onWidthChange(clamp(actual,min,max));setHeld(true);e.currentTarget.setPointerCapture(e.pointerId)}
 function end(e:PE<HTMLDivElement>,cancel=false){const d=drag.current;if(d?.id!==e.pointerId)return;drag.current=null;snapLock.current=null;setHeld(false);if(cancel){onWidthChange(d.remembered);onCollapsedChange(d.collapsed)}}
 return <Frame title={label} meta={<button type="button" className="pi-quiet-button" onClick={()=>onCollapsedChange(!collapsed)}>{(collapsed?"Show ":"Hide ")+sidebarLabel}</button>} className={"pi-split "+className} style={style}>
 <div ref={host} className="pi-split-body" data-collapsed={collapsed} data-width={Math.round(w)} data-held={held}>
  <motion.aside ref={side} className="pi-split-side" initial={false} animate={{width:w}} transition={held||still?{duration:0}:{...spring,stiffness:410,damping:38}} inert={collapsed} aria-hidden={collapsed}>{sidebar}</motion.aside>
  <div role="separator" aria-label={"Resize "+sidebarLabel} aria-orientation="vertical" aria-valuemin={0} aria-valuemax={Math.round(max)} aria-valuenow={Math.round(w)} tabIndex={0} className="pi-split-handle" onPointerDown={down} onPointerMove={e=>{const d=drag.current;if(d?.id===e.pointerId)resize(d.width+e.clientX-d.start)}} onPointerUp={e=>end(e)} onPointerCancel={e=>end(e,true)} onLostPointerCapture={e=>end(e,true)} onDoubleClick={()=>onCollapsedChange(!collapsed)} onKeyDown={e=>{if(e.key==="Home"){e.preventDefault();onCollapsedChange(true)}else if(e.key==="End"){e.preventDefault();resize(max,false)}else if(e.key==="ArrowLeft"||e.key==="ArrowRight"){e.preventDefault();resize(w+(e.key==="ArrowRight"?1:-1)*(e.shiftKey?24:12)+(collapsed&&e.key==="ArrowRight"?min:0),false)}}}><span/></div>
  <div className="pi-split-main">{main}</div>
 </div></Frame>
}

export type EditTrack={id:string;label:string};
export type EditClip={id:string;label:string;track:string;start:number;end:number;color?:string};
export type TimelineEdit="move"|"start"|"end";
/** Find a legal interval, preserving duration during moves and preventing overlaps. */
export function resolveTimelineEdit(clip:EditClip,clips:readonly EditClip[],track:string,position:number,mode:TimelineEdit,duration:number,playhead:number,snapStep=1,minLength=1,snapTolerance=.65):EditClip|null{
 if(!Number.isFinite(position)||duration<=0||clip.end<=clip.start)return null;
 const others=clips.filter(c=>c.id!==clip.id&&c.track===(mode==="move"?track:clip.track)).sort((a,b)=>a.start-b.start);
 const edges=[0,duration,playhead,...others.flatMap(c=>[c.start,c.end])];
 const candidates=mode==="move"?[...edges,...edges.map(e=>e-(clip.end-clip.start))]:edges;
 if(snapStep>0)candidates.push(Math.round(position/snapStep)*snapStep);
 const nearest=candidates.filter(Number.isFinite).sort((a,b)=>Math.abs(a-position)-Math.abs(b-position))[0];
 const wanted=Math.abs(nearest-position)<=snapTolerance?nearest:position;
 if(mode!=="move"){
  const low=others.filter(c=>c.end<=clip.start+1e-6).reduce((v,c)=>Math.max(v,c.end),0),high=others.filter(c=>c.start>=clip.end-1e-6).reduce((v,c)=>Math.min(v,c.start),duration);
  const length=Math.min(Math.max(.01,minLength),clip.end-clip.start);
  return mode==="start"?{...clip,start:clamp(wanted,low,clip.end-length)}:{...clip,end:clamp(wanted,clip.start+length,high)};
 }
 const length=clip.end-clip.start,gaps:{start:number;end:number}[]=[];let cursor=0;
 for(const other of others){if(other.start-cursor>=length-1e-6)gaps.push({start:cursor,end:other.start-length});cursor=Math.max(cursor,other.end)}
 if(duration-cursor>=length-1e-6)gaps.push({start:cursor,end:duration-length});
 if(!gaps.length)return null;
 const starts=gaps.map(g=>clamp(wanted,g.start,g.end)).sort((a,b)=>Math.abs(a-wanted)-Math.abs(b-wanted)),start=starts[0];
 return {...clip,track,start,end:start+length};
}
export type TimelineEditorProps=Styled&{tracks:readonly EditTrack[];clips:readonly EditClip[];duration:number;playhead:number;onPlayheadChange:(value:number)=>void;onClipChange:(clip:EditClip)=>void;snapStep?:number;minLength?:number;label?:string;formatTime?:(n:number)=>string};
export function TimelineEditor({tracks,clips,duration,playhead,onPlayheadChange,onClipChange,snapStep=1,minLength=1,label="Timeline",formatTime=n=>Number(n.toFixed(1))+"s",className="",style}:TimelineEditorProps){
 const still=useReducedMotion(),svg=useRef<SVGSVGElement>(null),drag=useRef<{pointer:number;clip?:EditClip;mode:TimelineEdit|"scrub";offset:number;last?:EditClip}|null>(null),[draft,setDraft]=useState<EditClip|null>(null),[selected,setSelected]=useState<string|null>(null);
 const [plotWidth,setPlotWidth]=useState(520);
 useLayoutEffect(()=>{const el=svg.current;if(!el)return;const measure=()=>setPlotWidth(Math.max(1,el.getBoundingClientRect().width));const ro=new ResizeObserver(measure);ro.observe(el);measure();return()=>ro.disconnect()},[]);
 const narrow=plotWidth<400,W=narrow?Math.max(270,plotWidth):520,X=narrow?49:75,Y=31,R=narrow?42:47,P=W-X-13,H=Y+Math.max(1,tracks.length)*R+12,total=Math.max(.001,duration),x=(n:number)=>X+n/total*P;
 function at(e:PE<SVGElement>){const m=svg.current?.getScreenCTM();return m?new DOMPoint(e.clientX,e.clientY).matrixTransform(m.inverse()):null}
 const time=(px:number)=>clamp((px-X)/P*total,0,total);
 function start(e:PE<SVGElement>,clip:EditClip|undefined,mode:TimelineEdit|"scrub"){
  if(!e.isPrimary||e.button!==0)return;const p=at(e);if(!p)return;e.preventDefault();e.stopPropagation();(e.currentTarget as SVGElement&{focus:()=>void}).focus?.();
  drag.current={pointer:e.pointerId,clip,mode,offset:clip?time(p.x)-(mode==="end"?clip.end:clip.start):0,last:clip};svg.current?.setPointerCapture(e.pointerId);
  if(clip){setSelected(clip.id);setDraft(clip)}else onPlayheadChange(time(p.x))
 }
 function move(e:PE<SVGSVGElement>){const d=drag.current,p=at(e);if(!d||d.pointer!==e.pointerId||!p)return;if(d.mode==="scrub"){onPlayheadChange(time(p.x));return}if(!d.clip)return;const track=tracks[clamp(Math.floor((p.y-Y)/R),0,tracks.length-1)]?.id??d.clip.track;
  const next=resolveTimelineEdit(d.clip,clips,track,time(p.x)-d.offset,d.mode,total,playhead,snapStep,minLength,7/P*total);
  if(next){d.last=next;setDraft(next)}
 }
 function end(e:PE<SVGSVGElement>,cancel=false){const d=drag.current;if(!d||d.pointer!==e.pointerId)return;drag.current=null;setDraft(null);if(!cancel&&d.last)onClipChange(d.last)}
 function keyboard(e:KE<SVGGElement|SVGRectElement>,clip:EditClip,mode:TimelineEdit){
  if(!["ArrowLeft","ArrowRight","ArrowUp","ArrowDown"].includes(e.key))return;e.preventDefault();const step=(snapStep||1)*(e.shiftKey?5:1),offset=e.key==="ArrowLeft"?-step:e.key==="ArrowRight"?step:0,index=tracks.findIndex(t=>t.id===clip.track),track=tracks[clamp(index+(e.key==="ArrowDown"?1:e.key==="ArrowUp"?-1:0),0,tracks.length-1)]?.id??clip.track;
  const next=resolveTimelineEdit(clip,clips,track,(mode==="end"?clip.end:clip.start)+offset,mode,total,playhead,snapStep,minLength,0);if(next){setSelected(clip.id);onClipChange(next)}
 }
 const shown=clips.map(c=>draft?.id===c.id?draft:c);
 return <Frame title={label} meta={<span className="pi-mono">{formatTime(playhead)} / {formatTime(duration)}</span>} className={"pi-timeline "+className} style={style}>
 <svg ref={svg} viewBox={"0 0 "+W+" "+H} className="pi-edit-timeline" role="group" aria-label="Editable timeline" onPointerMove={move} onPointerUp={e=>end(e)} onPointerCancel={e=>end(e,true)} onLostPointerCapture={e=>end(e,true)} onKeyDown={e=>{if(e.key==="Escape"&&drag.current){e.preventDefault();drag.current=null;setDraft(null)}}}>
  <rect width={W} height={H} fill="#202023"/>
  {tracks.map((track,i)=><g key={track.id}><rect x={X} y={Y+i*R+3} width={P} height={R-6} rx="4" fill="#29292c"/><text x="10" y={Y+i*R+R/2+4} className="pi-svg-label">{track.label.length>10?track.label.slice(0,9)+"…":track.label}</text></g>)}
  {Array.from({length:narrow?4:7},(_,i)=>{const ticks=narrow?3:6,t=duration*i/ticks,px=x(t);return <g key={i}><path d={"M"+px+" 24V"+(H-7)} stroke="#ffffff10" strokeDasharray="2 4"/><text x={px} y="16" textAnchor={i===0?"start":i===ticks?"end":"middle"} className="pi-svg-tick">{formatTime(t)}</text></g>})}
  <rect x={X} y="0" width={P} height="26" fill="transparent" className="pi-scrub-zone" role="slider" aria-label="Timeline playhead" aria-valuemin={0} aria-valuemax={duration} aria-valuenow={playhead} tabIndex={0} onPointerDown={e=>start(e,undefined,"scrub")} onKeyDown={e=>{if(["ArrowLeft","ArrowRight","Home","End"].includes(e.key)){e.preventDefault();onPlayheadChange(e.key==="Home"?0:e.key==="End"?duration:clamp(playhead+(e.key==="ArrowLeft"?-1:1)*(snapStep||1),0,duration))}}}/>
  {shown.map(clip=>{const index=tracks.findIndex(t=>t.id===clip.track);if(index<0)return null;const px=x(clip.start),py=Y+index*R+9,w=Math.max(2,x(clip.end)-px),h=29,active=selected===clip.id,handle=Math.min(9,w/3);return <motion.g key={clip.id} initial={false} animate={{x:px,y:py}} transition={draft?.id===clip.id||still?{duration:0}:spring} data-clip={clip.id} data-start={clip.start} data-end={clip.end} data-track={clip.track} data-active={active} data-held={draft?.id===clip.id}>
    <g className="pi-clip-body" role="button" aria-label={"Move "+clip.label} tabIndex={0} onPointerDown={e=>start(e,clip,"move")} onKeyDown={e=>keyboard(e,clip,"move")}><rect width={w} height={h} rx="4" fill={clip.color??"#515159"} fillOpacity={active ? .8 : .48} stroke={clip.color??"#929299"} strokeOpacity={active?1:.56}/>{w>30&&<text x={w/2} y="18" textAnchor="middle" className="pi-clip-label">{clip.label.slice(0,Math.max(1,Math.floor((w-16)/5)))}</text>}</g>
    <rect x="0" y="0" width={handle} height={h} rx="3" fill={active?"#ffffff25":"transparent"} className="pi-trim-zone" role="slider" aria-label={"Trim start "+clip.label} aria-valuemin={0} aria-valuemax={clip.end} aria-valuenow={clip.start} tabIndex={0} onPointerDown={e=>start(e,clip,"start")} onKeyDown={e=>keyboard(e,clip,"start")}/>
    <rect x={w-handle} y="0" width={handle} height={h} rx="3" fill={active?"#ffffff25":"transparent"} className="pi-trim-zone" role="slider" aria-label={"Trim end "+clip.label} aria-valuemin={clip.start} aria-valuemax={duration} aria-valuenow={clip.end} tabIndex={0} onPointerDown={e=>start(e,clip,"end")} onKeyDown={e=>keyboard(e,clip,"end")}/>
  </motion.g>})}
  {draft&&<g pointerEvents="none" data-edit-guide=""><path d={"M"+x(drag.current?.mode==="end"?draft.end:draft.start)+" 26V"+(H-7)} stroke={draft.color??"#c3c3c8"} strokeDasharray="3 3" opacity=".8"/></g>}
  <g pointerEvents="none"><path d={"M"+x(playhead)+" 25V"+(H-5)} stroke="#e5e5e9" strokeWidth="1.25"/><path d={"M"+(x(playhead)-4)+" 23h8v7l-4 4-4-4Z"} fill="#e5e5e9"/></g>
 </svg><div className="pi-timeline-status"><span>{selected?shown.find(c=>c.id===selected)?.label:"Select a clip"}</span><span className="pi-mono">{selected?(()=>{const c=shown.find(c=>c.id===selected);return c?formatTime(c.start)+" – "+formatTime(c.end):""})():"Drag · trim · snap"}</span></div>
 </Frame>
}

export type AdvancedColumn={id:string;label:string;width:number;minWidth?:number;maxWidth?:number;pinned?:boolean;align?:"start"|"end"};
export type TableRecord={id:string;cells:Readonly<Record<string,ReactNode>>;sortValues?:Readonly<Record<string,string|number>>};
export type TableSort={column:string;direction:"asc"|"desc"}|null;
export type AdvancedDataTableProps=Styled&{columns:readonly AdvancedColumn[];rows:readonly TableRecord[];onColumnsChange:(columns:AdvancedColumn[])=>void;sort?:TableSort;onSortChange?:(sort:TableSort)=>void;label?:string;renderCell?:(row:TableRecord,column:AdvancedColumn)=>ReactNode};
export function AdvancedDataTable({columns,rows,onColumnsChange,sort=null,onSortChange,label="Records",renderCell,className="",style}:AdvancedDataTableProps){
 const root=useRef<HTMLDivElement>(null),still=useReducedMotion(),before=useRef<Map<string,{x:number;y:number}>|null>(null),[ghost,setGhost]=useState<{x:number;y:number;label:string}|null>(null),[target,setTarget]=useState<{id:string;after:boolean}|null>(null),[dragging,setDragging]=useState<string|null>(null),gesture=useRef<{id:string;pointer:number;x:number;width:number;mode:"reorder"|"resize";target:{id:string;after:boolean}|null}|null>(null);
 const ordered=[...columns.filter(c=>c.pinned),...columns.filter(c=>!c.pinned)],widthOf=(c:AdvancedColumn)=>clamp(c.width,c.minWidth??64,c.maxWidth??320),total=ordered.reduce((sum,c)=>sum+widthOf(c),0),offsets=new Map<string,number>();let left=0;
 ordered.forEach(c=>{if(c.pinned){offsets.set(c.id,left);left+=widthOf(c)}});
 const sorted=sort?[...rows].sort((a,b)=>{const x=a.sortValues?.[sort.column]??a.cells[sort.column],y=b.sortValues?.[sort.column]??b.cells[sort.column],cmp=typeof x==="number"&&typeof y==="number"?x-y:String(x??"").localeCompare(String(y??""),undefined,{numeric:true});return sort.direction==="asc"?cmp:-cmp}):rows;
 function positions(){const result=new Map<string,{x:number;y:number}>();root.current?.querySelectorAll<HTMLElement>("th[data-column],td[data-column]").forEach(el=>{const rect=el.getBoundingClientRect();result.set((el.closest<HTMLElement>("[data-row]")?.dataset.row??"header")+":"+el.dataset.column,{x:rect.left,y:rect.top})});return result}
 useLayoutEffect(()=>{const previous=before.current;before.current=null;if(still||!previous)return;root.current?.querySelectorAll<HTMLElement>("th[data-column],td[data-column]").forEach(el=>{const key=(el.closest<HTMLElement>("[data-row]")?.dataset.row??"header")+":"+el.dataset.column,old=previous.get(key);if(!old)return;el.getAnimations().filter(a=>a.id==="pi-cell-settle").forEach(a=>a.cancel());const box=el.getBoundingClientRect(),dx=old.x-box.left,dy=old.y-box.top;if(Math.abs(dx)>.5||Math.abs(dy)>.5){const a=el.animate([{transform:"translate("+dx+"px,"+dy+"px)"},{transform:"translate(0,0)"}],{duration:220,easing:"cubic-bezier(.2,.8,.2,1)"});a.id="pi-cell-settle"}})},[columns,sort,still]);
 function reorder(id:string,to:string,after:boolean){const from=ordered.find(c=>c.id===id),dest=ordered.find(c=>c.id===to);if(!from||!dest||from.id===dest.id||!!from.pinned!==!!dest.pinned)return;const next=ordered.filter(c=>c.id!==id),index=next.findIndex(c=>c.id===to);next.splice(index+(after?1:0),0,from);before.current=positions();onColumnsChange(next)}
 function resize(id:string,width:number){onColumnsChange(columns.map(c=>c.id===id?{...c,width:widthOf({...c,width})}:c))}
 function down(e:PE<HTMLButtonElement|HTMLDivElement>,column:AdvancedColumn,mode:"reorder"|"resize"){if(!e.isPrimary||e.button!==0)return;e.preventDefault();e.stopPropagation();e.currentTarget.focus();root.current?.querySelectorAll<HTMLElement>("th[data-column],td[data-column]").forEach(el=>el.getAnimations().filter(a=>a.id==="pi-cell-settle").forEach(a=>a.cancel()));gesture.current={id:column.id,pointer:e.pointerId,x:e.clientX,width:widthOf(column),mode,target:null};setDragging(column.id);root.current?.setPointerCapture(e.pointerId)}
 function move(e:PE<HTMLDivElement>){const g=gesture.current;if(!g||g.pointer!==e.pointerId)return;if(g.mode==="resize"){resize(g.id,g.width+e.clientX-g.x);return}
 const box=root.current!.getBoundingClientRect();setGhost({x:clamp(e.clientX-box.left+root.current!.scrollLeft-28,4,Math.max(4,box.width+root.current!.scrollLeft-90)),y:root.current!.scrollTop+4,label:ordered.find(c=>c.id===g.id)?.label??""});const th=document.elementFromPoint(e.clientX,e.clientY)?.closest<HTMLElement>("th[data-column]");const a=ordered.find(c=>c.id===g.id),b=ordered.find(c=>c.id===th?.dataset.column);
 if(!th||!root.current?.contains(th)||!a||!b||a.id===b.id||!!a.pinned!==!!b.pinned){g.target=null;setTarget(null);return}
 const rect=th.getBoundingClientRect();g.target={id:b.id,after:e.clientX>rect.x+rect.width/2};setTarget(g.target)
 }
 function end(e:PE<HTMLDivElement>,cancel=false){const g=gesture.current;if(!g||g.pointer!==e.pointerId)return;gesture.current=null;if(g.mode==="reorder"&&!cancel&&g.target)reorder(g.id,g.target.id,g.target.after);else if(cancel&&g.mode==="resize")resize(g.id,g.width);setTarget(null);setDragging(null);setGhost(null)}
 function cellStyle(c:AdvancedColumn):CSSProperties{return {width:widthOf(c),minWidth:widthOf(c),maxWidth:widthOf(c),left:c.pinned?offsets.get(c.id):undefined,textAlign:c.align==="end"?"right":"left"}}
 return <Frame title={label} meta={rows.length+" records"} className={"pi-data-table "+className} style={style}><div ref={root} className="pi-table-scroll" data-dragging={dragging??""} tabIndex={0} aria-label="Scrollable data table" onPointerMove={move} onPointerUp={e=>end(e)} onPointerCancel={e=>end(e,true)} onLostPointerCapture={e=>end(e,true)} onKeyDown={e=>{if(e.key==="Escape"&&gesture.current){e.preventDefault();const g=gesture.current;gesture.current=null;if(g.mode==="resize")resize(g.id,g.width);setTarget(null);setDragging(null);setGhost(null)}}}>
 <table style={{width:total}}><colgroup>{ordered.map(c=><col key={c.id} style={{width:widthOf(c)}}/>)}</colgroup><thead><tr>{ordered.map((c,i)=><th key={c.id} data-column={c.id} data-pinned={!!c.pinned} data-target={target?.id===c.id?(target.after?"after":"before"):undefined} data-width={widthOf(c)} style={cellStyle(c)} scope="col" aria-sort={sort?.column===c.id?(sort.direction==="asc"?"ascending":"descending"):undefined}>
 <div className="pi-th-inner"><button type="button" className="pi-icon pi-column-grip" aria-label={"Reorder "+c.label} onPointerDown={e=>down(e,c,"reorder")} onKeyDown={e=>{if(e.key==="ArrowLeft"||e.key==="ArrowRight"){e.preventDefault();const other=ordered[i+(e.key==="ArrowRight"?1:-1)];if(other)reorder(c.id,other.id,e.key==="ArrowRight")}}}><SymbolIcon name="grip"/></button>
 <button type="button" className="pi-column-title" disabled={!onSortChange} onClick={()=>{before.current=positions();onSortChange?.({column:c.id,direction:sort?.column===c.id&&sort.direction==="asc"?"desc":"asc"})}}>{c.label}{sort?.column===c.id&&<span aria-hidden="true">{sort.direction==="asc"?" ↑":" ↓"}</span>}</button>
 <button type="button" className="pi-icon pi-column-pin" aria-label={(c.pinned?"Unpin ":"Pin ")+c.label} aria-pressed={!!c.pinned} onClick={()=>{before.current=positions();onColumnsChange(columns.map(col=>col.id===c.id?{...col,pinned:!col.pinned}:col))}}><SymbolIcon name="pin"/></button>
 <div role="separator" className="pi-column-resize" aria-label={"Resize "+c.label} aria-orientation="vertical" aria-valuemin={c.minWidth??64} aria-valuemax={c.maxWidth??320} aria-valuenow={widthOf(c)} tabIndex={0} onPointerDown={e=>down(e,c,"resize")} onKeyDown={e=>{if(e.key==="ArrowLeft"||e.key==="ArrowRight"){e.preventDefault();resize(c.id,widthOf(c)+(e.key==="ArrowLeft"?-10:10))}}}/>
 </div></th>)}</tr></thead><tbody>{sorted.map(row=><tr key={row.id} data-row={row.id}>{ordered.map(c=><td key={c.id} data-column={c.id} data-pinned={!!c.pinned} style={cellStyle(c)}>{renderCell?renderCell(row,c):row.cells[c.id]}</td>)}</tr>)}</tbody></table>{ghost&&<div className="pi-column-ghost" aria-hidden="true" style={{transform:"translate("+ghost.x+"px,"+ghost.y+"px)"}}><SymbolIcon name="grip"/>{ghost.label}</div>}</div><div className="pi-table-foot">Drag headers to reorder · pin to keep visible</div></Frame>
}

export type UndoOperation<T>={id:string;label:string;apply:(state:T)=>T;reverse:(state:T)=>T};
/** One pending transaction. The inverse operates on current state, not a stale snapshot. */
export function useTransactionalUndo<T>(initial:T){
 const [store,setStore]=useState<{value:T;pending:UndoOperation<T>|null}>({value:initial,pending:null});
 return {value:store.value,pending:store.pending,transact:(operation:UndoOperation<T>)=>setStore(s=>({value:operation.apply(s.value),pending:operation})),undo:()=>setStore(s=>s.pending?{value:s.pending.reverse(s.value),pending:null}:s),dismiss:()=>setStore(s=>({...s,pending:null})),reset:(value:T)=>setStore({value,pending:null})}
}
export type TransactionalUndoProps=Styled&{transaction:{id:string;label:string}|null;onUndo:()=>void;onDismiss?:()=>void;idle?:ReactNode;undoLabel?:string};
/** A restrained, in-flow notification. No countdown, floating toast, or fake action. */
export function TransactionalUndo({transaction,onUndo,onDismiss,idle,undoLabel="Undo",className="",style}:TransactionalUndoProps){
 const still=useReducedMotion();
 return <div className={"pi-undo-slot "+className} style={style} data-pending={transaction?.id??""}><AnimatePresence initial={false} mode="sync">
 {transaction?<motion.div key={transaction.id} className="pi-undo-line" initial={still?false:{opacity:0,y:5}} animate={{opacity:1,y:0}} exit={{opacity:0,y:-4,pointerEvents:"none",transition:{duration:still?0:.12,ease:"easeOut"}}} transition={still?{duration:0}:{duration:.16,ease:[.2,.8,.2,1]}}><span className="pi-undo-message" role="status"><span>{transaction.label}</span></span><button type="button" className="pi-undo-action" onClick={onUndo}><SymbolIcon name="undo"/>{undoLabel}</button>{onDismiss&&<button type="button" className="pi-icon pi-undo-dismiss" aria-label="Dismiss undo" onClick={onDismiss}><SymbolIcon name="close"/></button>}</motion.div>:<motion.div key="idle" className="pi-undo-idle" initial={false} animate={{opacity:1}} exit={{opacity:0}} transition={{duration:still?0:.12}}>{idle}</motion.div>}
 </AnimatePresence></div>
}
