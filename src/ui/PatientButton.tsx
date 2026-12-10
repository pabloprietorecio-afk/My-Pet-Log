import {useEffect,useRef,type ReactNode} from 'react'

export function PatientButton({children,className,selected,selecting,onSelect,onOpen}:{children:ReactNode;className:string;selected:boolean;selecting:boolean;onSelect:()=>void;onOpen:()=>void}){
 const timer=useRef<ReturnType<typeof setTimeout>|undefined>(undefined)
 const start=useRef({x:0,y:0}),held=useRef(false)
 function cancel(){clearTimeout(timer.current)}
 useEffect(()=>cancel,[])
 return <button className={className} aria-pressed={selecting?selected:undefined}
  onPointerDown={e=>{cancel();held.current=false;if(e.button!==0||!e.isPrimary)return
   start.current={x:e.clientX,y:e.clientY};timer.current=setTimeout(()=>{held.current=true;onSelect()},500)}}
  onPointerMove={e=>{if(Math.hypot(e.clientX-start.current.x,e.clientY-start.current.y)>10)cancel()}}
  onPointerUp={cancel} onPointerCancel={cancel} onPointerLeave={cancel}
  onContextMenu={e=>e.preventDefault()} onClick={e=>{
   if(held.current&&e.detail!==0){held.current=false;return}
   if(selecting)onSelect();else onOpen()
  }}>{children}</button>
}
