"use client";
import {useEffect,useId,useLayoutEffect,useMemo,useRef,useState} from "react";
import type {CSSProperties,ReactNode,PointerEvent as PE,KeyboardEvent as KE} from "react";
import {AnimatePresence,motion,useIsPresent,useReducedMotion} from "motion/react";
import {useSpringVector} from "./PhysicsMotion";
import {springStep,springSettled,type SpringConfig,type SpringState} from "./spring-physics";
import "./advanced-interactions.css";

type Styled={className?:string;style?:CSSProperties};
const clamp=(n:number,a=0,b=1)=>Math.min(b,Math.max(a,n));
const spring:SpringConfig={stiffness:250,damping:23,mass:.85};
const snapTransition={type:"spring" as const,stiffness:300,damping:27,mass:.8};
const round=(n:number)=>Number(n.toFixed(6));

export type TextSelection={start:number;end:number;text:string;range:Range};
export type ContextAction={id:string;label:string;icon:ReactNode;pressed?:boolean;disabled?:boolean};
export type ContextualToolbarProps=Styled&{children:ReactNode;actions:readonly ContextAction[];onAction:(id:string,selection:TextSelection)=>void;label?:string};
/** Uses real native selection; actions belong to the caller, not an editor engine. */
export function ContextualToolbar({children,actions,onAction,label="Selection actions",className="",style}:ContextualToolbarProps){
 const root=useRef<HTMLDivElement>(null),content=useRef<HTMLDivElement>(null),bar=useRef<HTMLDivElement>(null);
 const selection=useRef<TextSelection|null>(null),[anchor,setAnchor]=useState<{x:number;y:number;below:boolean}|null>(null);
 const reduced=useReducedMotion(),[width,setWidth]=useState(180);
 useEffect(()=>{
  const el=content.current,host=root.current;if(!el||!host)return;
  function update(){
   const s=window.getSelection();if(!s||s.isCollapsed||!s.rangeCount||!el!.contains(s.anchorNode)||!el!.contains(s.focusNode)){if(bar.current?.contains(document.activeElement))return;selection.current=null;setAnchor(null);return}
   const range=s.getRangeAt(0);const startRange=document.createRange();startRange.selectNodeContents(el!);startRange.setEnd(range.startContainer,range.startOffset);
   const start=startRange.toString().length,text=range.toString(),rects=Array.from(range.getClientRects()).filter(r=>r.width>0&&r.height>0);if(!text.trim()||!rects.length){selection.current=null;setAnchor(null);return}
   const r=range.getBoundingClientRect(),h=host!.getBoundingClientRect();
   selection.current={start,end:start+text.length,text,range:range.cloneRange()};
   const above=r.top-h.top,below=above<44;
   setAnchor({x:r.left+r.width/2-h.left,y:below?r.bottom-h.top+8:above-8,below});
  }
  document.addEventListener("selectionchange",update);window.addEventListener("resize",update);window.addEventListener("scroll",update,true);
  const ro=new ResizeObserver(update);ro.observe(host);
  return()=>{document.removeEventListener("selectionchange",update);window.removeEventListener("resize",update);window.removeEventListener("scroll",update,true);ro.disconnect()};
 },[]);
 useLayoutEffect(()=>{if(!anchor||!bar.current)return;const el=bar.current;const measure=()=>setWidth(el.getBoundingClientRect().width);measure();const ro=new ResizeObserver(measure);ro.observe(el);return()=>ro.disconnect()},[!!anchor,actions.length]);
 const hostWidth=root.current?.clientWidth??320;
 const x=anchor?clamp(anchor.x,Math.min(width/2+4,hostWidth/2),Math.max(hostWidth-width/2-4,hostWidth/2)):0;
 function invoke(id:string){const s=selection.current;if(s)onAction(id,s)}
 function keys(e:KE<HTMLDivElement>){if(e.key==="Escape"){window.getSelection()?.removeAllRanges();selection.current=null;setAnchor(null);content.current?.focus();return}if(e.key==="ArrowLeft"||e.key==="ArrowRight"){const buttons=Array.from(e.currentTarget.querySelectorAll<HTMLButtonElement>("button:not(:disabled)"));const i=buttons.indexOf(document.activeElement as HTMLButtonElement);if(buttons.length){e.preventDefault();buttons[(i+(e.key==="ArrowRight"?1:-1)+buttons.length)%buttons.length].focus()}}}
 return <div ref={root} className={"ai-root ai-context "+className} style={style} data-selection={anchor?"active":"none"}>
  <div ref={content} className="ai-context-content" tabIndex={0}>{children}</div>
  <AnimatePresence>{anchor&&<motion.div key="toolbar" ref={bar} className="ai-context-toolbar" role="toolbar" aria-label={label} initial={reduced?false:{opacity:0,scale:.94}} animate={{left:x,top:anchor.y,opacity:1,scale:1}} exit={{opacity:0,scale:.96}} transition={reduced?{duration:0}:snapTransition} style={{translateX:"-50%",translateY:anchor.below?"0%":"-100%"}} onPointerDown={e=>e.preventDefault()} onKeyDown={keys}>
   {actions.map(action=><button type="button" key={action.id} aria-label={action.label} title={action.label} aria-pressed={action.pressed} disabled={action.disabled} onClick={()=>invoke(action.id)}>{action.icon}</button>)}
  </motion.div>}</AnimatePresence>
 </div>
}

