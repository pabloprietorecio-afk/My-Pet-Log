import { isClinicAppointment } from '../domain/health'
import {importEntries,type Entry} from '../domain/passport'
import Dexie, { type DexieOptions, type Table } from 'dexie'
import type { ProfessionalCase } from './professional'
import { newId } from '../domain/ids'
import { displayLabel, presetIsSymptom, LEGACY_EMOJI, missingBuiltinTypes, seedEventTypes, missingCarePresets } from '../domain/eventTypes'
import { scheduleChanged } from '../domain/schedule'
import {
  SCHEMA_VERSION,
  type DoseLog,
  type Entity,
  type EventType,
  type Expense,
  type HealthItem,
  type ISODateTime,
  type LogEvent,
  type Pet,
  type Settings,
  type Treatment,
} from '../domain/types'
import { toLocalDate } from '../domain/time'
import { lang, tl } from '../i18n'

export class PetLogDB extends Dexie {
  pets!: Table<Pet, string>
  eventTypes!: Table<EventType, string>
  events!: Table<LogEvent, string>
  treatments!: Table<Treatment, string>
  doseLogs!: Table<DoseLog, string>
  expenses!: Table<Expense, string>
  healthItems!: Table<HealthItem, string>
  professionalCases!: Table<ProfessionalCase, string>
  meta!: Table<{ key: string; value: unknown }, string>

  constructor(name = 'petlog', options?: DexieOptions) {
    super(name, options)
    this.version(1).stores({
      pets: 'id, updatedAt',
      eventTypes: 'id, petId, updatedAt',
      events: 'id, petId, typeId, [petId+at], updatedAt',
      treatments: 'id, petId, updatedAt',
      doseLogs: 'id, petId, treatmentId, scheduledAt, [petId+at], updatedAt',
      meta: 'key',
    })
    // v2: gastos y facturas
    this.version(2).stores({ expenses: 'id, petId, [petId+date], updatedAt' })
    this.version(3).stores({ healthItems: 'id, petId, [petId+date], updatedAt' })
    this.version(4).stores({ professionalCases:'id, updatedAt' }).upgrade(async tx=>{
      const legacy=await tx.table('meta').get('professional:cases')
      if(Array.isArray(legacy?.value)){
        const now=new Date().toISOString()
        for(const c of legacy.value)if(c?.id&&c?.snapshot&&Array.isArray(c?.notes))
          await tx.table('professionalCases').put({...c,createdAt:now,updatedAt:now})
        await tx.table('meta').delete('professional:cases')
      }
    })
  }
}

export interface BackupData {
  pets: Pet[]
  eventTypes: EventType[]
  events: LogEvent[]
  treatments: Treatment[]
  doseLogs: DoseLog[]
  /** Desde la v2; las copias antiguas no lo traen. */
  expenses?: Expense[]
  healthItems?: HealthItem[]
  /** Solo archivo local; nunca forma parte de sincronización de cuidadores. */
  professionalCases?: ProfessionalCase[]
}

export interface MergeResult {
  added: number
  updated: number
  skipped: number
}

type NewEntity<T extends Entity> = Omit<T, keyof Entity>

const live = <T extends Entity>(x: T) => !x.deletedAt

/** Normaliza un gasto: textos recortados, importe redondeado a céntimos, moneda en mayúsculas. */
function cleanExpense<T extends Partial<NewEntity<Expense>>>(e: T): T {
  return {
    ...e,
    ...(e.amount !== undefined ? { amount: Math.round(e.amount * 100) / 100 } : {}),
    ...(e.currency !== undefined ? { currency: e.currency.toUpperCase() } : {}),
    ...(e.category !== undefined ? { category: e.category.trim() } : {}),
    ...('vendor' in e ? { vendor: e.vendor?.trim() || undefined } : {}),
    ...('note' in e ? { note: e.note?.trim() || undefined } : {}),
  }
}

export class LocalRepository {
  private listeners = new Set<() => void>()
  constructor(readonly db: PetLogDB) {}

  /** Avisa tras cualquier cambio (lo usa el espejo nativo). */
  subscribe(cb: () => void): () => void {
    this.listeners.add(cb)
    return () => this.listeners.delete(cb)
  }

  /** Avisa a la interfaz de un cambio hecho fuera del repositorio (p. ej. estado de la sincronización). */
  touch() {
    this.notify()
  }

