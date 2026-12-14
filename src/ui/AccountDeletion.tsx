import { tl } from '../i18n'
import { useState } from 'react'
import { openExternal } from '../platform/files'
import { ACCOUNT_DELETION_URL } from '../domain/accountDeletion'

// This action opens a public request page. It never authenticates, sends an email or erases anything.
export function AccountDeletionLink({ className }: { className?: string }) {
  const [failed, setFailed] = useState(false)
  return <>
    <a className={className} href={ACCOUNT_DELETION_URL} target="_blank" rel="noopener noreferrer"
      onClick={event => {
        if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
        event.preventDefault()
        setFailed(false)
        void openExternal(ACCOUNT_DELETION_URL).then(ok => { if (!ok) setFailed(true) })
      }}>{tl('Solicitar la eliminación de mi cuenta')}</a>
    {failed && <p role="status" className="hint">{tl('Si no se abre el navegador, copia esta dirección:')} <span style={{ overflowWrap: 'anywhere' }}>{ACCOUNT_DELETION_URL}</span></p>}
  </>
}
