import { useMemo } from 'react'
import { useDoseLogs, useEventTypes, useEvents, useTreatments, useHealthItems } from '../data/hooks'
import { buildReport, type Period, type ReportModel } from '../domain/report'
import type { Pet } from '../domain/types'

/** Modelo de informe del periodo, siempre desde los datos vivos. */
export function useReportModel(pet: Pet, period: Period, now: Date): ReportModel | undefined {
  // El peso se grafica sobre una ventana de ~6 meses aunque el periodo sea corto.
  const eventsFrom = new Date(Math.min(period.from.getTime(), period.to.getTime() - 200 * 86_400_000))
  const types = useEventTypes(pet.id)
  const events = useEvents(pet.id, eventsFrom, period.to)
  const treatments = useTreatments(pet.id)
  const logs = useDoseLogs(pet.id)
  const healthItems = useHealthItems(pet.id)
  return useMemo(() => {
    if (!types || !events || !treatments || !logs || !healthItems) return undefined
    return buildReport({ pet, types, events, treatments, doseLogs: logs, healthItems, period, now })
  }, [pet, types, events, treatments, logs, healthItems, period, now])
}

/** Solo reduce datos opcionales: no cambia medicación, patologías ni alergias. */
export function selectReportContent(m:ReportModel,options:{photos:boolean;contact:boolean}):ReportModel {
 return {...m,pet:{...m.pet,photo:options.photos?m.pet.photo:undefined,vet:options.contact?m.pet.vet:{}},photos:options.photos?m.photos:[]}
}