  private notify() {
    for (const l of this.listeners) {
      try {
        l()
      } catch {
        /* un oyente roto no debe romper el guardado */
      }
    }
  }

  private async mutate<T>(fn: () => Promise<T>): Promise<T> {
    const r = await fn()
    this.notify()
    return r
  }

  private stamp<T extends Entity>(input: NewEntity<T>): T {
    const now = new Date().toISOString()
    return { ...input, id: newId(), createdAt: now, updatedAt: now } as unknown as T
  }

  // ── Ajustes ──────────────────────────────────────────────────────────────

  /** Solo lectura (se usa dentro de consultas reactivas, donde no se puede escribir). */
  async getSettings(): Promise<Settings> {
    const row = await this.db.meta.get('settings')
    if (row) return row.value as Settings
    return { theme: 'system', tapMode: 'instant', deviceId: '', schemaVersion: SCHEMA_VERSION }
  }

  /** Crea los ajustes (y el id de dispositivo) la primera vez. */
  async ensureSettings(): Promise<Settings> {
    const row = await this.db.meta.get('settings')
    if (row) return row.value as Settings
    const s: Settings = { theme: 'system', tapMode: 'instant', deviceId: newId(), schemaVersion: SCHEMA_VERSION }
    await this.db.meta.put({ key: 'settings', value: s })
    return s
  }

  /** Sustituye iconos antiguos de los botones de serie (solo si siguen siendo los originales). */
  async migrateLegacyEmoji(): Promise<number> {
    const now = new Date().toISOString()
    let n = 0
    await this.db.eventTypes.toCollection().modify((t) => {
      const preset = t.key === 'custom' && t.preset && presetIsSymptom(t)
      const m = LEGACY_EMOJI[preset ? 'symptom' : t.key]
      if (m && m.from.includes(t.emoji)) {
        // El sol identificaba el valor de fábrica. Respetar ocultaciones manuales y el orden.
        if (t.key === 'temperature' && t.createdAt === t.updatedAt) t.hidden = false
        t.emoji = m.to
        t.updatedAt = now
        n++
      }
    })
    if (n) this.notify()
    return n
  }

  async saveSettings(patch: Partial<Settings>): Promise<Settings> {
    const cur = await this.ensureSettings()
    const next = { ...cur, ...patch, deviceId: cur.deviceId, schemaVersion: SCHEMA_VERSION }
    await this.db.meta.put({ key: 'settings', value: next })
    this.notify()
    return next
  }

  // ── Mascotas ─────────────────────────────────────────────────────────────

  async listPets(): Promise<Pet[]> {
    const all = await this.db.pets.toArray()
    return all.filter(live).sort((a, b) => a.createdAt.localeCompare(b.createdAt))
  }

  async getPet(id: string): Promise<Pet | undefined> {
    const p = await this.db.pets.get(id)
    return p && live(p) ? p : undefined
  }

  /** Crea la mascota con los botones de su especie y, si se indica, su primer peso (en la unidad de su especie). */
  async createPet(input: NewEntity<Pet>, initialWeight?: number, entries:Entry[]=[]): Promise<Pet> {
    return this.mutate(async () => {
      const pet = this.stamp<Pet>(input)
      const standard = seedEventTypes(pet.id, pet.createdAt, pet.species)
      const types = [...standard,...missingCarePresets(pet.id,standard,pet.createdAt,pet.species)]
      await this.db.transaction('rw', this.db.pets, this.db.eventTypes, this.db.events, this.db.healthItems, async () => {
        await this.db.pets.add(pet)
        await this.savePassport(pet.id, entries)
        await this.db.eventTypes.bulkAdd(types)
        if (initialWeight && initialWeight > 0) {
          const wt = types.find((t) => t.key === 'weight')!
          await this.db.events.add(
            this.stamp<LogEvent>({
              petId: pet.id,
              typeId: wt.id,
              at: pet.createdAt,
              value: initialWeight,
              unit: wt.unit ?? 'kg',
            }),
          )
        }
      })
      return pet
    })
  }

  async migrateCarePresets():Promise<void>{
    await this.mutate(()=>this.db.transaction('rw',this.db.pets,this.db.eventTypes,async()=>{
      for(const p of await this.db.pets.toArray()){
        if(!live(p))continue
        const existing=await this.db.eventTypes.where('petId').equals(p.id).toArray()
        const add=missingCarePresets(p.id,existing,new Date().toISOString(),p.species)
        if(add.length)await this.db.eventTypes.bulkAdd(add)
      }
    }))
  }

