/** Closed-form damped oscillator. Time is seconds; velocity is units/second. */
export type SpringConfig={stiffness:number;damping:number;mass:number};
export type SpringState={position:number;velocity:number};
export const DEFAULT_SPRING:SpringConfig={stiffness:170,damping:22,mass:1};
export const SPRING_PRESETS={Soft:{stiffness:100,damping:22,mass:1},Bouncy:{stiffness:140,damping:7,mass:1},Snappy:{stiffness:300,damping:30,mass:1}} satisfies Record<string,SpringConfig>;
export function normalizeSpring(config:SpringConfig):SpringConfig{
 const safe=(n:number,min:number,max:number,fallback:number)=>Number.isFinite(n)?Math.min(max,Math.max(min,n)):fallback;
 return {stiffness:safe(config.stiffness,1,2000,170),damping:safe(config.damping,.1,300,22),mass:safe(config.mass,.05,20,1)};
}
export function springStep(state:SpringState,target:number,seconds:number,config:SpringConfig=DEFAULT_SPRING):SpringState{
 const {stiffness:k,damping:c,mass:m}=normalizeSpring(config);
 const t=Math.max(0,Number.isFinite(seconds)?seconds:0),x=state.position-target,v=state.velocity;
 const a=c/(2*m),w2=k/m,d=a*a-w2;
 let y:number,dy:number;
 if(Math.abs(d)<1e-7*Math.max(1,w2)){const b=v+a*x,e=Math.exp(-a*t);y=e*(x+b*t);dy=e*(b-a*(x+b*t))}
 else if(d<0){const w=Math.sqrt(-d),b=(v+a*x)/w,s=Math.sin(w*t),co=Math.cos(w*t),e=Math.exp(-a*t);y=e*(x*co+b*s);dy=e*(-a*(x*co+b*s)-w*x*s+w*b*co)}
 else{const r=Math.sqrt(d),r1=-w2/(a+r),r2=-a-r,b=(v-r2*x)/(r1-r2),q=x-b,e1=Math.exp(r1*t),e2=Math.exp(r2*t);y=b*e1+q*e2;dy=b*r1*e1+q*r2*e2}
 return {position:target+y,velocity:dy};
}
export function springSettled(state:SpringState,target:number,epsilon=.001){return Math.abs(state.position-target)<epsilon&&Math.abs(state.velocity)<epsilon*10}
export function springResponse(seconds:number,config:SpringConfig,initialVelocity=0){return springStep({position:0,velocity:initialVelocity},1,seconds,config)}
