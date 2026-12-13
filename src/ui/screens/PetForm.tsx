import {toLocalDate} from '../../domain/time'
import {PassportForm} from '../Passport'
import type {Scan} from '../../domain/passport'
import {useHealthItems} from '../../data/hooks'
import {useSearchParams} from 'react-router-dom'
import { useState } from 'react'
import { useNavigate, useOutletContext } from 'react-router-dom'
import { repo } from '../../data/instance'
import type { Pet, Sex, Species } from '../../domain/types'
import { fileToSmallDataUrl, pickImage } from '../../platform/photo'
import { Avatar, Field, Seg, Sheet, TagInput, confirmDialog } from '../components'
import { IconTrash } from '../icons'
import { PetIllustration } from '../art/pets'
import { SPECIES, SPECIES_ORDER } from '../../domain/eventTypes'

/** Nombre corto en el selector (el completo va en la etiqueta accesible). */
const SHORT: Record<Species, string> = { other: tl('Otro'), dog: tl('Perro'), cat: tl('Gato'), rabbit: tl('Conejo'), rodent: tl('Hámster'), bird: tl('Pájaro'), reptile: tl('Serpiente') }
import { rememberPet } from '../nav'
import { useUsableHeight } from '../layout'
import { PortraitPicker } from '../PortraitPicker'
import { DictatedBreed } from '../DictatedBreed'
import { DictateField } from '../DictateField'
import { tl } from '../../i18n'

type Part = 'data' | 'health' | 'vet' | 'owner'

