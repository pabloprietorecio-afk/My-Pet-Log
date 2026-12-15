import { describe, expect, it } from 'vitest'
import { expensesCsv, guessInvoice, parseAmount, totals, monthRange, defaultCurrency } from '../src/domain/expenses'
import { createBackup, parseBackup, restoreBackup, serializeBackup } from '../src/data/backup'
import { freshRepo } from './helpers'
import type { Expense } from '../src/domain/types'

const TODAY = new Date(2026, 10, 28)

describe('importes', () => {
  it('entiende comas y puntos de cualquier país', () => {
    expect(parseAmount('12,50')).toBe(12.5)
    expect(parseAmount('12.50')).toBe(12.5)
    expect(parseAmount('1.234,56')).toBe(1234.56)
    expect(parseAmount('1,234.56')).toBe(1234.56)
    expect(parseAmount('1.234')).toBe(1234)
    expect(parseAmount('45')).toBe(45)
    expect(parseAmount('€ 7,9')).toBe(7.9)
    expect(parseAmount('abc')).toBeUndefined()
  })
  it('moneda por región', () => {
    expect(defaultCurrency('es-ES')).toBe('EUR')
    expect(defaultCurrency('en-US')).toBe('USD')
    expect(defaultCurrency('en-GB')).toBe('GBP')
    expect(defaultCurrency('fr')).toBe('EUR')
  })
})

describe('lectura de facturas', () => {
  it('factura de clínica: total con IVA, fecha, comercio y categoría', () => {
    const g = guessInvoice(
      `CLÍNICA VETERINARIA LOS ROBLES
NIF B12345678 · Tel 912 345 678
Factura nº 2026/1187   Fecha: 14/11/2026
Consulta general        35,00
Vacuna polivalente      28,50
Base imponible          52,48
IVA 21%                 11,02
TOTAL                   63,50 €`,
      TODAY,
    )
    expect(g).toMatchObject({ amount: 63.5, date: '2026-11-14', vendor: 'CLÍNICA VETERINARIA LOS ROBLES', currency: 'EUR', category: 'vet' })
  })
  it('ticket de tienda con el total en la línea siguiente y precios con punto', () => {
    const g = guessInvoice(
      `Zooplus
Pienso adulto 12 kg   49.99
Snacks                 4.50
Importe total
54.49 EUR
26-11-2026`,
      TODAY,
    )
    expect(g).toMatchObject({ amount: 54.49, date: '2026-11-26', vendor: 'Zooplus', category: 'food' })
  })
  it('sin la palabra total: el mayor importe, ignorando IVA y cambio', () => {
    const g = guessInvoice(`Peluquería canina Lola\nBaño y corte 30,00\nEntregado 50,00\nCambio 20,00`, TODAY)
    expect(g.amount).toBe(30)
    expect(g.category).toBe('grooming')
  })
  it('no inventa fechas futuras ni imposibles', () => {
    expect(guessInvoice('Fecha 31/02/2026 total 10,00', TODAY).date).toBeUndefined()
    expect(guessInvoice('Fecha 01/12/2027 total 10,00', TODAY).date).toBeUndefined()
  })
})

const exp = (p: Partial<Expense>): Expense => ({ id: Math.random().toString(36), createdAt: '', updatedAt: '', petId: 'p', date: '2026-11-01', amount: 10, currency: 'EUR', category: 'vet', ...p })

describe('estadísticas', () => {
  it('suma por categoría y mes sin mezclar monedas', () => {
    const t = totals([
      exp({ amount: 50, category: 'vet', date: '2026-10-03' }),
      exp({ amount: 20.1, category: 'food', date: '2026-11-03' }),
      exp({ amount: 9.9, category: 'food', date: '2026-11-20' }),
      exp({ amount: 5, currency: 'USD' }),
    ])
    expect(t.currency).toBe('EUR')
    expect(t.total).toBe(80)
    expect(t.byCategory).toEqual([
      { category: 'vet', total: 50, count: 1 },
      { category: 'food', total: 30, count: 2 },
    ])
    expect(t.byMonth).toEqual([
      { month: '2026-10', total: 50 },
      { month: '2026-11', total: 30 },
    ])
    expect(t.others).toEqual([{ currency: 'USD', total: 5 }])
  })
  it('rango de meses cruzando de año', () => {
    expect(monthRange('2025-11-15', '2026-02-01')).toEqual(['2025-11', '2025-12', '2026-01', '2026-02'])
  })
  it('CSV con separador ; y comillas cuando hace falta', () => {
    const csv = expensesCsv([exp({ vendor: 'Clínica "Sol"; centro', note: 'Revisión' })], 'Luna')
    expect(csv.split('\r\n')[1]).toBe('2026-11-01;Luna;Veterinario;"Clínica ""Sol""; centro";10.00;EUR;Revisión;No')
  })
})