  private async savePassport(id:string, entries:Entry[]){
    if(!entries.length)return
    const existing=await this.db.healthItems.where('petId').equals(id).toArray()
    for(const row of importEntries(id,existing,entries)){
      this.checkHealthItem(row)
      await this.db.healthItems.add(row)
      await this.ensureHealthFollowup(row)
    }
  }

  async updatePet(id: string, patch: Partial<NewEntity<Pet>>, entries:Entry[]=[]): Promise<Pet> {
    return this.mutate(() => this.db.transaction("rw",this.db.pets,this.db.healthItems,this.db.eventTypes,async () => {
      const cur = await this.db.pets.get(id)
      if (!cur || !live(cur)) throw new Error(tl('Mascota no encontrada'))
      const next = { ...cur, ...patch, updatedAt: new Date().toISOString() }
      await this.db.pets.put(next)
      if (patch.species && patch.species !== cur.species) {
        // Al cambiar de especie se añaden (ocultos) los botones de serie que falten; los del usuario no se tocan.
        const existing = await this.db.eventTypes.where('petId').equals(id).filter((t) => !t.deletedAt).toArray()
        const add = missingBuiltinTypes(id, existing, next.updatedAt, patch.species)
        if (add.length) await this.db.eventTypes.bulkAdd(add)
      }
      await this.savePassport(id,entries)
      return next
    }))
  }

  /** Borrado lógico en cascada: mascota y todo lo suyo. */
  async deletePet(id: string): Promise<void> {
    await this.mutate(async () => {
      const now = new Date().toISOString()
      const mark = { deletedAt: now, updatedAt: now }
      await this.db.transaction(
        'rw',
        [this.db.pets, this.db.eventTypes, this.db.events, this.db.treatments, this.db.doseLogs, this.db.expenses, this.db.healthItems, this.db.professionalCases],
        async () => {
          await this.db.pets.update(id, mark)
          await this.db.expenses.where('petId').equals(id).modify(mark)
          await this.db.healthItems.where('petId').equals(id).modify(mark)
          await this.db.eventTypes.where('petId').equals(id).modify(mark)
          await this.db.events.where('petId').equals(id).modify(mark)
          await this.db.treatments.where('petId').equals(id).modify(mark)
          await this.db.doseLogs.where('petId').equals(id).modify(mark)
        },
      )
    })
  }

  // ── Botones (tipos de evento) ────────────────────────────────────────────

  async listEventTypes(petId: string, includeHidden = true): Promise<EventType[]> {
    const all = await this.db.eventTypes.where('petId').equals(petId).toArray()
    return all
      .map(displayLabel)
      .filter(live)
      .filter((t) => includeHidden || !t.hidden)
      .sort((a, b) => a.order - b.order)
  }

  async createCustomType(
    petId: string,
    input: { label: string; emoji: string; input: 'none' | 'level' | 'number'; unit?: string },
  ): Promise<EventType> {
    return this.mutate(async () => {
      const existing = await this.listEventTypes(petId)
      const t = this.stamp<EventType>({
        petId,
        key: 'custom',
        label: input.label.trim(),
        emoji: input.emoji,
        input: input.input,
        unit: input.input === 'number' ? input.unit?.trim() || undefined : undefined,
        order: existing.length,
        hidden: false,
      })
      await this.db.eventTypes.add(t)
      return t
    })
  }

  async updateEventType(id: string, patch: Partial<Pick<EventType, 'label' | 'emoji' | 'hidden' | 'unit'>>) {
    await this.mutate(() => this.db.eventTypes.update(id, { ...patch, updatedAt: new Date().toISOString() }))
  }

  /** Persiste un nuevo orden. `orderedIds` incluye todos los botones de la mascota. */
  async reorderEventTypes(orderedIds: string[]): Promise<void> {
    await this.mutate(async () => {
      const now = new Date().toISOString()
      await this.db.transaction('rw', this.db.eventTypes, async () => {
        for (const [i, id] of orderedIds.entries()) await this.db.eventTypes.update(id, { order: i, updatedAt: now })
      })
    })
  }

