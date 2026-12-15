import { useEffect, useState, type ReactNode } from 'react'
import { useNavigate } from 'react-router-dom'
import { backupFileName, createBackup, restoreBackup, serializeBackup } from '../../data/backup'
import { encryptBackup, decryptBackup, encryptedBackup } from '../../data/encryptedBackup'
import { memoryMode, mirrorStatus, repo } from '../../data/instance'
import { useSettings } from '../../data/hooks'
import { isNative, pickTextFile, saveFile } from '../../platform/files'
import { Seg, Sheet, confirmDialog } from '../components'
import { IconBack, IconNext } from '../icons'
import { Backdrop } from '../art/Backdrop'
import { SettingIcon } from '../art/TypeIcon'
import { IconLayer } from '../art/AppIconArt'
import type { PetKind } from '../art/pets'
import { canChangeAppIcon, getAppIcon, setAppIcon } from '../../platform/appIcon'
import { voiceShortcutText } from '../../platform/shortcut'
import { lang, LANGS, setLang, tl } from '../../i18n'
import { LanguageList } from './Language'
import { usePremium } from '../../monetize/hooks'
import { DEFAULT_REMINDERS } from '../../domain/reminders'
import { notificationPermission, remindersAvailable, refreshReminders } from '../../platform/reminders'
import { AccountDeletionLink } from '../AccountDeletion'
import { adsPrivacyRequired, showAdsPrivacyOptions } from '../../monetize/ads'

type Panel = 'theme' | 'tap' | 'backup' | 'privacy' | 'icon' | 'lang' | 'reminders' | null

const ICONS: { kind: PetKind; label: string }[] = [
  { kind: 'cat', label: tl('Gato') },
  { kind: 'dog', label: tl('Perro') },
  { kind: 'rabbit', label: tl('Conejo') },
  { kind: 'rodent', label: tl('Hámster') },
  { kind: 'bird', label: tl('Pájaro') },
  { kind: 'reptile', label: tl('Serpiente') },
]

const THEME = { system: tl('Automático'), light: tl('Claro'), dark: tl('Oscuro') } as const
const TAP = { instant: tl('Registrar al instante'), sheet: tl('Pedir detalles antes') } as const

const groups = [
  { id: 'general', title: tl('General'), icon: 'sliders' },
  { id: 'mimuko', title: tl('Mimuko'), icon: 'premium' },
  { id: 'data', title: tl('Datos y privacidad'), icon: 'privacy' },
] as const

const Item = ({ ico, title, sub, onClick, danger, popup }: { ico: ReactNode; title: string; sub?: string; onClick: () => void; danger?: boolean; popup?: boolean }) => (
    <button className={`list-item${danger ? ' danger' : ''}`} onClick={onClick} aria-haspopup={popup ? 'dialog' : undefined}>
      <span className="ico" aria-hidden="true">
        {ico}
      </span>
      <span className="txt">
        <b>{title}</b>
        {sub && <small>{sub}</small>}
      </span>
      {!danger && <IconNext />}
    </button>
  )

