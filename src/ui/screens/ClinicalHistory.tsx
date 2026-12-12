import {useState} from 'react'
import {Link,Navigate,useParams} from 'react-router-dom'
import {usePet} from '../../data/hooks'
import {EmergencyCard} from '../EmergencyCard'
import {ClinicalTimeline} from '../ClinicalTimeline'
import {Avatar} from '../components'
import {IconBack} from '../icons'
import {tl} from '../../i18n'
export function ClinicalHistory(){
 const {petId}=useParams(),pet=usePet(petId),[emergency,setEmergency]=useState(false)
 if(pet===undefined)return null
 if(!pet)return <Navigate to="/" replace/>
 return <div className="app clinical-app"><header className="topbar"><Link to={`/pet/${pet.id}/mas`} className="icon-btn" aria-label={tl('Volver')}><IconBack/></Link><Avatar pet={pet}/><h1>{tl('Historia clínica de {0}',pet.name)}</h1></header><main className="screen"><div className="health-scroll"><button className="btn block" onClick={()=>setEmergency(true)}>{tl('Ficha de urgencias')}</button><ClinicalTimeline pet={pet}/></div></main>{emergency&&<EmergencyCard pet={pet} onClose={()=>setEmergency(false)}/>}</div>
}