  /** Solo se pueden eliminar los botones propios; los de serie se ocultan. */
  async deleteCustomType(id: string): Promise<void> {
    await this.mutate(async () => {
      const t = await this.db.eventTypes.get(id)
      if (!t || t.key !== 'custom') throw new Error(tl('Solo se pueden eliminar botones propios'))
      const now = new Date().toISOString()
      await this.db.eventTypes.update(id, { deletedAt: now, updatedAt: now })
    })
  }

  // ── Eventos ──────────────────────────────────────────────────────────────

  async listEvents(petId: string, from?: Date, to?: Date): Promise<LogEvent[]> {
    const lo = from ? from.toISOString() : Dexie.minKey
    const hi = to ? to.toISOString() : Dexie.maxKey
    const rows = await this.db.events
      .where('[petId+at]')
      .between([petId, lo], [petId, hi], true, true)
      .toArray()
    return rows.filter(live)
  }

  async addEvent(input: Omit<NewEntity<LogEvent>, 'at'> & { at?: ISODateTime }): Promise<LogEvent> {
    return this.mutate(async () => {
      const ev = this.stamp<LogEvent>({ ...input, at: input.at ?? new Date().toISOString() })
      await this.db.events.add(ev)
      return ev
    })
  }

  async updateEvent(id: string, patch: Partial<NewEntity<LogEvent>>): Promise<LogEvent> {
    return this.mutate(async () => {
      const cur = await this.db.events.get(id)
      if (!cur) throw new Error(tl('Registro no encontrado'))
      const next: LogEvent = { ...cur, ...patch, updatedAt: new Date().toISOString() }
      // Un campo borrado explícitamente (undefined) debe desaparecer.
      for (const k of Object.keys(next) as (keyof LogEvent)[]) if (next[k] === undefined) delete next[k]
      await this.db.events.put(next)
      return next
    })
  }

  async deleteEvent(id: string): Promise<void> {
    await this.mutate(async () => {
      const now = new Date().toISOString()
      await this.db.events.update(id, { deletedAt: now, updatedAt: now })
    })
  }

  async restoreEvent(id: string): Promise<void> {
    await this.mutate(async () => {
      await this.db.events.update(id, { deletedAt: null, updatedAt: new Date().toISOString() })
    })
  }

  // ── Tratamientos ─────────────────────────────────────────────────────────

  async listTreatments(petId: string): Promise<Treatment[]> {
    const all = await this.db.treatments.where('petId').equals(petId).toArray()
    return all.filter(live).sort((a, b) => a.name.localeCompare(b.name, lang()))
  }

  async createTreatment(input: NewEntity<Treatment>): Promise<Treatment> {
    return this.mutate(async () => {
      const t = this.stamp<Treatment>({ ...input, name: input.name.trim(), times: [...input.times].sort() })
      await this.db.treatments.add(t)
      return t
    })
  }

  /** Conserva cada revisión y aplica la nueva pauta desde un instante exacto. */
  async updateTreatment(
    id: string,
    patch: Partial<NewEntity<Treatment>>,
    effectiveAt = new Date(),
  ): Promise<{ treatment: Treatment; revised: boolean }> {
    return this.mutate(() => this.db.transaction('rw',this.db.treatments,this.db.doseLogs,async()=>{
      const cur=await this.db.treatments.get(id)
      if(!cur||!live(cur)||cur.effectiveUntil)throw new Error('Archived treatment')
      const now=effectiveAt.toISOString()
      const clean={...patch,...(patch.times?{times:[...new Set(patch.times)].sort()}: {})}
      const logs=await this.db.doseLogs.where('treatmentId').equals(id).filter(live).toArray()
      if(scheduleChanged(cur,clean)&&(cur.startDate<=toLocalDate(effectiveAt)||logs.length>0)){
        const retained=[...new Set(logs.flatMap(l=>l.scheduledAt&&l.scheduledAt>=now?[l.scheduledAt]:[]))]
        const next=this.stamp<Treatment>({
          ...cur,...clean,petId:cur.petId,
          revisionOf:cur.revisionOf??cur.id,effectiveFrom:now,effectiveUntil:undefined,
          retainedSlots:undefined,excludedSlots:[...new Set([...(cur.excludedSlots??[]),...retained])],
        })
        await this.db.treatments.update(id,{effectiveUntil:now,retainedSlots:retained,updatedAt:now})
        await this.db.treatments.add(next)
        return {treatment:next,revised:true}
      }
      const next:Treatment={...cur,...clean,petId:cur.petId,updatedAt:now}
      await this.db.treatments.put(next)
      return {treatment:next,revised:false}
    }))
  }