export function Settings() {
  const [group, setGroup] = useState<(typeof groups)[number] | null>(null)
  const settings = useSettings()
  const nav = useNavigate()
  const [panel, setPanel] = useState<Panel>(null)
  const premium = usePremium()
  const [permission,setPermission]=useState(false)
  const [notifyError,setNotifyError]=useState(false)
  useEffect(()=>{if(panel==='reminders')void notificationPermission().then(setPermission)},[panel])
  const [password,setPassword]=useState('')
  const [repeat,setRepeat]=useState('')
  const [protect,setProtect]=useState(true)
  const [backupBusy,setBackupBusy]=useState(false)
  const [pendingRestore,setPendingRestore]=useState<string|null>(null)
  const closeBackup=()=>{setPanel(null);setPassword('');setRepeat('');setPendingRestore(null);setMsg(null)}
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)
  const iconSupported = canChangeAppIcon()
  const [icon, setIcon] = useState<PetKind | null>(null)
  const [shortcut, setShortcut] = useState<string | null>(null)
  useEffect(() => {
    if (panel === 'icon') void voiceShortcutText().then(setShortcut)
  }, [panel, icon])
  const [iconMsg, setIconMsg] = useState<{ ok: boolean; text: string } | null>(null)
  useEffect(() => {
    if (iconSupported) getAppIcon().then(setIcon, () => setIcon(null))
  }, [iconSupported])
  if (!settings) return null
  const reminders=settings.reminders??DEFAULT_REMINDERS
  const updateReminders=async(patch:Partial<typeof reminders>)=>{
    setNotifyError(false)
    if(patch.enabled){const ok=await notificationPermission(true);setPermission(ok);if(!ok){setNotifyError(true);return}}
    try{await repo.saveSettings({reminders:{...reminders,...patch}});await refreshReminders()}catch{setNotifyError(true)}
  }

  const chooseIcon = async (kind: PetKind) => {
    if (kind === icon) return
    try {
      await setAppIcon(kind)
      setIcon(kind)
      setIconMsg({ ok: true, text: tl('Icono cambiado. El lanzador del teléfono puede tardar unos segundos en mostrarlo.') })
    } catch {
      setIconMsg({ ok: false, text: tl('No se pudo cambiar el icono en este teléfono.') })
    }
  }

  const backup = async () => {
    if(backupBusy)return
    if(protect && (password.length<12 || password!==repeat)){
      setMsg({ok:false,text:tl('Las contraseñas deben coincidir y tener al menos 12 caracteres.')});return
    }
    if(!protect && !(await confirmDialog(tl('La copia sin contraseña contiene datos privados legibles. ¿Continuar?'), { confirmLabel: tl('Guardar'), danger: false })))return
    setBackupBusy(true);setMsg(null)
    try {
      const file = await createBackup(repo)
      // Account-bound records belong in the authenticated professional export.
      file.data.professionalCases = file.data.professionalCases?.filter(c => !c.cloud && !c.shared)
      const blob = new Blob([protect?await encryptBackup(file,password):serializeBackup(file)], { type: 'application/json' })
      const result=await saveFile(blob, protect?backupFileName().replace('.json','-cifrada.json'):backupFileName(), tl('Copia de seguridad de Mimuko'))
      if(result!=='cancelled')setMsg({ ok: true, text: tl('Copia generada. Guárdala en un lugar seguro: contiene datos privados.') })
      setPassword('');setRepeat('')
    } catch (e) {
      setMsg({ ok: false, text: tl('No se pudo crear la copia: {0}', e instanceof Error ? e.message : 'error') })
    } finally {setBackupBusy(false)}
  }
  const restore = async () => {
    if(backupBusy)return
    setBackupBusy(true);setMsg(null)
    try {
      const text = pendingRestore ?? await pickTextFile()
      if (text === null) return
      if(encryptedBackup(text) && !pendingRestore){setPendingRestore(text);setPassword('');setRepeat('');return}
      const r = encryptedBackup(text)?await repo.importMerge((await decryptBackup(text,password)).data):await restoreBackup(repo,text)
      setPendingRestore(null);setPassword('');setRepeat('')
      setMsg({ ok: true, text: tl('Copia restaurada: {0} registros nuevos, {1} actualizados.', r.added, r.updated) })
    } catch (e) {
      setMsg({ ok: false, text: e instanceof Error ? e.message : tl('No se pudo restaurar la copia.') })
    } finally {setBackupBusy(false)}
  }

  const storage = isNative()
    ? mirrorStatus().lastError
      ? tl('Aviso: la copia automática interna falló en el último intento. Haz una copia manual.')
      : tl('Además de la base de datos, la app guarda una copia interna automática en su carpeta privada por si el sistema limpia el almacenamiento.')
    : memoryMode
      ? tl('En esta vista de demostración los datos solo están en memoria y se borran al cerrarla.')
      : tl('En el navegador, los datos se guardan en el almacenamiento del propio navegador.')

  return (
    <div className="app settings-page">
      <Backdrop scene="settings" />
      <header className="topbar" inert={!!group}>
        <button className="icon-btn" onClick={() => (history.length > 1 ? nav(-1) : nav('/'))} aria-label={tl('Volver')}>
          <IconBack />
        </button>
        <h1>{tl('Ajustes')}</h1>
      </header>
      <main className="screen settings-menu" inert={!!group}>
        <div className="list">
          <Item
            ico={<SettingIcon name="premium" />}
            title={premium.premium ? tl('Mimuko Premium') : tl('Conseguir Premium')}
            sub={premium.premium ? tl('Activado. ¡Gracias!') : [tl('Sin anuncios'), tl('Un solo pago'), premium.price].filter(Boolean).join(' · ')}
            onClick={() => nav('/premium')}
          />
        </div>
        {groups.map(g => (
          <div className="list" key={g.id}>
            <Item popup ico={<SettingIcon name={g.icon} />} title={g.title} onClick={() => setGroup(g)} />
          </div>
        ))}
        <p className="hint about">
          {tl('Mimuko')}{' '}{__APP_VERSION__} {tl('· organiza lo que registras; no sustituye al veterinario')}
        </p>
      </main>

      {group && !panel && (
        <Sheet title={group.title} onClose={() => setGroup(null)}>
          <div className="settings-options">
            {group.id === 'general' && (
              <div className="list">
                <Item ico={<SettingIcon name="language" />} title={tl('Idioma')} sub={LANGS.find((l) => l.code === lang())?.name} onClick={() => setPanel('lang')} />
                <Item ico={<SettingIcon name="theme" />} title={tl('Apariencia')} sub={THEME[settings.theme]} onClick={() => setPanel('theme')} />
                <Item ico={<SettingIcon name="tap" />} title={tl('Al tocar un botón')} sub={TAP[settings.tapMode]} onClick={() => setPanel('tap')} />
                {iconSupported && (
                  <Item
                    ico={
                      <span className="app-ico-mini">
                        <IconLayer layer="full" kind={icon ?? 'cat'} />
                      </span>
                    }
                    title={tl('Icono de la app')}
                    sub={ICONS.find((i) => i.kind === icon)?.label ?? tl('Gato')}
                    onClick={() => {
                      setIconMsg(null)
                      setPanel('icon')
                    }}
                  />
                )}
                {remindersAvailable()&&<Item ico={<SettingIcon name="tap" />} title={tl('Recordatorios')} sub={reminders.enabled?tl('Activados'):tl('Desactivados')} onClick={()=>setPanel('reminders')}/>}
              </div>
            )}
            {group.id === 'mimuko' && (
              <div className="list">
                <Item ico={<SettingIcon name="card" />} title={tl('Cambiar de perfil')} sub={tl('Mimuko Profesional')} onClick={()=>nav('/perfiles')}/>
                {adsPrivacyRequired() && (
                  <Item ico={<SettingIcon name="privacy" />} title={tl('Privacidad de los anuncios')} sub={tl('Cambiar tu consentimiento')} onClick={() => void showAdsPrivacyOptions()} />
                )}
              </div>
            )}
            {group.id === 'data' && (
              <>
                <div className="list">
                  <Item ico={<SettingIcon name="share" />} title={tl('Compartir con otros dueños')} sub={tl('Llevar el diario entre varias personas')} onClick={() => nav('/compartir')} />
                  <Item ico={<SettingIcon name="backup" />} title={tl('Copia de seguridad')} sub={tl('Guardar o restaurar tus datos')} onClick={() => setPanel('backup')} />
                  <Item ico={<SettingIcon name="privacy" />} title={tl('Privacidad')} sub="Firebase, WhatsApp, Anthropic y AdMob" onClick={() => setPanel('privacy')} />
                </div>
                <div className="list">
                  <div className="list-item">
                    <span className="ico" aria-hidden="true"><SettingIcon name="privacy" /></span>
                    <div className="txt"><b><AccountDeletionLink /></b><small>{tl('Cuenta de Mimuko y datos asociados, incluidos los de la nube')}</small></div>
                  </div>
                  <Item
                    danger
                    ico={<SettingIcon name="trash" />}
                    title={tl('Borrar todos los datos')}
                    sub={tl('Solo en este dispositivo. No elimina tu cuenta.')}
                    onClick={async () => {
                      if (await confirmDialog(tl('Se borrarán TODAS las mascotas y registros de este dispositivo. Esta acción no se puede deshacer.'), { confirmLabel: tl('Borrar todo') })) {
                        await repo.wipeAll()
                        nav('/', { replace: true })
                      }
                    }}
                  />
                </div>
              </>
            )}
          </div>
        </Sheet>
      )}
      {panel === 'theme' && (
        <Sheet title={tl('Apariencia')} onClose={() => setPanel(null)}>
          <Seg
            label={tl('Tema')}
            value={settings.theme}
            onChange={(theme) => repo.saveSettings({ theme })}
            options={[
              { value: 'system', label: THEME.system },
              { value: 'light', label: THEME.light },
              { value: 'dark', label: THEME.dark },
            ]}
          />
          <p className="hint">{tl('«Automático» sigue el modo claro u oscuro del teléfono.')}</p>
        </Sheet>
      )}
      {panel === 'tap' && (
        <Sheet title={tl('Al tocar un botón')} onClose={() => setPanel(null)}>
          <div className="choices" role="radiogroup" aria-label={tl('Modo de registro')}>
            {(
              [
                { value: 'instant', text: tl('Un toque guarda la fecha y la hora. La intensidad o una nota se añaden después, si quieres.') },
                { value: 'sheet', text: tl('Cada toque abre el registro para completarlo antes de guardar.') },
              ] as const
            ).map((o) => (
              <button
                key={o.value}
                type="button"
                role="radio"
                aria-checked={settings.tapMode === o.value}
                className="choice"
                onClick={() => repo.saveSettings({ tapMode: o.value })}
              >
                <span className="dot" aria-hidden="true" />
                <span>
                  <b>{TAP[o.value]}</b>
                  <span>{o.text}</span>
                </span>
              </button>
            ))}
          </div>
        </Sheet>
      )}
      {panel === 'reminders'&&<Sheet title={tl('Recordatorios')} onClose={()=>setPanel(null)}>
        <label className="health-check"><input type="checkbox" checked={reminders.enabled} onChange={e=>void updateReminders({enabled:e.target.checked})}/>{tl('Activar avisos del teléfono')}</label>
        <label className="health-check"><input type="checkbox" checked={reminders.medication} onChange={e=>void updateReminders({medication:e.target.checked})}/>{tl('Medicación')}</label>
        <label className="health-check"><input type="checkbox" checked={reminders.agenda} onChange={e=>void updateReminders({agenda:e.target.checked})}/>{tl('Agenda')}</label>
        <label className="field"><span className="lbl">{tl('Antelación del aviso')}</span><select className="input" value={reminders.leadMinutes} onChange={e=>void updateReminders({leadMinutes:Number(e.target.value)})}><option value={0}>{tl('A la hora prevista')}</option>{[15,30,60,1440].map(n=><option key={n} value={n}>{tl('{0} minutos antes',n)}</option>)}</select></label>
        <p className="hint">{tl('Las citas del veterinario avisan una semana antes y un día antes, a las 10:00.')}</p>
        <p className="hint">{tl('Android puede retrasar los avisos. Abre Mimuko regularmente para actualizar los próximos 60 días. Los avisos no sustituyen la pauta veterinaria.')}</p>
        {(!permission&&reminders.enabled||notifyError)&&<p role="alert" className="error">{tl('No se pudieron activar los avisos. Revisa los permisos de notificación en Android.')}</p>}
      </Sheet>}
      {panel === 'backup' && (
        <Sheet title={tl('Copia de seguridad')} onClose={()=>{if(!backupBusy)closeBackup()}}>
          <p className="hint">Las fichas vinculadas a una cuenta profesional se exportan por separado desde Pacientes → Seleccionar fichas → Exportar.</p>
          <p className="muted">{tl('Guarda una copia protegida. Si pierdes la contraseña, no podrás recuperarla.')}</p>
          {!pendingRestore&&<label className="health-check"><input type="checkbox" checked={protect} onChange={e=>setProtect(e.target.checked)}/>{tl('Cifrar con contraseña')}</label>}
          {(protect||pendingRestore)&&<label className="field"><span className="lbl">{tl('Contraseña')}</span><input type="password" autoComplete={pendingRestore?'current-password':'new-password'} className="input" value={password} onChange={e=>setPassword(e.target.value)}/></label>}
          {protect&&!pendingRestore&&<label className="field"><span className="lbl">{tl('Repetir contraseña')}</span><input type="password" autoComplete="new-password" className="input" value={repeat} onChange={e=>setRepeat(e.target.value)}/></label>}
          {!pendingRestore&&<button className="btn primary block" onClick={backup} disabled={memoryMode||backupBusy}>
            {tl('Guardar copia en un archivo')}
          </button>}
          <button className="btn block" onClick={restore} disabled={memoryMode||backupBusy}>
            {pendingRestore?tl('Descifrar y restaurar'):tl('Restaurar o combinar una copia')}
          </button>
          {pendingRestore&&<button className="btn" onClick={()=>{setPendingRestore(null);setPassword('');setMsg(null)}} disabled={backupBusy}>{tl('Cancelar')}</button>}
          {msg ? (
            <p role="status" className={msg.ok ? 'status ok' : 'status err'}>
              {msg.text}
            </p>
          ) : (
            memoryMode && <p className="hint">{tl('No disponible en la vista de demostración.')}</p>
          )}
        </Sheet>
      )}
      {panel === 'lang' && (
        <Sheet title={tl('Idioma')} onClose={() => setPanel(null)}>
          <LanguageList current={lang()} onPick={(l) => (l === lang() ? setPanel(null) : setLang(l))} />
          <p className="hint">{tl('Los comandos de voz, de momento, solo funcionan en español.')}</p>
        </Sheet>
      )}
      {panel === 'icon' && (
        <Sheet title={tl('Icono de la app')} onClose={() => setPanel(null)}>
          <div className="icon-grid" role="radiogroup" aria-label={tl('Icono de la app')}>
            {ICONS.map((i) => (
              <button key={i.kind} className="icon-opt" role="radio" aria-checked={icon === i.kind} onClick={() => chooseIcon(i.kind)}>
                <span className="pic">
                  <IconLayer layer="full" kind={i.kind} />
                </span>
                <span>{i.label}</span>
              </button>
            ))}
          </div>
          {iconMsg ? (
            <p className={`status ${iconMsg.ok ? 'ok' : 'err'}`} role="status">
              {iconMsg.text}
            </p>
          ) : (
            <p className="hint">{tl('Cambia el icono en la pantalla de inicio. Algunos lanzadores quitan el acceso directo del escritorio al cambiarlo: la app sigue en el cajón de aplicaciones y tus datos no se tocan.')}</p>
          )}
          {shortcut && <p className="hint">{shortcut}</p>}
        </Sheet>
      )}
      {panel === 'privacy' && (
        <Sheet title={tl('Privacidad')} onClose={() => setPanel(null)}>
          <p>{tl('El diario se guarda localmente por defecto. Firebase gestiona cuentas profesionales, equipos y datos compartidos. Los avisos autorizados envían teléfono y cita a WhatsApp (Meta). Solo con tu permiso se envían las fotos seleccionadas a Anthropic para leer el pasaporte.')}
          </p>
          <p>
            {tl('Solo los dueños sin Premium ven banners de Google AdMob y anuncios ocasionales a pantalla completa. El perfil profesional no muestra anuncios. Los anuncios no son personalizados y no reciben nada de lo que anotas; Google sí recibe datos técnicos del teléfono (como el identificador de publicidad) para mostrarlos y evitar fraudes. Con Premium no se carga ningún anuncio.')}</p>
          <p>
            {tl('Al compartir una mascota con otros dueños, sus datos se envían a un servidor de Google (Firebase) para que los demás los reciban. Van')}{' '}<b>{tl('cifrados en tu móvil')}</b> {tl('con una clave que solo está en la invitación: el servidor no puede leerlos.')}
          </p>
          <p>
            {tl('Al anotar por voz, el micrófono solo se activa mientras lo usas. El dictado lo hace el reconocimiento de voz de Android: si el teléfono tiene el idioma descargado se hace en el propio móvil; si no, el servicio de voz del teléfono puede usar internet. Mimuko no guarda el audio.')}
          </p>
          <p>
            {tl('Las facturas de Gastos se leen en el propio teléfono (ML Kit de Google): la imagen no sale del móvil. ML Kit envía a Google datos técnicos de uso, como el modelo del teléfono o los errores.')}
          </p>
          <p className="hint">{storage}</p>
        </Sheet>
      )}
    </div>
  )
}