/** Alta y edición de la ficha, en tres partes cortas para que nada necesite scroll. `pet` ausente = alta. */
export function PetForm({ pet }: { pet?: Pet }) {
  const usable = useUsableHeight()
  const nav = useNavigate()
  const [part, setPart] = useState<Part>('data')
  const [name, setName] = useState(pet?.name ?? '')
  const [species, setSpecies] = useState<Species>(pet?.species ?? 'dog')
  const [sex, setSex] = useState<Sex>(pet?.sex ?? 'unknown')
  const [animal, setAnimal] = useState(pet?.speciesName ?? '')
  const [breed, setBreed] = useState(pet?.breed ?? '')
  const [birth, setBirth] = useState(pet?.birthDate ?? '')
  const [weight, setWeight] = useState('')
  const [photo, setPhoto] = useState(pet?.photo)
  const [avatarStyle,setAvatarStyle]=useState(pet?.avatarStyle)
  const [choosingIcon,setChoosingIcon]=useState(false)
  const [photoMenu, setPhotoMenu] = useState(false)
  const [ownerName,setOwnerName]=useState(pet?.ownerName??'')
  const [ownerPhone,setOwnerPhone]=useState(pet?.ownerPhone??'')
  const [vetName, setVetName] = useState(pet?.vet.name ?? '')
  const [clinic, setClinic] = useState(pet?.vet.clinic ?? '')
  const [phone, setPhone] = useState(pet?.vet.phone ?? '')
  const [conditions, setConditions] = useState(pet?.conditions ?? [])
  const [allergies, setAllergies] = useState(pet?.allergies ?? [])
  const [notes, setNotes] = useState(pet?.notes ?? '')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

 const [scan,setScan]=useState<Scan>({pet:{},entries:[]})
 function applyScan(result:Scan){
   const next=result.pet
   setScan({pet:{...scan.pet,...next},entries:result.entries})
   if(next.name!==undefined)setName(next.name)
   if(next.species&&next.species!==species){setSpecies(next.species);setAvatarStyle(undefined)}
   if(next.sex)setSex(next.sex)
   if(next.breed!==undefined)setBreed(next.breed)
   if(next.birthDate!==undefined)setBirth(next.birthDate)
   if(next.ownerName!==undefined)setOwnerName(next.ownerName)
   if(next.ownerPhone!==undefined)setOwnerPhone(next.ownerPhone)
   setPart('data')
 }
 const [params]=useSearchParams()
 const [scanInitial,setScanInitial]=useState(params.has("pasaporte"))
 const history=useHealthItems(pet?.id)
  const choosePhoto = async () => {
    setPhotoMenu(false)
    const f = await pickImage()
    if (f) {
      try {
        setPhoto(await fileToSmallDataUrl(f, 512))
      } catch {
        setError(tl('No se pudo leer esa imagen.'))
      }
    }
  }

  const save = async () => {
    if (birth && birth > toLocalDate(new Date())) {
      setPart('data')
      return setError('La fecha de nacimiento no puede ser futura.')
    }
    if (name.length>100) {
      setPart('data')
      return setError('El nombre admite hasta 100 caracteres.')
    }
    if (!name.trim()) {
      setPart('data')
      return setError(tl('Escribe el nombre de tu mascota.'))
    }
    if(species==='other'&&!animal.trim()){
      setPart('data')
      return setError(tl('Indica el tipo de animal.'))
    }
    const w = weight.trim() ? Number(weight.replace(',', '.')) : undefined
    if (w !== undefined && (!Number.isFinite(w) || w <= 0)) {
      setPart('data')
      return setError(tl('El peso no es un número válido.'))
    }
    setBusy(true)
    const data = {
      passport:scan.pet.passport??pet?.passport,
      name: name.trim(),ownerName:ownerName.trim()||undefined,ownerPhone:ownerPhone.trim()||undefined,
      species,
      speciesName: species==='other'?animal.trim():undefined,
      sex,
      breed: breed.trim() || undefined,
      birthDate: birth || undefined,
      photo, avatarStyle,
      vet: { name: vetName.trim() || undefined, clinic: clinic.trim() || undefined, phone: phone.trim() || undefined },
      conditions,
      allergies,
      notes: notes.trim() || undefined,
    }
    try {
      if (pet) {
        await repo.updatePet(pet.id, data,scan.entries)
        nav(`/pet/${pet.id}/hoy`, { replace: true })
      } else {
        const created = await repo.createPet(data, w,scan.entries)
        rememberPet(created.id)
        nav(`/pet/${created.id}/hoy`, { replace: true })
      }
    } catch {
      setError(tl('No se pudo guardar.'))
      setBusy(false)
    }
  }

  const healthCount = conditions.length + allergies.length + (notes.trim() ? 1 : 0)
  const vetCount = [vetName, clinic, phone].filter((x) => x.trim()).length

  // Con barras del sistema altas (Android) o pantallas bajas, el formulario se compacta para no solaparse con el botón.
  const tight = usable < 620
  // En pantallas muy bajas, al crear, la raza (opcional) pasa a la pestaña Salud para que nada quede tapado.
  const breedInHealth = !pet && usable < 530
  const veryShort = usable < 530
  return (
    <>
      <Seg<Part>
        label={tl('Parte de la ficha')}
        value={part}
        onChange={setPart}
        options={[
          { value: 'data', label: tl('Datos') },
          { value: 'owner', label:'Dueño' },
          { value: 'health', label: tl('Salud{0}', healthCount ? ` · ${healthCount}` : '') },
          { value: 'vet', label: tl('Veterinario{0}', vetCount ? ' ✓' : '') },
        ]}
      />

      <div className={`form-area${species==='other'?' has-animal':''}${tight ? ' tight' : ''}`}>
        {part === 'data' && (
          <>
            <PassportForm draft={scan} onApply={applyScan} current={{...pet,...scan.pet,name,species:pet||species!=='dog'?species:undefined,sex,breed,birthDate:birth,ownerName,ownerPhone}} history={history} initial={scanInitial} onDismiss={()=>setScanInitial(false)}/>
            <div className="row" style={{ gap: 'var(--s4)', alignItems: 'flex-end' }}>
              <button
                type="button"
                className="photo-pick"
                onClick={() => (photo ? setPhotoMenu(true) : choosePhoto())}
                aria-label={photo ? tl('Cambiar o quitar la foto') : tl('Añadir foto')}
              >
                <Avatar large pet={{ photo, species, name, breed, speciesName:animal, avatarStyle }} />
                <span className="badge-cam" aria-hidden="true">
                  📷
                </span>
              </button>
              <div className="field" style={{ flex: 1 }}>
                <label htmlFor="p-name" className="lbl">
                  {tl('Nombre')} · {name.length}/100
                </label>
                <DictateField
                  id="p-name" maxLength={100}

                  value={name}
                  onChange={text => {
                    setName(text)
                    setError('')
                  }}
                  autoComplete="off"
                />
              </div>
              {!photo&&<button type="button" className="portrait-edit" onClick={()=>setChoosingIcon(true)}>{tl('Icono')}</button>}
            </div>
            <Field label={tl('Especie: {0}', SHORT[species])}>
              <div className="species-grid" role="radiogroup" aria-label={tl('Especie')}>
                {SPECIES_ORDER.map((sp) => (
                  <button
                    key={sp}
                    type="button"
                    role="radio"
                    aria-checked={species === sp}
                    aria-label={SPECIES[sp].pick}
                    className="species-opt"
                    onClick={() => {if(sp!==species){setSpecies(sp);setBreed('');setAvatarStyle(undefined)}}}
                  >
                    {sp==='other'?<span style={{fontSize:'0.75rem'}}>{tl('Otro')}</span>:<PetIllustration species={sp} size={34} />}
                  </button>
                ))}
              </div>
              {pet && species !== pet.species && (
                <span className="hint">{tl('Tus botones se mantienen. Los propios de esta especie aparecerán ocultos en «Personalizar botones».')}</span>
              )}
            </Field>
            {species==='other' && <Field label={tl('Tipo de animal')}><DictateField id="p-animal" aria-label={tl('Tipo de animal')} maxLength={80} value={animal} onChange={setAnimal}/></Field>}
            <Field label={tl('Sexo')}>
              <Seg<Sex> label={tl('Sexo')} value={sex} onChange={setSex} options={[{ value: 'female', label: tl('Hembra') }, { value: 'male', label: tl('Macho') }, { value: 'unknown', label: tl('No sé') }]} />
            </Field>
            <div className="two">
              <div className="field">
                <label htmlFor="p-birth" className="lbl">
                  {tl('Nacimiento')}
                </label>
                <input id="p-birth" max={toLocalDate(new Date())} className="input" type="date" value={birth} onChange={(e) => setBirth(e.target.value)} />
              </div>
              {pet ? (
                <div className="field">
                  <label htmlFor="p-breed" className="lbl">
                    {tl('Raza')}
                  </label>
                  <DictatedBreed id="p-breed" species={species} animal={animal} value={breed} onChange={setBreed} />
                </div>
              ) : (
                <div className="field">
                  <label htmlFor="p-weight" className="lbl">
                    {tl('Peso (')}{SPECIES[species].weightUnit})
                  </label>
                  <DictateField
                    id="p-weight"

                    inputMode="decimal"
                    value={weight}
                    onChange={text => setWeight(text)}
                    placeholder={SPECIES[species].weightUnit === 'g' ? 'p. ej. 120' : 'p. ej. 4,2'}
                  />
                </div>
              )}
            </div>
            {pet ? (
              veryShort ? null : <p className="hint">{tl('El peso se anota con el botón «Peso»; aquí se muestra siempre el último.')}</p>
            ) : breedInHealth ? null : (
              <div className="field">
                <label htmlFor="p-breed" className="lbl">
                  {tl('Raza (opcional)')}
                </label>
                <DictatedBreed id="p-breed" species={species} animal={animal} value={breed} onChange={setBreed} />
              </div>
            )}
          </>
        )}

        {part === 'health' && (
          <>
            {breedInHealth && (
              <div className="field">
                <label htmlFor="p-breed" className="lbl">
                  {tl('Raza (opcional)')}
                </label>
                <DictatedBreed id="p-breed" species={species} animal={animal} value={breed} onChange={setBreed} />
              </div>
            )}
            <TagInput label={tl('Patologías')} values={conditions} onChange={setConditions} placeholder={tl('p. ej. Insuficiencia renal')} />
            <TagInput label={tl('Alergias')} values={allergies} onChange={setAllergies} placeholder={tl('p. ej. Pollo')} />
            <div className="field" style={{ flex: 1, minHeight: 0 }}>
              <label htmlFor="p-notes" className="lbl">
                {tl('Notas generales')}
              </label>
              <DictateField id="p-notes" multiline grow value={notes} onChange={setNotes} placeholder={tl('Lo que quieras que conste en el informe')} />
            </div>
          </>
        )}

        {part === 'owner' && <div className="field">
              <label htmlFor="owner-name" className="lbl">Nombre del dueño</label>
              <DictateField id="owner-name" value={ownerName} onChange={setOwnerName} maxLength={120}/>
              <label htmlFor="owner-phone" className="lbl">Teléfono del dueño</label>
              <DictateField id="owner-phone" inputMode="tel" value={ownerPhone} onChange={setOwnerPhone} maxLength={32}/>
        </div>}
        {part === 'vet' && (
          <>
            <div className="field">
              <label htmlFor="p-vet" className="lbl">
                {tl('Veterinario')}
              </label>
              <DictateField id="p-vet" value={vetName} onChange={text => setVetName(text)} />
            </div>
            <div className="field">
              <label htmlFor="p-clinic" className="lbl">
                {tl('Clínica')}
              </label>
              <DictateField id="p-clinic" value={clinic} onChange={text => setClinic(text)} />
            </div>
            <div className="field">
              <label htmlFor="p-phone" className="lbl">
                {tl('Teléfono')}
              </label>
              <DictateField id="p-phone" value={phone} onChange={text => setPhone(text)} inputMode="tel" />
            </div>
            <p className="hint">{tl('Estos datos aparecen en la cabecera del informe.')}</p>
          </>
        )}
      </div>

      {error && (
        <p className="error" role="alert" style={{ flex: 'none' }}>
          {error}
        </p>
      )}
      <div className="foot">
        {pet && (
          <button
            className="btn danger"
            aria-label={tl('Eliminar a {0}', pet.name)}
            onClick={async () => {
              const shared = ((await repo.db.meta.get('sync:links'))?.value as { petId: string }[] | undefined)?.some((l) => l.petId === pet.id)
              const msg = shared
                ? tl('{0} está compartida: se eliminará también para los demás dueños. Si solo quieres quitarla de tu móvil, usa antes «Dejar de compartir» en Ajustes → Compartir.', pet.name)
                : tl('¿Eliminar a {0} y todos sus registros de este dispositivo? Haz antes una copia de seguridad si quieres conservarlos.', pet.name)
              if (await confirmDialog(msg)) {
                await repo.deletePet(pet.id)
                nav('/', { replace: true })
              }
            }}
          >
            <IconTrash />
          </button>
        )}
        <button className="btn primary" onClick={save} disabled={busy}>
          {pet ? tl('Guardar ficha') : tl('Crear mascota')}
        </button>
      </div>

      {choosingIcon && <Sheet title={tl('Icono')} onClose={()=>setChoosingIcon(false)}>
        <PortraitPicker pet={{species,breed,speciesName:animal,avatarStyle}} choose={id=>{setAvatarStyle(id);setChoosingIcon(false)}}/>
      </Sheet>}
      {photoMenu && (
        <Sheet title={tl('Foto')} onClose={() => setPhotoMenu(false)}>
          <button className="btn primary block" onClick={choosePhoto}>
            {tl('Elegir otra foto')}
          </button>
          <button
            className="btn danger block"
            onClick={() => {
              setPhoto(undefined)
              setPhotoMenu(false)
            }}
          >
            {tl('Quitar foto')}
          </button>
        </Sheet>
      )}
    </>
  )
}

export function PetFormEdit() {
  const { pet } = useOutletContext<{ pet: Pet }>()
  return <PetForm pet={pet} key={pet.id} />
}
