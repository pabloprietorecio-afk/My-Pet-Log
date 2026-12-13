/**
 * Identificadores de AdMob y de la compra Premium.
 *
 * Identificadores reales de la cuenta AdMob (app «Mimuko», bloque «Banner inferior»). Con ADMOB_TEST = true se
 * usan los de PRUEBA que publica Google (https://developers.google.com/admob/android/test-ads), que no generan
 * ingresos. El identificador de la app (~) está también en AndroidManifest.xml (com.google.android.gms.ads.APPLICATION_ID).
 */
export const ADMOB_TEST = import.meta.env.DEV

export const ADMOB = {
  /** Banner adaptativo. */
  banner: ADMOB_TEST ? 'ca-app-pub-3940256099942544/9214589741' : 'ca-app-pub-6179885431224418/2119998816',
  interstitial: ADMOB_TEST ? 'ca-app-pub-3940256099942544/1033173712' : 'ca-app-pub-6179885431224418/2900932711',
}

/** Producto de compra única en Google Play Console (Productos integrados en la aplicación). */
export const PREMIUM_PRODUCT = 'petlog_premium'
