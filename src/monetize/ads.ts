import { Capacitor } from '@capacitor/core'
import { ADMOB, ADMOB_TEST } from './config'
import { isPremium, onPremium, startPremium } from './premium'
import { allowedNow, bannerRoute, detailRoute, returnsToMore } from './policy'

type Ads = typeof import('@capacitor-community/admob')
let privacyApi: Ads | undefined
let sdk: Ads | undefined
let ready: Promise<boolean> | undefined
let privacyRequired = false
let route = ''
let active = false
let banner = false
let generation = 0
let loadedAt = 0
let loading = false
let fullscreen = false

function frequency(reserve = false) {
  try {
    return allowedNow(Date.now(), localStorage, reserve)
  } catch {
    return false
  }
}
const android = () => Capacitor.getPlatform() === 'android'
const clearScreen = () => !document.hidden && !document.querySelector('.scrim,[aria-modal=true],dialog[open]')
const eligible = () => active && android() && !isPremium() && bannerRoute(route) && clearScreen()
const height = (px: number) => document.documentElement.style.setProperty('--ad-h', Math.max(0, Math.round(px)) + 'px')

function remove() {
  generation++
  loadedAt = 0
  if (!banner) return
  banner = false
  height(0)
  void sdk?.AdMob.removeBanner().catch(() => undefined)
}

function resume() {
  fullscreen = false
  refresh()
}

async function setup() {
  await startPremium()
  if (!eligible()) return false
  const api = sdk ?? (await import('@capacitor-community/admob'))
  if (!eligible()) return false
  let info = await api.AdMob.requestConsentInfo()
  if (info.isConsentFormAvailable && info.status === api.AdmobConsentStatus.REQUIRED) {
    if (!eligible()) return false
    info = await api.AdMob.showConsentForm()
  }
  privacyRequired = info.privacyOptionsRequirementStatus === 'REQUIRED'
  privacyApi = api
  if (!info.canRequestAds || !eligible()) return false
  if (!sdk) {
    const { AdMob, BannerAdPluginEvents, InterstitialAdPluginEvents } = api
    await AdMob.initialize({ initializeForTesting: ADMOB_TEST })
    await AdMob.addListener(BannerAdPluginEvents.SizeChanged, (s) => height(banner && eligible() ? s.height : 0))
    await AdMob.addListener(InterstitialAdPluginEvents.Dismissed, resume)
    await AdMob.addListener(InterstitialAdPluginEvents.FailedToShow, resume)
    sdk = api
  }
  return !!info.canRequestAds
}

async function display(id: number) {
  ready ??= setup().catch(() => false)
  const attempt = ready
  const permitted = await attempt
  if (!permitted && attempt === ready) ready = undefined
  if (id !== generation || !eligible() || fullscreen) return
  if (!permitted || !sdk) return
  const { AdMob, BannerAdPosition, BannerAdSize } = sdk
  if (!banner) {
    banner = true
    void AdMob.showBanner({
      adId: ADMOB.banner,
      adSize: BannerAdSize.ADAPTIVE_BANNER,
      position: BannerAdPosition.BOTTOM_CENTER,
      margin: 0,
      npa: true,
      isTesting: ADMOB_TEST,
    }).catch(() => {
      if (id === generation) remove()
    })
  }
  if (detailRoute(route) && !loading && !loadedAt && frequency()) {
    loading = true
    try {
      await AdMob.prepareInterstitial({ adId: ADMOB.interstitial, npa: true, isTesting: ADMOB_TEST })
      if (id === generation && eligible()) loadedAt = Date.now()
    } catch {
      /* No inventory. Navigation never waits for an ad. */
    } finally {
      loading = false
    }
  }
}

function refresh() {
  if (!eligible()) {
    remove()
    return
  }
  if (!fullscreen && !banner) void display(++generation)
}

// Only an immediate return to the same pet's menu can consume a preloaded ad.
export function enterScreen(path: string) {
  const previous = route
  route = path
  active = true
  if (android() && /^\/pet\//.test(path)) frequency()
  const show = returnsToMore(previous, path) && loadedAt > 0 && Date.now() - loadedAt < 45 * 60_000
  remove()
  if (show && sdk && eligible() && !fullscreen && frequency(true)) {
    fullscreen = true
    void sdk.AdMob.showInterstitial().catch(resume)
  } else refresh()
}

export function watchScreens() {
  let clear = clearScreen()
  const changed = () => {
    const next = clearScreen()
    if (clear === next) return
    clear = next
    refresh()
  }
  const observer = new MutationObserver(changed)
  observer.observe(document.body, { childList: true, subtree: true })
  document.addEventListener('visibilitychange', changed)
  return () => {
    observer.disconnect()
    document.removeEventListener('visibilitychange', changed)
    active = false
    route = ''
    remove()
  }
}

export const adsPrivacyRequired = () => privacyRequired && !isPremium()
export async function showAdsPrivacyOptions() {
  if (!privacyApi || !adsPrivacyRequired()) return
  remove()
  ready = undefined
  await privacyApi.AdMob.showPrivacyOptionsForm().catch(() => undefined)
}
onPremium((s) => {
  if (s.premium) remove()
})