export type ElasticRangeSliderProps=Styled&{value:readonly [number,number];onChange:(range:[number,number])=>void;min?:number;max?:number;step?:number;minGap?:number;label?:string;format?:(n:number)=>string;spring?:SpringConfig};
export function ElasticRangeSlider({value,onChange,min=0,max=100,step=1,minGap=0,label="Range",format=String,spring:config=spring,className="",style}:ElasticRangeSliderProps){
 const span=Math.max(.000001,max-min),unit=Number.isFinite(step)&&step>0?step:1,gap=clamp(minGap,0,span);
 const lo=clamp(value[0],min,max-gap),hi=clamp(value[1],lo+gap,max),values:[number,number]=[lo,hi];
 const track=useRef<HTMLDivElement>(null),drag=useRef<{id:number;index:0|1;offset:number}|null>(null),[active,setActive]=useState<0|1|null>(null),[over,setOver]=useState(0),[last,setLast]=useState<0|1>(1);
 const frame=useRef(0),physics=useRef<SpringState>({position:0,velocity:0}),reduced=useReducedMotion(),labelId=useId();
 function stop(){cancelAnimationFrame(frame.current);frame.current=0}
 useEffect(()=>()=>stop(),[]);
 useEffect(()=>{if(reduced){stop();physics.current={position:0,velocity:0};setOver(0)}},[reduced]);
 const bounds=(index:0|1):[number,number]=>index===0?[min,hi-gap]:[lo+gap,max];
 function update(index:0|1,raw:number){const [a,b]=bounds(index),next=round(clamp(min+Math.round((raw-min)/unit)*unit,a,b));if(next!==values[index])onChange(index===0?[next,hi]:[lo,next])}
 function move(e:PE<HTMLButtonElement>){
  const d=drag.current;if(!d||e.pointerId!==d.id||!track.current)return;
  const r=track.current.getBoundingClientRect(),px=e.clientX-d.offset-r.left,raw=min+px/Math.max(1,r.width)*span,[a,b]=bounds(d.index),legal=clamp(raw,a,b),overflow=(raw-legal)/span*r.width;
  const rubber=reduced?0:Math.sign(overflow)*Math.min(28,Math.abs(overflow)*.34/(1+Math.abs(overflow)/100));
  physics.current={position:rubber,velocity:0};setOver(rubber);update(d.index,raw);
 }
 function down(e:PE<HTMLButtonElement>,index:0|1){if(!e.isPrimary||e.button!==0)return;e.preventDefault();e.currentTarget.focus({preventScroll:true});stop();const r=e.currentTarget.getBoundingClientRect();drag.current={id:e.pointerId,index,offset:e.clientX-(r.left+r.width/2)};setLast(index);setActive(index);e.currentTarget.setPointerCapture(e.pointerId)}
 function release(e:PE<HTMLButtonElement>){if(drag.current?.id!==e.pointerId)return;drag.current=null;setActive(null);stop();if(reduced){setOver(0);return}let prev=performance.now();function tick(now:number){const next=springStep(physics.current,0,Math.max(0,(now-prev)/1000),config);prev=now;if(springSettled(next,0,.01)){physics.current={position:0,velocity:0};setOver(0);frame.current=0;return}physics.current=next;setOver(next.position);frame.current=requestAnimationFrame(tick)}frame.current=requestAnimationFrame(tick)}
 function keys(e:KE<HTMLButtonElement>,index:0|1){const [a,b]=bounds(index);const v=e.key==="Home"?a:e.key==="End"?b:e.key==="ArrowLeft"||e.key==="ArrowDown"?values[index]-unit:e.key==="ArrowRight"||e.key==="ArrowUp"?values[index]+unit:e.key==="PageUp"?values[index]+unit*10:e.key==="PageDown"?values[index]-unit*10:undefined;if(v===undefined)return;e.preventDefault();update(index,v)}
 const pos=(n:number)=>(n-min)/span*100,shift=(i:0|1)=>last===i?over:0;
 return <div className={"ai-root ai-range "+className} style={style} data-low={lo} data-high={hi} data-over={over.toFixed(3)} data-dragging={active!==null}>
  <header><span id={labelId}>{label}</span><output>{format(lo)} – {format(hi)}</output></header>
  <div className="ai-range-track" ref={track} onPointerDown={e=>{if(e.target!==e.currentTarget||!e.isPrimary||e.button!==0)return;const r=e.currentTarget.getBoundingClientRect(),raw=min+(e.clientX-r.left)/Math.max(1,r.width)*span;update(Math.abs(raw-lo)<Math.abs(raw-hi)?0:1,raw)}}>
   <span className="ai-range-fill" style={{left:"calc("+pos(lo)+"% + "+shift(0)+"px)",right:"calc("+(100-pos(hi))+"% - "+shift(1)+"px)"}}/>
   {([0,1] as const).map(i=>{const [a,b]=bounds(i);return <button key={i} type="button" role="slider" className="ai-range-thumb" aria-label={i===0?label+" minimum":label+" maximum"} aria-valuemin={a} aria-valuemax={b} aria-valuenow={values[i]} aria-valuetext={format(values[i])} data-active={active===i} style={{left:"calc("+pos(values[i])+"% + "+shift(i)+"px)",zIndex:last===i?3:2}} onPointerDown={e=>down(e,i)} onPointerMove={move} onPointerUp={release} onPointerCancel={release} onLostPointerCapture={release} onKeyDown={e=>keys(e,i)}><span className="ai-range-bubble" aria-hidden="true">{format(values[i])}</span></button>})}
  </div>
  <div className="ai-range-ticks" aria-hidden="true">{[0,.25,.5,.75,1].map(t=><span key={t}>{format(round(min+span*t))}</span>)}</div>
 </div>
}

