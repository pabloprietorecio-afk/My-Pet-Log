import { afterEach, expect, it, vi } from 'vitest'
import { allowedNow, bannerRoute, returnsToMore } from '../src/monetize/policy'
import { enterScreen } from '../src/monetize/ads'

const premium = vi.hoisted(() => vi.fn(() => false))
const ad = vi.hoisted(() => ({
  initialize: vi.fn(),
  addListener: vi.fn(),
  showBanner: vi.fn(async () => {}),
  removeBanner: vi.fn(async () => {}),
  prepareInterstitial: vi.fn(async () => {}),
  showInterstitial: vi.fn(async () => {}),
  requestConsentInfo: vi.fn(async () => ({ canRequestAds: true })),
}))
vi.mock('@capacitor/core', () => ({ Capacitor: { getPlatform: () => 'android' } }))
vi.mock('@capacitor-community/admob', () => ({
  AdMob: ad,
  BannerAdPluginEvents: {},
  InterstitialAdPluginEvents: {},
  BannerAdPosition: {},
  BannerAdSize: {},
}))
vi.mock('../src/monetize/premium', () => ({ startPremium: vi.fn(), isPremium: premium, onPremium: vi.fn() }))
function store() {
  let data = ''
  return {
    getItem: () => data,
    setItem: (_: string, s: string) => {
      data = s
    },
  }
}
afterEach(() => vi.unstubAllGlobals())

it('only allows the five owner routes and the same pet on return', () => {
  for (const page of ['historial', 'graficas', 'consejos', 'gastos', 'mas'])
    expect(bannerRoute('/pet/a/' + page)).toBe(true)
  for (const page of [
    '/',
    '/profesional',
    '/profesional/directo',
    '/pet/a/hoy',
    '/pet/a/agenda',
    '/pet/a/medicacion',
    '/pet/a/informe',
    '/consulta/a',
  ])
    expect(bannerRoute(page)).toBe(false)
  expect(returnsToMore('/pet/a/graficas', '/pet/b/mas')).toBe(false)
  expect(returnsToMore('/pet/a/gastos', '/pet/a/mas')).toBe(false)
  expect(returnsToMore('/pet/a/consejos', '/pet/a/mas')).toBe(true)
})

it('persists 24 hours grace, 15 minutes spacing and three per rolling day', () => {
  const storage = store()
  const at = (minutes: number) => allowedNow(minutes * 60000, storage, true)
  expect([0, 1439, 1440, 1454, 1455, 1470, 1485, 2879, 2880].map(at)).toEqual([
    false,
    false,
    true,
    false,
    true,
    true,
    false,
    false,
    true,
  ])
})

it('never loads on professional startup, cancels late loading and shows only a prepared return ad', async () => {
  const storage = store()
  vi.stubGlobal('localStorage', storage)
  vi.stubGlobal('document', {
    hidden: false,
    querySelector: () => null,
    documentElement: { style: { setProperty: vi.fn() } },
  })
  allowedNow(Date.now() - 90000000, storage)
  enterScreen('/profesional')
  expect(ad.initialize).not.toHaveBeenCalled()
  premium.mockReturnValue(true)
  enterScreen('/pet/a/mas')
  expect(ad.requestConsentInfo).not.toHaveBeenCalled()
  premium.mockReturnValue(false)
  ad.requestConsentInfo.mockResolvedValueOnce({ canRequestAds: false })
  enterScreen('/pet/a/gastos')
  await vi.waitFor(() => expect(ad.requestConsentInfo).toHaveBeenCalledTimes(1))
  expect(ad.initialize).not.toHaveBeenCalled()
  expect(ad.showBanner).not.toHaveBeenCalled()
  let finish!: () => void
  ad.requestConsentInfo.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        finish = () => resolve({ canRequestAds: true })
      }),
  )
  enterScreen('/pet/a/historial')
  await vi.waitFor(() => expect(finish).toBeDefined())
  enterScreen('/profesional/directo')
  finish()
  await new Promise((resolve) => setTimeout(resolve, 0))
  expect(ad.showBanner).not.toHaveBeenCalled()
  enterScreen('/pet/a/consejos')
  await vi.waitFor(() => expect(ad.prepareInterstitial).toHaveBeenCalled())
  enterScreen('/profesional')
  expect(ad.removeBanner).toHaveBeenCalled()
  expect(ad.showInterstitial).not.toHaveBeenCalled()
  enterScreen('/pet/a/graficas')
  await vi.waitFor(() => expect(ad.prepareInterstitial).toHaveBeenCalledTimes(2))
  enterScreen('/pet/a/mas')
  expect(ad.showInterstitial).toHaveBeenCalledTimes(1)
})
