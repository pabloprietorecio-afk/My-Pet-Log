import './case-badge.css'
import {IconDevice,IconLink} from './icons'

export function CaseBadge({shared=false,plural=false}:{shared?:boolean;plural?:boolean}){
 const label=shared?(plural?'Fichas compartidas':'Ficha compartida'):(plural?'Fichas locales':'Ficha local')
 return <span className={'case-badge '+(shared?'case-shared':'case-local')}>
  {shared?<IconLink/>:<IconDevice/>}{label}
 </span>
}