export type VariableTypographyProps=Styled&{text:string;minWeight?:number;maxWeight?:number;radius?:number;fontFamily?:string;fontSize?:number|string;showWeights?:boolean;spring?:SpringConfig;letterGap?:number;label?:string};
/** Fixed per-glyph cells, with real variable-font weight interpolation. Caller supplies variable font. */
export function VariableTypography({text,minWeight=200,maxWeight=800,radius=84,fontFamily="inherit",fontSize="clamp(22px, 8cqi, 56px)",showWeights=false,spring:config=spring,letterGap=2,label="Variable typography",className="",style}:VariableTypographyProps){
 const letters=useMemo(()=>{if(typeof Intl.Segmenter==="function")return Array.from(new Intl.Segmenter(undefined,{granularity:"grapheme"}).segment(text),s=>s.segment);return Array.from(text)},[text]);
 const root=useRef<HTMLDivElement>(null),cells=useRef<(HTMLSpanElement|null)[]>([]),[pointer,setPointer]=useState<number|null>(null),[focus,setFocus]=useState<number|null>(null),[centers,setCenters]=useState<number[]>([]),reduced=useReducedMotion();
 const lower=clamp(Math.min(minWeight,maxWeight),1,1000),upper=clamp(Math.max(minWeight,maxWeight),lower,1000);
 useEffect(()=>{const el=root.current;if(!el)return;const measure=()=>{const r=el.getBoundingClientRect();setCenters(cells.current.slice(0,letters.length).map(c=>{const b=c?.getBoundingClientRect();return b?b.left+b.width/2-r.left:0}))};const ro=new ResizeObserver(measure);ro.observe(el);for(const c of cells.current)if(c)ro.observe(c);measure();return()=>ro.disconnect()},[text,fontFamily,fontSize,letterGap]);
 const targets=letters.map((_,i)=>{const x=focus===null?pointer:centers[focus]??null;return x===null||reduced?lower:lower+(upper-lower)*Math.exp(-.5*((x-(centers[i]??0))/Math.max(1,radius*.45))**2)});
 const weights=useSpringVector(targets,config);
 return <div ref={root} className={"ai-root ai-type "+className} style={{...style,fontFamily,fontSize,columnGap:letterGap}} aria-label={label+": "+text} role="group" tabIndex={0} data-text={text} onPointerMove={e=>{if(e.pointerType==="touch")return;setFocus(null);setPointer(e.clientX-e.currentTarget.getBoundingClientRect().left)}} onPointerLeave={()=>setPointer(null)} onBlur={()=>setFocus(null)} onKeyDown={e=>{if(e.key==="ArrowRight"||e.key==="ArrowLeft"){e.preventDefault();setFocus(n=>clamp((n??(e.key==="ArrowRight"?-1:letters.length))+(e.key==="ArrowRight"?1:-1),0,letters.length-1))}else if(e.key==="Escape"){setFocus(null);setPointer(null)}}}>
 {letters.map((c,i)=>{const weight=clamp(weights[i]??lower,lower,upper);return <span ref={el=>{cells.current[i]=el}} className="ai-type-cell" key={i} aria-hidden="true" data-weight={Math.round(weight)}><span className="ai-type-measure" style={{fontWeight:upper,fontVariationSettings:'"wght" '+upper}}>{c===" "?"\u00a0":c}</span><span className="ai-type-letter" style={{fontWeight:weight,fontVariationSettings:'"wght" '+weight}}>{c===" "?"\u00a0":c}</span>{showWeights&&<span className="ai-type-weight"><i style={{width:(weight-lower)/Math.max(1,upper-lower)*100+"%"}}/>{Math.round(weight)}</span>}</span>})}
 </div>
}