  async deleteTreatment(id: string): Promise<void> {
    await this.mutate(()=>this.db.transaction('rw',this.db.treatments,this.db.doseLogs,async()=>{
      const t=await this.db.treatments.get(id)
      if(!t||!live(t)||t.effectiveUntil)return
      const now=new Date().toISOString()
      const logs=await this.db.doseLogs.where('treatmentId').equals(id).filter(live).toArray()
      if(t.startDate>toLocalDate(new Date())&&!logs.length){
        await this.db.treatments.update(id,{deletedAt:now,updatedAt:now});return
      }
      const retainedSlots=[...new Set(logs.flatMap(l=>l.scheduledAt&&l.scheduledAt>=now?[l.scheduledAt]:[]))]
      await this.db.treatments.update(id,{effectiveUntil:now,retainedSlots,updatedAt:now})
    }))
  }

  /** No borra ningún registro: identifica cuál representa una única toma confirmada. */
  async reconcileDoseConflict(petId:string,treatmentId:string,scheduledAt:string,selectedId:string,expectedMembers:string[]):Promise<void>{
    const settings=await this.ensureSettings()
    await this.mutate(()=>this.db.transaction('rw',this.db.doseLogs,async()=>{
      const rows=await this.db.doseLogs.where('treatmentId').equals(treatmentId).filter(l=>live(l)&&l.petId===petId&&l.scheduledAt===scheduledAt).toArray()
      const members=rows.map(l=>l.id).sort()
      if(members.length<2||!members.includes(selectedId)||JSON.stringify(members)!==JSON.stringify([...expectedMembers].sort()))throw new Error('Conflict changed')
      const at=new Date().toISOString()
      const reconciliation={id:newId(),selectedId,members,at,by:settings.deviceId}
      await this.db.doseLogs.bulkPut(rows.map(l=>({...l,reconciliation,updatedAt:at})))
    }))
  }

  // ── Tomas ────────────────────────────────────────────────────────────────

  async listDoseLogs(petId: string, from?: Date, to?: Date): Promise<DoseLog[]> {
    const lo = from ? from.toISOString() : Dexie.minKey
    const hi = to ? to.toISOString() : Dexie.maxKey
    const rows = await this.db.doseLogs.where('[petId+at]').between([petId, lo], [petId, hi], true, true).toArray()
    return rows.filter(live)
  }

  /** Escritura atómica. Una toma existente nunca se cambia por un toque repetido. */
  async logDoseResult(input: Omit<NewEntity<DoseLog>, 'at'> & { at?: ISODateTime }): Promise<{ log: DoseLog; created: boolean }> {
    const settings = await this.ensureSettings()
    return this.mutate(() => this.db.transaction('rw', this.db.doseLogs, this.db.treatments, async () => {
      if (input.treatmentId && input.scheduledAt) {
        const dup = await this.db.doseLogs.where('treatmentId').equals(input.treatmentId)
          .filter(l => live(l) && l.petId === input.petId && l.scheduledAt === input.scheduledAt).first()
        if (dup) return { log: dup, created: false }
      }
      const t = input.treatmentId ? await this.db.treatments.get(input.treatmentId) : undefined
      if (input.treatmentId && (!t || !live(t) || t.petId !== input.petId)) throw new Error(tl('Tratamiento no encontrado'))
      const log = this.stamp<DoseLog>({
        ...input,
        at: input.at ?? new Date().toISOString(),
        recordedBy: settings.deviceId,
        prescription: t ? { name: t.name, dose: t.dose, unit: t.unit, graceMinutes: t.graceMinutes } : undefined,
      })
      await this.db.doseLogs.add(log)
      return { log, created: true }
    }))
  }

  async logDose(input: Omit<NewEntity<DoseLog>, 'at'> & { at?: ISODateTime }): Promise<DoseLog> {
    return (await this.logDoseResult(input)).log
  }

