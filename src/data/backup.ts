import { SCHEMA_VERSION } from '../domain/types'
import type { BackupData, LocalRepository, MergeResult } from './repository'
import { tl } from '../i18n'

export const BACKUP_FORMAT = 'petlog-backup'

export interface BackupFile {
  format: typeof BACKUP_FORMAT
  schemaVersion: number
  exportedAt: string
  deviceId: string
  data: BackupData
}

export class BackupError extends Error {}

export async function createBackup(repo: LocalRepository): Promise<BackupFile> {
  const [data, settings] = await Promise.all([repo.exportAll(), repo.ensureSettings()])
  return {
    format: BACKUP_FORMAT,
    schemaVersion: SCHEMA_VERSION,
    exportedAt: new Date().toISOString(),
    deviceId: settings.deviceId,
    data,
  }
}

export function serializeBackup(b: BackupFile): string {
  return JSON.stringify(b)
}

const isObj = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x)
const isStr = (x: unknown): x is string => typeof x === 'string' && x.length > 0

function checkRows(name: string, rows: unknown, required: string[]): void {
  if (!Array.isArray(rows)) throw new BackupError(tl('La copia no es válida: falta «{0}».', name))
  rows.forEach((r, i) => {
    if (!isObj(r) || !isStr(r.id) || !isStr(r.createdAt) || !isStr(r.updatedAt)) {
      throw new BackupError(tl('La copia no es válida: registro {0} de «{1}» incompleto.', i + 1, name))
    }
    for (const f of required) {
      if (!isStr(r[f])) throw new BackupError(tl('La copia no es válida: «{0}» {1} sin «{2}».', name, i + 1, f))
    }
  })
}

/** Valida estructuralmente un texto de copia. Lanza BackupError con mensaje en español. */
export function parseBackup(text: string): BackupFile {
  let raw: unknown
  try {
    raw = JSON.parse(text)
  } catch {
    throw new BackupError(tl('El archivo no es una copia de Mimuko (no se puede leer).'))
  }
  if (!isObj(raw) || raw.format !== BACKUP_FORMAT) {
    throw new BackupError(tl('El archivo no es una copia de Mimuko.'))
  }
  if (typeof raw.schemaVersion !== 'number' || raw.schemaVersion > SCHEMA_VERSION) {
    throw new BackupError(tl('La copia es de una versión más nueva de Mimuko. Actualiza la app para restaurarla.'))
  }
  const data = raw.data
  if (!isObj(data)) throw new BackupError(tl('La copia no es válida: faltan los datos.'))
  checkRows('pets', data.pets, ['name'])
  checkRows('eventTypes', data.eventTypes, ['petId', 'key', 'label'])
  checkRows('events', data.events, ['petId', 'typeId', 'at'])
  checkRows('treatments', data.treatments, ['petId', 'name'])
  checkRows('doseLogs', data.doseLogs, ['petId', 'at', 'status'])
  if (data.expenses !== undefined) checkRows('expenses', data.expenses, ['petId', 'date', 'currency', 'category'])
  if (data.healthItems !== undefined) checkRows('healthItems', data.healthItems, ['petId', 'kind', 'title', 'date', 'source'])
  if (data.professionalCases !== undefined) {
    checkRows('professionalCases', data.professionalCases, [])
    for (const c of data.professionalCases as unknown[]) {
      if(!isObj(c)||!isObj(c.snapshot)||!isObj(c.snapshot.pet)||!isStr(c.snapshot.pet.id)||!isStr(c.snapshot.pet.name)||
        !isStr(c.snapshot.exportedAt)||!Array.isArray(c.notes)||!Array.isArray(c.snapshot.types)||!Array.isArray(c.snapshot.events)||
        !Array.isArray(c.snapshot.treatments)||!Array.isArray(c.snapshot.doseLogs)||!Array.isArray(c.snapshot.healthItems))
        throw new BackupError(tl('El archivo clínico no es válido.'))
    }
  }
  return raw as unknown as BackupFile
}

export async function restoreBackup(repo: LocalRepository, text: string): Promise<MergeResult> {
  const file = parseBackup(text)
  return repo.importMerge(file.data)
}

export function backupFileName(now = new Date()): string {
  const p = (n: number) => String(n).padStart(2, '0')
  return `mimuko-copia-${now.getFullYear()}-${p(now.getMonth() + 1)}-${p(now.getDate())}.json`
}
