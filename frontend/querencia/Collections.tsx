"use client";
import {useId,useState,useMemo,useEffect,useRef} from "react";
import type {ReactNode,CSSProperties} from "react";
import * as Radix from "@radix-ui/react-popover";
import {Button,TextField} from "./Primitives";
import "./collections.css";

export function Popover({label,children,disabled=false}:{label:ReactNode;children:ReactNode;disabled?:boolean}){
 return <Radix.Root><Radix.Trigger asChild><Button disabled={disabled}>{label}<span aria-hidden="true">⌄</span></Button></Radix.Trigger><Radix.Content sideOffset={6} collisionPadding={12} className="q-pop" aria-label={typeof label==="string"?label:"Options"}>{children}</Radix.Content></Radix.Root>
}
export type Choice={value:string;label:string};
export function MultiSelect({label,choices,value,onChange}:{label:string;choices:readonly Choice[];value:readonly string[];onChange:(v:string[])=>void}){
 const [query,setQuery]=useState("");const filtered=choices.filter(c=>c.label.toLowerCase().includes(query.toLowerCase()));
 const summary=value.length===0?"All":value.length===1?choices.find(c=>c.value===value[0])?.label??value[0]:value.length+" selected";
 return <Popover label={label+": "+summary}><div className="q-choices"><TextField label={"Search "+label.toLowerCase()} type="search" value={query} onChange={e=>setQuery(e.currentTarget.value)}/><div className="q-choice-list">{filtered.length?filtered.map(c=><label key={c.value}><input type="checkbox" checked={value.includes(c.value)} onChange={e=>onChange(e.currentTarget.checked?[...value,c.value]:value.filter(v=>v!==c.value))}/>{c.label}</label>):<span>No matches</span>}</div><Button size="sm" variant="ghost" onClick={()=>{setQuery("");onChange([])}}>Clear selection</Button></div></Popover>
}
export type DateInterval={from:string;to:string};
export function DateRange({value,onChange,min,max,presets=[]}:{value:DateInterval;onChange:(v:DateInterval)=>void;min?:string;max?:string;presets?:readonly {label:string;value:DateInterval}[]}){
 const [from,setFrom]=useState(value.from),[to,setTo]=useState(value.to);useEffect(()=>{setFrom(value.from);setTo(value.to)},[value.from,value.to]);
 const valid=from&&to&&from<=to&&(!min||from>=min)&&(!max||to<=max);
 return <Popover label={value.from===value.to?value.from:value.from+" → "+value.to}><div className="q-choices"><div className="q-date-presets">{presets.map(p=><Button key={p.label} size="sm" onClick={()=>onChange(p.value)}>{p.label}</Button>)}</div><TextField label="From" type="date" min={min} max={max} value={from} onChange={e=>setFrom(e.currentTarget.value)}/><TextField label="To" type="date" min={from||min} max={max} value={to} onChange={e=>setTo(e.currentTarget.value)}/><Button variant="primary" disabled={!valid} onClick={()=>onChange({from,to})}>Apply range</Button></div></Popover>
}
export type TableColumn<T>={id:string;label:string;cell:(row:T)=>ReactNode;sortValue?:(row:T)=>number|string;numeric?:boolean};
export function DataTable<T>({caption,rows,columns,rowKey,dense=false}:{caption:string;rows:readonly T[];columns:readonly TableColumn<T>[];rowKey:(row:T)=>string;dense?:boolean}){
 const [sort,setSort]=useState<{id:string;asc:boolean}|null>(null);
 const sorted=useMemo(()=>{const col=columns.find(c=>c.id===sort?.id);if(!sort||!col?.sortValue)return rows;return [...rows].sort((a,b)=>{const x=col.sortValue!(a),y=col.sortValue!(b);return (typeof x==="number"&&typeof y==="number"?x-y:String(x).localeCompare(String(y)))*(sort.asc?1:-1)})},[rows,columns,sort]);
 return <div className="q-table-wrap"><table className="q-table" data-dense={dense||undefined}><caption className="q-sr">{caption}</caption><thead><tr>{columns.map(c=><th key={c.id} scope="col" data-numeric={c.numeric||undefined} aria-sort={c.sortValue?(sort?.id===c.id?(sort.asc?"ascending":"descending"):"none"):undefined}>{c.sortValue?<button type="button" onClick={()=>setSort(s=>({id:c.id,asc:s?.id===c.id?!s.asc:true}))}>{c.label}<span aria-hidden="true">{sort?.id===c.id?(sort.asc?" ↑":" ↓"):" ↕"}</span></button>:c.label}</th>)}</tr></thead><tbody>{sorted.map(r=><tr key={rowKey(r)}>{columns.map(c=><td key={c.id} data-numeric={c.numeric||undefined}>{c.cell(r)}</td>)}</tr>)}</tbody></table>{!rows.length&&<p>No results</p>}</div>
}
export type BreakdownItem={id:string;label:string;value:number;color:string;description?:string};
export function Breakdown({items,label="Value breakdown",format=String}:{items:readonly BreakdownItem[];label?:string;format?:(v:number)=>string}){
 const id=useId();const [pressed,setPressed]=useState<string|null>(null),[hover,setHover]=useState<string|null>(null),[focus,setFocus]=useState<string|null>(null);
 const data=items.filter(i=>Number.isFinite(i.value)&&i.value>0),total=data.reduce((s,i)=>s+i.value,0),selected=data.find(i=>i.id===(hover??focus??pressed));
 return <div className="q-breakdown" aria-label={label}><div className="q-breakdown-bar" aria-hidden="true" onMouseLeave={()=>setHover(null)}>{data.map(i=><span key={i.id} style={{flexBasis:i.value/total*100+"%",background:i.color,opacity:selected&&selected.id!==i.id?0.35:1}} onMouseEnter={()=>setHover(i.id)}/>)}</div><ul onMouseLeave={()=>setHover(null)}>{data.map(i=><li key={i.id}><button type="button" aria-pressed={pressed===i.id} aria-describedby={id+"-"+i.id} onMouseEnter={()=>setHover(i.id)} onFocus={()=>setFocus(i.id)} onBlur={()=>setFocus(null)} onClick={()=>setPressed(p=>p===i.id?null:i.id)} onKeyDown={e=>{if(e.key==="Escape"){setPressed(null);setHover(null);setFocus(null)}}}><i style={{background:i.color}} aria-hidden="true"/><span>{i.label}</span><b>{format(i.value)}</b></button><span className="q-sr" id={id+"-"+i.id}>{i.description??i.label}</span></li>)}</ul><p>{selected?selected.description??selected.label:data.length?"Total: "+format(total):"No values reported"}</p></div>
}
export function Navigation({label,items,current}:{label:string;items:readonly {id:string;label:string;href:string;icon?:ReactNode}[];current?:string}){
 return <nav className="q-nav" aria-label={label}>{items.map(i=><a key={i.id} href={i.href} aria-current={current===i.id?"page":undefined}>{i.icon}{i.label}</a>)}</nav>
}