  async updateDoseLog(id: string, patch: Pick<DoseLog,'at'|'status'|'note'|'adHoc'|'reportedDose'>) {
    await this.mutate(() => this.db.transaction('rw', this.db.doseLogs, async () => {
      const row = await this.db.doseLogs.get(id)
      if (!row || !live(row)) throw Error(tl('Registro no encontrado'))
      await this.db.doseLogs.put({...row, ...patch, updatedAt:new Date().toISOString()})
    }))
  }

  async deleteDoseLog(id: string): Promise<void> {
    await this.mutate(async () => {
      const now = new Date().toISOString()
      await this.db.doseLogs.update(id, { deletedAt: now, updatedAt: now })
    })
  }

  // ── Gastos ───────────────────────────────────────────────────────────────

  async listExpenses(petId: string): Promise<Expense[]> {
    const rows = await this.db.expenses.where('petId').equals(petId).toArray()
    return rows.filter(live).sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt))
  }

  async addExpense(input: NewEntity<Expense>): Promise<Expense> {
    return this.mutate(async () => {
      const e = this.stamp<Expense>(cleanExpense(input))
      await this.db.expenses.add(e)
      return e
    })
  }

  async updateExpense(id: string, patch: Partial<NewEntity<Expense>>): Promise<Expense> {
    return this.mutate(async () => {
      const cur = await this.db.expenses.get(id)
      if (!cur) throw new Error(tl('Gasto no encontrado'))
      const next: Expense = { ...cur, ...cleanExpense({ ...cur, ...patch }), updatedAt: new Date().toISOString() }
      for (const k of Object.keys(next) as (keyof Expense)[]) if (next[k] === undefined) delete next[k]
      await this.db.expenses.put(next)
      return next
    })
  }

  async deleteExpense(id: string): Promise<void> {
    await this.mutate(async () => {
      const now = new Date().toISOString()
      await this.db.expenses.update(id, { deletedAt: now, updatedAt: now })
    })
  }

  // ── Agenda y archivo sanitario ────────────────────────────────────────────
  async listHealthItems(petId: string): Promise<HealthItem[]> {
    return (await this.db.healthItems.where('petId').equals(petId).toArray()).filter(live)
      .sort((a,b) => a.date.localeCompare(b.date) || (a.time ?? '').localeCompare(b.time ?? '') || a.id.localeCompare(b.id))
  }

  private checkHealthItem(item: Pick<HealthItem, 'title' | 'date' | 'time' | 'nextDate' | 'attachment'>) {
    const dateOk = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s) && Number.isFinite(Date.parse(s)) && new Date(s).toISOString().slice(0,10) === s
    if (!item.title.trim() || !dateOk(item.date) ||
      (item.time && !/^([01]\d|2[0-3]):[0-5]\d$/.test(item.time)) ||
      (item.nextDate && (!dateOk(item.nextDate) || item.nextDate <= item.date)) ||
      (item.attachment && item.attachment.data.length > 720000)) throw new Error(tl('No se pudo guardar.'))
  }

  async addHealthItem(input: NewEntity<HealthItem>): Promise<HealthItem> {
    this.checkHealthItem(input)
    const settings = await this.ensureSettings()
    return this.mutate(() => this.db.transaction('rw', this.db.pets, this.db.healthItems, async () => {
      const pet = await this.db.pets.get(input.petId)
      if (!pet || !live(pet)) throw new Error(tl('Mascota no encontrada'))
      const row = this.stamp<HealthItem>({...input, title:input.title.trim(), recordedBy: settings.deviceId})
      await this.db.healthItems.add(row)
      await this.ensureHealthFollowup(row)
      return row
    }))
  }

  async updateHealthItem(id: string, patch: Partial<NewEntity<HealthItem>>): Promise<HealthItem> {
    if (isClinicAppointment(id)) throw new Error(tl('Cita de la clínica · Solo lectura'))
    return this.mutate(() => this.db.transaction('rw', this.db.healthItems, async () => {
      const row = await this.db.healthItems.get(id)
      if (!row || !live(row)) throw new Error(tl('No se pudo guardar.'))
      const next = {...row, ...patch, petId:row.petId, recordedBy:row.recordedBy, updatedAt:new Date().toISOString()}
      this.checkHealthItem(next)
      await this.db.healthItems.put(next)
      await this.ensureHealthFollowup(next)
      return next
    }))
  }

  /** Completar no equivale a prescribir. Solo crea la siguiente cita si el usuario indicó fecha. */
  async completeHealthItem(id: string): Promise<void> {
    if (isClinicAppointment(id)) throw new Error(tl('Cita de la clínica · Solo lectura'))
    await this.mutate(() => this.db.transaction('rw', this.db.healthItems, async () => {
      const row = await this.db.healthItems.get(id)
      if (!row || !live(row) || row.completedAt) return
      const now = new Date().toISOString()
      await this.db.healthItems.put({...row, completedAt:now, updatedAt:now})
      await this.ensureHealthFollowup({...row, completedAt:now, updatedAt:now})
    }))
  }

  private async ensureHealthFollowup(row:HealthItem) {
    if(!row.completedAt||!row.nextDate)return
    const id='followup-'+row.id
    if(await this.db.healthItems.get(id))return
    await this.db.healthItems.add({id,petId:row.petId,kind:row.kind,title:row.title,date:row.nextDate,time:row.time,source:'owner',recordedBy:row.recordedBy,createdAt:row.updatedAt,updatedAt:row.updatedAt})
  }

  async deleteHealthItem(id: string): Promise<void> {
    if (isClinicAppointment(id)) throw new Error(tl('Cita de la clínica · Solo lectura'))
    await this.mutate(async () => {
      const now = new Date().toISOString()
      await this.db.healthItems.update(id,{deletedAt:now,updatedAt:now})
    })
  }

  // ── Copia de seguridad ───────────────────────────────────────────────────

  async exportAll(): Promise<BackupData> {
    const [pets, eventTypes, events, treatments, doseLogs, expenses, healthItems, professionalCases] = await Promise.all([
      this.db.pets.toArray(),
      this.db.eventTypes.toArray(),
      this.db.events.toArray(),
      this.db.treatments.toArray(),
      this.db.doseLogs.toArray(),
      this.db.expenses.toArray(),
      this.db.healthItems.toArray(),
      this.db.professionalCases.toArray(),
    ])
    return { pets, eventTypes, events, treatments, doseLogs, expenses, healthItems, professionalCases }
  }

  async countPetsRaw(): Promise<number> {
    return this.db.pets.count()
  }
  async countLocalProfilesRaw(): Promise<number>{return (await this.db.pets.count())+(await this.db.professionalCases.count())}

  /** Combina datos externos: por cada id gana el registro con `updatedAt` más reciente. */
  async importMerge(data: BackupData): Promise<MergeResult> {
    return this.mutate(async () => {
      const result: MergeResult = { added: 0, updated: 0, skipped: 0 }
      const tables = [
        [this.db.pets, data.pets],
        [this.db.eventTypes, data.eventTypes],
        [this.db.events, data.events],
        [this.db.treatments, data.treatments],
        [this.db.doseLogs, data.doseLogs],
        [this.db.expenses, data.expenses ?? []],
        [this.db.healthItems, data.healthItems ?? []],
        [this.db.professionalCases, data.professionalCases ?? []],
      ] as const
      await this.db.transaction(
        'rw',
        [this.db.pets, this.db.eventTypes, this.db.events, this.db.treatments, this.db.doseLogs, this.db.expenses, this.db.healthItems, this.db.professionalCases],
        async () => {
          for (const [table, rows] of tables) {
            const t = table as Table<Entity, string>
            for (const row of rows as Entity[]) {
              const cur = await t.get(row.id)
              if (!cur) {
                await t.put(row)
                result.added++
              } else if (cur.updatedAt < row.updatedAt) {
                await t.put(row)
                result.updated++
              } else {
                result.skipped++
              }
            }
          }
        },
      )
      return result
    })
  }

  /** Borra TODO el contenido local (acción destructiva, la confirma la UI). */
  async wipeAll(): Promise<void> {
    await this.mutate(async () => {
      await this.db.transaction(
        'rw',
        [this.db.pets, this.db.eventTypes, this.db.events, this.db.treatments, this.db.doseLogs, this.db.expenses, this.db.healthItems, this.db.professionalCases],
        async () => {
          await Promise.all([
            this.db.expenses.clear(),
            this.db.healthItems.clear(),
            this.db.professionalCases.clear(),
            this.db.pets.clear(),
            this.db.eventTypes.clear(),
            this.db.events.clear(),
            this.db.treatments.clear(),
            this.db.doseLogs.clear(),
          ])
        },
      )
    })
  }
}