export type TimelineClip={id:string;label:string;start:number;end:number;color?:string};
export type TimelineLane={id:string;label:string;clips:readonly TimelineClip[]};
export type TimelineView={start:number;end:number};
export type ZoomableTimelineProps=Styled&{duration:number;lanes:readonly TimelineLane[];viewport:TimelineView;onViewportChange:(view:TimelineView)=>void;playhead:number;onPlayheadChange:(time:number)=>void;minSpan?:number;label?:string;formatTime?:(time:number)=>string};
function niceStep(span:number){const ideal=span/7,base=10**Math.floor(Math.log10(Math.max(.00001,ideal)));return [1,2,5,10].map(x=>x*base).find(x=>x>=ideal)??base*10}
/** One time coordinate system for visible tracks, scrubbing, ticks, and overview. */
export function ZoomableTimeline({duration,lanes,viewport,onViewportChange,playhead,onPlayheadChange,minSpan=6,label="Sequence",formatTime=n=>round(n)+"s",className="",style}:ZoomableTimelineProps){
 const total=Math.max(.0001,duration),minimum=clamp(minSpan,.0001,total),targetSpan=clamp(viewport.end-viewport.start,minimum,total),targetStart=clamp(viewport.start,0,total-targetSpan),t=clamp(playhead,0,total);
 const [panning,setPanning]=useState(false);
 const [animatedStart,animatedEnd]=useSpringVector([targetStart,targetStart+targetSpan],spring,panning);
 const span=clamp(animatedEnd-animatedStart,minimum,total),start=clamp(animatedStart,0,total-span),end=start+span;
 const W=480,X=68,R=10,P=W-X-R,Y=43,H=30,overviewY=Y+H*lanes.length+14,height=overviewY+30,clipId=useId().replace(/[^a-zA-Z0-9_-]/g,"");
 const svg=useRef<SVGSVGElement>(null),gesture=useRef<{id:number;kind:"scrub"|"overview";offset:number;span:number}|null>(null);
 const x=(n:number)=>X+(n-start)/span*P,ox=(n:number)=>X+n/total*P;
 function setView(s:number,length:number){const width=clamp(length,minimum,total),a=clamp(s,0,total-width);onViewportChange({start:round(a),end:round(a+width)})}
 function zoom(factor:number,anchor=t>=targetStart&&t<=targetStart+targetSpan?t:targetStart+targetSpan/2){const width=clamp(targetSpan/factor,minimum,total),ratio=clamp((anchor-targetStart)/targetSpan);setView(anchor-ratio*width,width)}
 function locate(e:PE){const m=svg.current?.getScreenCTM();return m?new DOMPoint(e.clientX,e.clientY).matrixTransform(m.inverse()):null}
 function move(e:PE<SVGRectElement>){const g=gesture.current,p=locate(e);if(!g||g.id!==e.pointerId||!p)return;if(g.kind==="scrub")onPlayheadChange(round(clamp(start+(p.x-X)/P*span,start,end)));else setView((p.x-X)/P*total-g.offset,g.span)}
 function down(e:PE<SVGRectElement>,kind:"scrub"|"overview"){if(!e.isPrimary||e.button!==0)return;const p=locate(e);if(!p)return;e.preventDefault();e.currentTarget.focus({preventScroll:true});const time=(p.x-X)/P*total;if(kind==="overview")setPanning(true);gesture.current={id:e.pointerId,kind,span,offset:kind==="overview"&&time>=start&&time<=end?time-start:span/2};e.currentTarget.setPointerCapture(e.pointerId);move(e)}
 function stop(e:PE){if(gesture.current?.id===e.pointerId){gesture.current=null;setPanning(false)}}
 function keys(e:KE<SVGRectElement>,kind:"scrub"|"overview"){if(e.key==="+"||e.key==="="||e.key==="-"){e.preventDefault();zoom(e.key==="-"?1/1.5:1.5);return}const delta=e.key==="ArrowLeft"?-1:e.key==="ArrowRight"?1:0;if(!delta&&e.key!=="Home"&&e.key!=="End")return;e.preventDefault();if(kind==="overview")setView(e.key==="Home"?0:e.key==="End"?total-span:start+delta*span*.1,span);else onPlayheadChange(round(clamp(e.key==="Home"?start:e.key==="End"?end:t+delta*span/100,start,end)))}
 const step=niceStep(span),ticks=Array.from({length:Math.min(100,Math.ceil(span/step)+2)},(_,i)=>round(Math.ceil(start/step)*step+i*step)).filter(n=>n<=end+.00001);
 const handles={onPointerMove:move,onPointerUp:stop,onPointerCancel:stop,onLostPointerCapture:stop};
 return <div className={"ai-root ai-timeline "+className} style={style} data-start={round(start)} data-end={round(end)} data-playhead={t} data-zoom={(total/span).toFixed(3)}>
 <header><b>{label}</b><span>{formatTime(start)} – {formatTime(end)}</span></header>
 <svg ref={svg} viewBox={"0 0 "+W+" "+height} aria-label={label+" timeline"}>
  <defs><clipPath id={clipId}><rect x={X} y={Y-15} width={P} height={H*lanes.length+15}/></clipPath></defs>
  {ticks.map(n=><g key={n}><line x1={x(n)} x2={x(n)} y1="20" y2={overviewY-8} stroke="currentColor" opacity=".085"/><text x={x(n)} y="15" textAnchor={n===start?"start":n===end?"end":"middle"} fontSize="8.5" fill="currentColor" opacity=".65">{formatTime(n)}</text></g>)}
  {lanes.map((lane,i)=><g key={lane.id}><text x="5" y={Y+H*i+16} fontSize="10" fill="currentColor" opacity=".72">{lane.label}</text><rect x={X} y={Y+H*i+2} width={P} height={H-4} rx="3" fill="var(--color-control-fill,#ffffff03)"/><g clipPath={"url(#"+clipId+")"}>{lane.clips.filter(c=>c.end>start&&c.start<end).map(c=><g key={c.id} data-clip={c.id}><rect x={x(c.start)} y={Y+H*i+6} width={Math.max(.1,x(c.end)-x(c.start))} height={H-12} rx="4" fill={c.color??"light-dark(var(--color-surface-section,#eceef2),#4a4a50)"} stroke="var(--color-border-default,#ffffff18)"/>{x(c.end)-x(c.start)>35&&<text x={Math.max(X+5,x(c.start)+6)} y={Y+H*i+18} fill="var(--color-text-primary,#eee)" fontSize="9">{c.label}</text>}</g>)}</g></g>)}
  {t>=start&&t<=end&&<g pointerEvents="none"><line x1={x(t)} x2={x(t)} y1="28" y2={overviewY-8} stroke="var(--color-action-primary,#ddd)" strokeWidth="1.1"/><rect x={clamp(x(t)-17,X,W-R-34)} y="20" width="34" height="13" rx="3" fill="var(--color-action-primary,#ddd)"/><text x={clamp(x(t)-17,X,W-R-34)+17} y="29" fontSize="8" textAnchor="middle" fill="var(--color-action-on-primary,#202022)">{formatTime(t)}</text></g>}
  <rect className="ai-timeline-scrub" x={X} y="18" width={P} height={overviewY-26} fill="transparent" tabIndex={0} role="slider" aria-label="Timeline playhead" aria-valuemin={start} aria-valuemax={end} aria-valuenow={clamp(t,start,end)} aria-valuetext={formatTime(t)} onPointerDown={e=>down(e,"scrub")} onKeyDown={e=>keys(e,"scrub")} {...handles}/>
  <text x="5" y={overviewY+11} fontSize="8.5" fill="currentColor" opacity=".52">Overview</text>
  <rect x={X} y={overviewY} width={P} height="19" rx="4" fill="light-dark(var(--color-surface-popover,#f4f5f8),#1b1b1d)" stroke="var(--color-border-default,#ffffff15)"/>
  {lanes.map((lane,i)=>lane.clips.map(c=><rect key={lane.id+"-"+c.id} x={ox(clamp(c.start,0,total))} y={overviewY+3+i*13/Math.max(1,lanes.length)} width={Math.max(.5,ox(clamp(c.end,0,total))-ox(clamp(c.start,0,total)))} height={Math.max(1,11/Math.max(1,lanes.length))} rx="1" fill="var(--color-text-tertiary,#77777d)" opacity=".7"/>))}
  <rect className="ai-timeline-view" x={ox(start)} y={overviewY+1} width={span/total*P} height="17" rx="3" fill="var(--color-control-fill,#ffffff12)" stroke="var(--color-border-control,#b1b1b6)" strokeWidth="1"/>
  <rect className="ai-timeline-pan" x={X} y={overviewY-2} width={P} height="23" fill="transparent" tabIndex={0} role="slider" aria-label="Timeline viewport" aria-valuemin={0} aria-valuemax={Math.max(0,total-span)} aria-valuenow={start} aria-valuetext={formatTime(start)+" to "+formatTime(end)} onPointerDown={e=>down(e,"overview")} onKeyDown={e=>keys(e,"overview")} {...handles}/>
 </svg>
 <div className="ai-timeline-controls"><button type="button" aria-label="Zoom timeline out" disabled={targetSpan>=total-.001} onClick={()=>zoom(1/1.5)}>−</button><output>{Math.round(total/span*100)}%</output><button type="button" aria-label="Zoom timeline in" disabled={targetSpan<=minimum+.001} onClick={()=>zoom(1.5)}>+</button></div>
 </div>
}