describe('gastos en la base de datos', () => {
  it('crea, edita, borra y viaja en la copia de seguridad', async () => {
    const repo = freshRepo()
    const pet = await repo.createPet({ name: 'Luna', species: 'dog', sex: 'female', vet: {}, conditions: [], allergies: [] })
    const e = await repo.addExpense({ petId: pet.id, date: '2026-11-14', amount: 63.499, currency: 'eur', category: 'vet', vendor: '  Clínica  ', attachment: { name: 'f.jpg', mime: 'image/jpeg', data: 'data:image/jpeg;base64,AAAA' } })
    expect(e).toMatchObject({ amount: 63.5, currency: 'EUR', vendor: 'Clínica' })
    await repo.updateExpense(e.id, { vendor: '', note: 'Vacuna' })
    const [u] = await repo.listExpenses(pet.id)
    expect(u.vendor).toBeUndefined()
    expect(u.note).toBe('Vacuna')

    const text = serializeBackup(await createBackup(repo))
    expect(parseBackup(text).data.expenses).toHaveLength(1)
    const other = freshRepo()
    await restoreBackup(other, text)
    expect((await other.listExpenses(pet.id))[0].attachment?.name).toBe('f.jpg')

    await repo.deleteExpense(e.id)
    expect(await repo.listExpenses(pet.id)).toHaveLength(0)
  })
  it('las copias antiguas (sin gastos) se siguen restaurando', async () => {
    const repo = freshRepo()
    await repo.createPet({ name: 'Kira', species: 'cat', sex: 'female', vet: {}, conditions: [], allergies: [] })
    const b = await createBackup(repo)
    delete (b.data as { expenses?: unknown }).expenses
    const other = freshRepo()
    const r = await restoreBackup(other, serializeBackup(b))
    expect(r.added).toBeGreaterThan(0)
  })
  it('al borrar la mascota se borran sus gastos', async () => {
    const repo = freshRepo()
    const pet = await repo.createPet({ name: 'Kira', species: 'cat', sex: 'female', vet: {}, conditions: [], allergies: [] })
    await repo.addExpense({ petId: pet.id, date: '2026-11-01', amount: 5, currency: 'EUR', category: 'food' })
    await repo.deletePet(pet.id)
    expect(await repo.listExpenses(pet.id)).toHaveLength(0)
  })
})

describe('PDF veterinario compartido', () => {
  const invoice = `CLÍNICA VETERINARIA DE EJEMPLO
Fecha Impresión: 28/11/26
Núm Factura: S123
Fecha Factura: 26/11/2026 17:45
Cód.Barras  Concepto  Cantidad  Precio  IVA  Dto  Importe
406  Vacuna traqueobronquitis  1,00  26,62  21,00  0,00  26,62
2376  Fipronilo pipeta  1,00  12,50  10,00  0,00  12,50
Fecha  Forma pago  Cobrado  BI  IVA  IVA €  Total
26/11/26  TARJETA  39,12 €  11,36  10,00%  1,14  12,50
22,00  21,00%  4,62  26,62
33,36 €  5,76 €  39,12 €`
  it('reconcilia base e IVA e importa fecha de factura y conceptos', () => {
    expect(guessInvoice(invoice, TODAY)).toMatchObject({
      amount: 39.12, currency: 'EUR', date: '2026-11-26', category: 'vet',
      vendor: 'CLÍNICA VETERINARIA DE EJEMPLO', note: '#S123 · Vacuna traqueobronquitis · Fipronilo pipeta',
    })
  })
  it('lee el recuadro de total aunque comparta fila con el IVA', () => {
    expect(guessInvoice('BI IVA Total  Total 39,12 €\n11,36 10% 12,50', TODAY).amount).toBe(39.12)
  })
  it('deja el importe en blanco si solo hay líneas de productos', () => {
    expect(guessInvoice('Vacuna 26,62\nPipeta 12,50', TODAY).amount).toBeUndefined()
  })
})
