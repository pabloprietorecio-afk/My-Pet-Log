import {afterEach,expect,it,vi} from 'vitest'

const play=vi.hoisted(()=>{
 const product={owned:false,canPurchase:true}
 const events={
  productUpdated(){return events},
  approved(){return events},
  verified(){return events},
  finished(){return events},
  receiptUpdated(){return events},
 }
 return {product,store:{register:vi.fn(),when:()=>events,initialize:vi.fn(),get:()=>product,restorePurchases:vi.fn()}}
})
vi.mock('@capacitor/core',()=>({Capacitor:{getPlatform:()=> 'android'}}))
vi.mock('capacitor-plugin-cdv-purchase',()=>({store:play.store,ProductType:{NON_CONSUMABLE:'once'},Platform:{GOOGLE_PLAY:'android'}}))
afterEach(()=>{vi.unstubAllGlobals();vi.resetModules();play.product.owned=false})

it('ignora el indicador Premium antiguo y vuelve a comprobar compra y revocación en Play',async()=>{
 vi.stubGlobal('localStorage',{getItem:(key:string)=>key==='petlog-premium'?'1':null})
 vi.stubGlobal('window',new EventTarget())
 const premium=await import('../src/monetize/premium')
 expect(premium.isPremium()).toBe(false)
 play.product.owned=true
 await premium.startPremium()
 expect(premium.isPremium()).toBe(true)
 play.product.owned=false
 window.dispatchEvent(new Event('online'))
 await vi.waitFor(()=>expect(premium.isPremium()).toBe(false))
})