export type NavigationPage={id:string;label:string};
export type DirectionalNavigationProps=Styled&{pages:readonly NavigationPage[];onBack:()=>void;onNavigate?:(depth:number)=>void;children:ReactNode;label?:string};
/** Controlled breadcrumb stack, with directional enter/exit and inert outgoing panels. */
function NavigationPanel({children,direction,reduced}:{children:ReactNode;direction:number;reduced:boolean}){
 const present=useIsPresent();
 return <motion.div className="ai-nav-panel" aria-hidden={!present} inert={!present} custom={direction} variants={{enter:(d:number)=>({x:reduced?"0%":d>0?"100%":"-30%",opacity:reduced?1:.55}),visible:{x:"0%",opacity:1},exit:(d:number)=>({x:reduced?"0%":d>0?"-30%":"100%",opacity:reduced?0:.5})}} initial="enter" animate="visible" exit="exit" transition={reduced?{duration:0}:snapTransition}>{children}</motion.div>
}
export function DirectionalNavigation({pages,onBack,onNavigate,children,label="Navigation",className="",style}:DirectionalNavigationProps){
 const reduced=!!useReducedMotion(),prev=useRef(pages.length),direction=pages.length<prev.current?-1:pages.length>prev.current?1:1;
 const [travel,setTravel]=useState(1),key=pages.map(p=>p.id).join("/");
 const lastKey=useRef(key),heading=useRef<HTMLElement>(null);
 // On navigation, the current render computes direction; retain it for the exiting panel.
 const d=lastKey.current===key?travel:direction;
 useLayoutEffect(()=>{if(lastKey.current!==key){setTravel(direction);prev.current=pages.length;lastKey.current=key;heading.current?.focus({preventScroll:true})}},[key]);
 return <div className={"ai-root ai-nav "+className} style={style} data-depth={pages.length} data-direction={d>0?"forward":"back"} onKeyDown={e=>{if(pages.length>1&&(e.key==="Escape"||e.altKey&&e.key==="ArrowLeft")){e.preventDefault();onBack()}}}>
  <header ref={heading} tabIndex={-1} aria-label={label}><nav aria-label="Breadcrumb">{pages.map((p,i)=><span key={p.id}>{i>0&&<i aria-hidden="true">›</i>}{i===pages.length-1?<b aria-current="page">{p.label}</b>:<button type="button" onClick={()=>onNavigate?onNavigate(i):onBack()}>{p.label}</button>}</span>)}</nav><button type="button" className="ai-nav-back" aria-label="Navigate back" disabled={pages.length<2} onClick={onBack}><svg width="13" height="13" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"><path d="m11 5-5 5 5 5M6 10h9"/></svg></button></header>
  <div className="ai-nav-body"><AnimatePresence initial={false} custom={d} mode="sync"><NavigationPanel key={key} direction={d} reduced={reduced}>{children}</NavigationPanel></AnimatePresence></div>
 </div>
}
