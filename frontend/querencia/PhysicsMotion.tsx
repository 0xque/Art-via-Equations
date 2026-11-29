"use client";
import {useEffect,useId,useRef,useState,useMemo} from "react";
import type {CSSProperties,ReactNode,PointerEvent as ReactPointerEvent,KeyboardEvent} from "react";
import {DEFAULT_SPRING,SPRING_PRESETS,springStep,springSettled,springResponse,normalizeSpring,type SpringConfig,type SpringState} from "./spring-physics";
import "./physics-motion.css";
export {DEFAULT_SPRING,SPRING_PRESETS,springStep,springResponse} from "./spring-physics";
export type {SpringConfig,SpringState} from "./spring-physics";
type Styled={className?:string;style?:CSSProperties};
const clamp=(v:number,min=0,max=1)=>Math.min(max,Math.max(min,v));
const lerp=(a:number,b:number,t:number)=>a+(b-a)*t;
const css=(vars:Record<string,string|number>):CSSProperties=>vars as CSSProperties;
function useReduced(){
 const [value,setValue]=useState(false);
 useEffect(()=>{const m=matchMedia("(prefers-reduced-motion: reduce)");const change=()=>setValue(m.matches);change();m.addEventListener("change",change);return()=>m.removeEventListener("change",change)},[]);
 return value;
}
/** Retargeting never resets the current position or velocity. RAF runs only while unsettled. */
export function useSpringVector(target:readonly number[],config:SpringConfig=DEFAULT_SPRING,immediate=false){
 const states=useRef<SpringState[]>(target.map(position=>({position,velocity:0})));
 const [values,setValues]=useState<number[]>(()=>[...target]);const reduced=useReduced();
 const key=target.join(",");
 const settings=useRef(config);settings.current=config;
 useEffect(()=>{
  let frame=0,last=performance.now();
  if(states.current.length!==target.length)states.current=target.map(position=>({position,velocity:0}));
  const snap=()=>{states.current=target.map(position=>({position,velocity:0}));setValues([...target])};
  if(reduced||immediate){snap();return}
  const run=(now:number)=>{
   const dt=Math.max(0,(now-last)/1000);last=now;let moving=false;
   states.current=states.current.map((s,i)=>{const next=springStep(s,target[i],dt,settings.current);if(springSettled(next,target[i]))return {position:target[i],velocity:0};moving=true;return next});
   setValues(states.current.map(s=>s.position));if(moving)frame=requestAnimationFrame(run);
  };
  if(states.current.every((s,i)=>springSettled(s,target[i])))snap();else frame=requestAnimationFrame(run);
  return()=>cancelAnimationFrame(frame);
 },[key,reduced,immediate,config.stiffness,config.damping,config.mass]);
 return values.length===target.length?values:[...target];
}
export type InterruptibleCardProps=Styled&{expanded:boolean;onExpandedChange:(value:boolean)=>void;title:ReactNode;subtitle?:ReactNode;artwork:ReactNode;children?:ReactNode;actions?:ReactNode;spring?:SpringConfig;collapsedWidth?:number;expandedWidth?:number;collapsedHeight?:number;expandedHeight?:number;label?:string};
/** One physical surface, not a crossfade between two cards. Content is caller-owned. */
export function InterruptibleCard({expanded,onExpandedChange,title,subtitle,artwork,children,actions,spring=DEFAULT_SPRING,collapsedWidth=190,expandedWidth=360,collapsedHeight=92,expandedHeight=252,label="Card details",className="",style}:InterruptibleCardProps){
 const [p]=useSpringVector([expanded?1:0],spring),t=clamp(p),id=useId();
 const w=lerp(collapsedWidth,expandedWidth,t),h=lerp(collapsedHeight,expandedHeight,t);
 return <div className={"pm pm-card "+className} style={{...style,...css({"--pm-card-w":w+"px","--pm-card-h":h+"px","--pm-thumb-w":lerp(72,expandedWidth-24,t)+"px","--pm-thumb-h":lerp(72,130,t)+"px","--pm-title-left":lerp(94,12,t)+"px","--pm-title-top":lerp(24,151,t)+"px","--pm-title-size":lerp(13,18,t)+"px","--pm-details":clamp((t-.52)/.48),"--pm-arrow":clamp(1-t*2)})}} data-progress={p.toFixed(5)}>
  <div className="pm-card-art" aria-hidden="true">{artwork}</div>
  <div className="pm-card-title"><b>{title}</b>{subtitle&&<small>{subtitle}</small>}</div>
  <button type="button" className="pm-card-toggle" aria-label={label} aria-expanded={expanded} aria-controls={id} onClick={()=>onExpandedChange(!expanded)}><svg width="14" height="14" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.45" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={expanded?"M14 6 6 14M6 7v7h7":"M6 14 14 6M7 6h7v7"}/></svg></button>
  <div className="pm-card-detail" id={id} inert={!expanded} aria-hidden={!expanded}>{children}<div className="pm-card-actions">{actions}</div></div>
 </div>
}
export type ToolbarMode="compact"|"toolbar"|"panel";
export type MorphTool={id:string;label:string;icon:ReactNode;disabled?:boolean};
export type MorphToolbarProps=Styled&{mode:ToolbarMode;onModeChange:(mode:ToolbarMode)=>void;tools:readonly MorphTool[];selected?:string;onSelect:(id:string)=>void;children?:ReactNode;label?:string;spring?:SpringConfig;compactWidth?:number;toolbarWidth?:number;panelWidth?:number;panelHeight?:number};
/** The same tool buttons survive all three states. Only the surface geometry changes. */
export function MorphToolbar({mode,onModeChange,tools,selected,onSelect,children,label="Tools",spring=DEFAULT_SPRING,compactWidth=98,toolbarWidth=220,panelWidth=280,panelHeight=142,className="",style}:MorphToolbarProps){
 const [a,b]=useSpringVector([mode==="compact"?0:1,mode==="panel"?1:0],spring);
 const x=clamp(a),y=clamp(b),id=useId();
 const w=lerp(lerp(compactWidth,toolbarWidth,x),panelWidth,y),h=lerp(lerp(40,48,x),panelHeight,y);
 return <div className={"pm pm-toolbar "+className} style={{...style,...css({"--pm-tools-width":w+"px","--pm-tools-height":h+"px","--pm-tools-open":x,"--pm-panel-open":clamp((y-.18)/.82),"--pm-compact":clamp(1-x*2)})}} data-mode={mode} data-progress={a.toFixed(5)+","+b.toFixed(5)}>
  <div className="pm-tools-row" role="toolbar" aria-label={label}>
   {tools.map((tool,i)=><button key={tool.id} type="button" aria-label={tool.label} title={tool.label} aria-pressed={selected===tool.id} disabled={tool.disabled||mode==="compact"&&i>0} className="pm-tool" data-first={i===0} style={i===0?undefined:{opacity:clamp((x-.18)/.82),pointerEvents:mode==="compact"?"none":undefined}} tabIndex={mode==="compact"&&i>0?-1:undefined} onClick={()=>{onSelect(tool.id);if(mode==="compact")onModeChange("toolbar")}}>{tool.icon}</button>)}
   <button type="button" className="pm-compact-label" aria-label={"Expand "+label} tabIndex={mode==="compact"?0:-1} inert={mode!=="compact"} onClick={()=>onModeChange("toolbar")}>{label}</button>
   {children&&<><span className="pm-tool-sep" aria-hidden="true"/><button className="pm-tool pm-panel-toggle" type="button" aria-label="Tool settings" aria-expanded={mode==="panel"} aria-controls={id} tabIndex={mode==="compact"?-1:undefined} disabled={mode==="compact"} onClick={()=>onModeChange(mode==="panel"?"toolbar":"panel")}><svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" aria-hidden="true"><path d="M4 7h16M4 17h16M9 4v6M15 14v6"/></svg></button></>}
  </div>
  {children&&<div className="pm-tool-panel" id={id} inert={mode!=="panel"} aria-hidden={mode!=="panel"}>{children}</div>}
 </div>
}
export type DockItem={id:string;label:string;icon:ReactNode;disabled?:boolean};
export type ProximityDockProps=Styled&{items:readonly DockItem[];selected?:string;onSelect?:(id:string)=>void;radius?:number;baseSize?:number;magnification?:number;spring?:SpringConfig;label?:string};
export function ProximityDock({items,selected,onSelect,radius=106,baseSize=38,magnification=1.8,spring={stiffness:350,damping:27,mass:.7},label="Dock",className="",style}:ProximityDockProps){
 const host=useRef<HTMLDivElement>(null),buttons=useRef<(HTMLButtonElement|null)[]>([]),[available,setAvailable]=useState(420),[pointer,setPointer]=useState<number|null>(null),[focus,setFocus]=useState<number|null>(null);
 const safeMag=clamp(magnification,1,2.6),safeRadius=clamp(radius,20,500);
 useEffect(()=>{const el=host.current;if(!el)return;const ro=new ResizeObserver(()=>setAvailable(el.clientWidth));ro.observe(el);setAvailable(el.clientWidth);return()=>ro.disconnect()},[]);
 const n=Math.max(1,items.length),gap=6;
 // Reserve space for a magnified neighborhood and keep all targets inside the container.
 const unit=Math.max(18,Math.min(baseSize,(available-22-gap*(n-1))/(n+Math.min(n,3)*(safeMag-1))));
 const restWidth=n*unit+(n-1)*gap,restLeft=(available-restWidth)/2;
 const focal=focus!==null?restLeft+(unit+gap)*focus+unit/2:pointer;
 const targets=items.map((_,i)=>{const center=restLeft+i*(unit+gap)+unit/2;return focal===null?1:1+(safeMag-1)*Math.exp(-.5*((center-focal)/(safeRadius*.43))**2)});
 const scales=useSpringVector(targets,spring);
 const sum=scales.reduce((s,v)=>s+unit*Math.max(1,v),0)+gap*(n-1)+16,fit=Math.min(1,Math.max(1,available-2)/Math.max(1,sum));
 const nearest=focal===null?-1:Math.max(0,Math.min(n-1,Math.round((focal-restLeft-unit/2)/(unit+gap))));
 function move(e:ReactPointerEvent){if(e.pointerType==="touch")return;const b=host.current?.getBoundingClientRect();if(b){setFocus(null);setPointer(e.clientX-b.left)}}
 function keys(e:KeyboardEvent<HTMLButtonElement>,i:number){if(!["ArrowLeft","ArrowRight","Home","End"].includes(e.key))return;e.preventDefault();const enabled=items.map((item,j)=>!item.disabled?j:-1).filter(j=>j>=0);if(!enabled.length)return;const at=enabled.indexOf(i),next=e.key==="Home"?enabled[0]:e.key==="End"?enabled.at(-1)!:enabled[(at+(e.key==="ArrowRight"?1:-1)+enabled.length)%enabled.length];buttons.current[next]?.focus()}
 return <div ref={host} className={"pm-dock-host "+className} style={style} onPointerMove={move} onPointerLeave={()=>setPointer(null)} onBlur={e=>{if(!e.currentTarget.contains(e.relatedTarget))setFocus(null)}}>
  <div className="pm pm-dock" role="toolbar" aria-label={label} style={{gap}}>
   {items.map((item,i)=>{const scale=Math.max(1,scales[i]??1),size=unit*scale*fit,hot=nearest===i&&(pointer!==null||focus!==null);return <button ref={el=>{buttons.current[i]=el}} key={item.id} type="button" disabled={item.disabled} aria-label={item.label} aria-pressed={selected===item.id} className="pm-dock-button" data-scale={scale.toFixed(4)} style={{width:size,height:size,"--pm-dock-icon":Math.max(12,size*.43)+"px","--pm-dock-glow":clamp((scale-1)/(safeMag-1||1))} as CSSProperties} onFocus={()=>{setPointer(null);setFocus(i)}} onKeyDown={e=>keys(e,i)} onClick={()=>onSelect?.(item.id)}>{item.icon}<span className="pm-dock-tip" aria-hidden="true" data-visible={hot}>{item.label}</span><i className="pm-dock-dot" aria-hidden="true"/></button>})}
  </div>
 </div>
}
type Particle={x:number;y:number;dx:SpringState;dy:SpringState;heat:SpringState};
export type ReactiveFieldProps=Styled&{mode?:"repel"|"attract";radius?:number;strength?:number;spacing?:number;dotRadius?:number;color?:string;background?:string;spring?:SpringConfig;label?:string};
/** Canvas-only particle renderer; no per-frame React updates or permanent idle loop. */
export function ReactiveField({mode="repel",radius=112,strength=34,spacing=17,dotRadius=1.3,color="#eeeeef",background="#19191c",spring={stiffness:190,damping:21,mass:1},label="Interactive particle field",className="",style}:ReactiveFieldProps){
 const ref=useRef<HTMLCanvasElement>(null),point=useRef<{x:number;y:number}|null>(null),keyboard=useRef({x:0,y:0}),wake=useRef<()=>void>(()=>{}),options=useRef({mode,radius,strength,dotRadius,color,background,spring});options.current={mode,radius,strength,dotRadius,color,background,spring};
 const reduced=useReduced();
 useEffect(()=>{
  const canvas=ref.current,ctx=canvas?.getContext("2d");if(!canvas||!ctx)return;
  let particles:Particle[]=[],w=0,h=0,frame=0,last=0,visible=true;
  const init=()=>{cancelAnimationFrame(frame);frame=0;last=0;const r=canvas.getBoundingClientRect();w=r.width;h=r.height;if(!w||!h)return;const dpr=Math.min(2,window.devicePixelRatio||1);canvas.width=Math.round(w*dpr);canvas.height=Math.round(h*dpr);ctx.setTransform(dpr,0,0,dpr,0,0);particles=[];const step=clamp(spacing,8,60),cols=Math.max(1,Math.floor((w-24)/step)),rows=Math.max(1,Math.floor((h-24)/step)),ox=(w-(cols-1)*step)/2,oy=(h-(rows-1)*step)/2;for(let i=0;i<cols;i++)for(let j=0;j<rows;j++)particles.push({x:ox+i*step,y:oy+j*step,dx:{position:0,velocity:0},dy:{position:0,velocity:0},heat:{position:0,velocity:0}});keyboard.current={x:w/2,y:h/2};paint(0)};
  function paint(now:number){frame=0;const dt=last&&now?Math.min(.06,Math.max(0,(now-last)/1000)):1/60;last=now;const o=options.current,rad=clamp(o.radius,10,600),str=clamp(o.strength,0,150);let moving=false;ctx!.clearRect(0,0,w,h);ctx!.fillStyle=o.background;ctx!.fillRect(0,0,w,h);
   const cursor=point.current;
   for(const p of particles){const vx=cursor?p.x-cursor.x:0,vy=cursor?p.y-cursor.y:0,dist=Math.hypot(vx,vy),f=cursor?Math.max(0,1-dist/rad):0,weight=f*f*(3-2*f),dir=o.mode==="repel"?1:-1,amount=reduced?0:dir*str*weight,tx=dist>.0001?vx/dist*amount:0,ty=dist>.0001?vy/dist*amount:0;
    const advance=(s:SpringState,t:number)=>{if(reduced)return {position:t,velocity:0};const next=springStep(s,t,dt,o.spring);if(springSettled(next,t,.015))return {position:t,velocity:0};moving=true;return next};
    p.dx=advance(p.dx,tx);p.dy=advance(p.dy,ty);p.heat=advance(p.heat,weight);
    const heat=clamp(p.heat.position);ctx!.globalAlpha=.22+.78*heat;ctx!.fillStyle=o.color;ctx!.beginPath();ctx!.arc(p.x+p.dx.position,p.y+p.dy.position,Math.max(.4,o.dotRadius*(1+1.7*heat)),0,Math.PI*2);ctx!.fill();
   }ctx!.globalAlpha=1;
   if(cursor){ctx!.strokeStyle=o.color;ctx!.globalAlpha=.13;ctx!.setLineDash([3,6]);ctx!.beginPath();ctx!.arc(cursor.x,cursor.y,rad,0,Math.PI*2);ctx!.stroke();ctx!.setLineDash([]);ctx!.globalAlpha=1}
   canvas!.dataset.active=String(!!cursor);canvas!.dataset.displacement=String(Math.max(0,...particles.map(p=>Math.hypot(p.dx.position,p.dy.position))).toFixed(3));if(moving&&visible)frame=requestAnimationFrame(paint)
  }
  wake.current=()=>{if(visible&&!frame){last=performance.now();frame=requestAnimationFrame(paint)}};
  const ro=new ResizeObserver(init);ro.observe(canvas);const io=new IntersectionObserver(([entry])=>{visible=entry.isIntersecting;if(visible)wake.current();else{cancelAnimationFrame(frame);frame=0}});io.observe(canvas);init();
  return()=>{ro.disconnect();io.disconnect();cancelAnimationFrame(frame);wake.current=()=>{}};
 },[spacing,reduced]);
 useEffect(()=>wake.current(),[mode,radius,strength,dotRadius,color,background,spring.stiffness,spring.damping,spring.mass]);
 function locate(e:ReactPointerEvent<HTMLCanvasElement>){const b=e.currentTarget.getBoundingClientRect();point.current={x:e.clientX-b.left,y:e.clientY-b.top};wake.current()}
 function clear(){point.current=null;wake.current()}
 function keys(e:KeyboardEvent<HTMLCanvasElement>){const moves:Record<string,[number,number]>={ArrowLeft:[-16,0],ArrowRight:[16,0],ArrowUp:[0,-16],ArrowDown:[0,16]};if(e.key==="Escape"){clear();return}if(!moves[e.key])return;e.preventDefault();const b=e.currentTarget.getBoundingClientRect(),[dx,dy]=moves[e.key];keyboard.current={x:clamp(keyboard.current.x+dx,0,b.width),y:clamp(keyboard.current.y+dy,0,b.height)};point.current=keyboard.current;wake.current()}
 return <canvas ref={ref} className={"pm-field "+className} style={{background,...style}} aria-label={label+". Move pointer or use arrow keys; Escape clears."} tabIndex={0} onPointerMove={locate} onPointerDown={e=>{locate(e);if(e.pointerType==="touch")e.currentTarget.setPointerCapture(e.pointerId)}} onPointerLeave={clear} onPointerUp={e=>{if(e.pointerType==="touch")clear()}} onPointerCancel={clear} onBlur={clear} onKeyDown={keys}/>;
}
export type SpringPlaygroundProps=Styled&{config:SpringConfig;onConfigChange:(value:SpringConfig)=>void;initialVelocity?:number;onVelocityChange?:(value:number)=>void;duration?:number;replay?:number;label?:string};
export function SpringPlayground({config,onConfigChange,initialVelocity=0,onVelocityChange,duration=1.65,replay=0,label="Spring response",className="",style}:SpringPlaygroundProps){
 const reduced=useReduced(),[elapsed,setElapsed]=useState(0),[playing,setPlaying]=useState(false),[nonce,setNonce]=useState(0);
 const total=clamp(duration,.25,10),c=normalizeSpring(config),configKey=[c.stiffness,c.damping,c.mass,initialVelocity,total,replay,nonce].join(",");
 useEffect(()=>{let frame=0;const start=performance.now();if(reduced){setElapsed(total);setPlaying(false);return}setElapsed(0);setPlaying(true);const tick=(now:number)=>{if(scrubbing.current)return;const t=Math.min(total,(now-start)/1000);setElapsed(t);if(t<total)frame=requestAnimationFrame(tick);else setPlaying(false)};frame=requestAnimationFrame(tick);return()=>cancelAnimationFrame(frame)},[configKey,reduced]);
 // Scrubbing pauses the same animation; curve and moving object share the analytical response.
 const scrubbing=useRef(false);
 useEffect(()=>{scrubbing.current=false},[configKey]);
 const response=useMemo(()=>Array.from({length:166},(_,i)=>springResponse(total*i/165,c,initialVelocity).position),[c.stiffness,c.damping,c.mass,initialVelocity,total]);
 const min=Math.min(-.12,...response),max=Math.max(1.45,...response)+.03,w=340,h=106,pad=8,plotW=w-pad*2,plotH=h-18;
 const px=(t:number)=>pad+t/total*plotW,py=(v:number)=>pad+(max-v)/(max-min)*plotH;
 const curve=response.map((v,i)=>(i?"L":"M")+px(i/165*total).toFixed(2)+" "+py(v).toFixed(2)).join(" ");
 const current=springResponse(elapsed,c,initialVelocity).position,id=useId().replace(/[^a-z0-9_-]/gi,"");
 const edit=(key:keyof SpringConfig,n:number)=>{if(Number.isFinite(n))onConfigChange(normalizeSpring({...c,[key]:n}))};
 return <section className={"pm pm-spring "+className} style={style} data-response={current.toFixed(5)} data-time={elapsed.toFixed(5)}>
  <div className="pm-spring-head"><span>{label}</span><button type="button" className="pm-spring-replay" aria-label="Replay spring" title="Replay spring" onClick={()=>setNonce(n=>n+1)}>↻</button><output>{elapsed.toFixed(2)} s</output></div>
  <svg className="pm-response" viewBox={"0 0 "+w+" "+(h+12)} role="img" aria-label="Calculated spring displacement over time">
   <defs><clipPath id={"spring-"+id}><rect x="0" y="0" width={px(elapsed)} height={h+12}/></clipPath></defs>
   {[0,.25,.5,.75,1].map(i=><line key={i} x1={px(i*total)} x2={px(i*total)} y1={pad} y2={h-4} stroke="currentColor" opacity=".08"/>)}
   {[0,.5,1,1.5].filter(v=>v<=max).map(v=><line key={v} x1={pad} x2={w-pad} y1={py(v)} y2={py(v)} stroke="currentColor" opacity={v===1?.35:.1} strokeDasharray={v===1?"4 4":undefined}/>)}
   <path d={curve} fill="none" stroke="currentColor" strokeWidth="1.3" opacity=".16"/><path d={curve} fill="none" stroke="currentColor" strokeWidth="1.6" clipPath={"url(#spring-"+id+")"}/><circle cx={px(elapsed)} cy={py(current)} r="3" fill="currentColor"/>
   {[0,1,2,3].map(i=>{const t=i*total/3;return <text key={i} x={px(t)} y={h+7} textAnchor={i===0?"start":i===3?"end":"middle"} fontSize="8" fill="currentColor" opacity=".5">{Number(t.toFixed(2))}s</text>})}
  </svg>
  <div className="pm-spring-track" aria-hidden="true"><i/><span style={{left:(.055+clamp((current-min)/(max-min))*.89)*100+"%"}}/></div>
  <div className="pm-spring-scrub"><input aria-label="Spring time" type="range" min="0" max={total} step=".01" value={elapsed} onChange={e=>{scrubbing.current=true;setPlaying(false);setElapsed(e.currentTarget.valueAsNumber)}}/><span>{playing?"":" "}</span></div>
  <div className="pm-spring-fields">
   <label>Stiffness<input type="number" aria-label="Stiffness" min="1" max="2000" value={c.stiffness} onChange={e=>edit("stiffness",e.currentTarget.valueAsNumber)}/></label>
   <label>Damping<input type="number" aria-label="Damping" min=".1" max="300" step="1" value={c.damping} onChange={e=>edit("damping",e.currentTarget.valueAsNumber)}/></label>
   <label>Mass<input type="number" aria-label="Mass" min=".05" max="20" step=".1" value={c.mass} onChange={e=>edit("mass",e.currentTarget.valueAsNumber)}/></label>
   {onVelocityChange&&<label>Velocity<input type="number" aria-label="Initial velocity" min="-20" max="20" step=".5" value={initialVelocity} onChange={e=>{if(Number.isFinite(e.currentTarget.valueAsNumber))onVelocityChange(clamp(e.currentTarget.valueAsNumber,-20,20))}}/></label>}
  </div>
 </section>
}
