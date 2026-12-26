import { useRef, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { X } from 'lucide-react'
import * as Modal from '@radix-ui/react-dialog'
import { Button } from './ui'
import { useConnection } from './connection'

type Overlay = {
  children?: ReactNode
  title: string
  open: boolean
  onClose: () => void
  busy?: boolean
}
function Surface({ open, title, onClose, busy, children, sheet }: Overlay & { sheet?: boolean }) {
  const { t } = useTranslation('shell')
  const restore = useRef<HTMLElement | null>(null)
  const verifying = useConnection()?.privateHidden
  return (
    <Modal.Root
      open={open}
      onOpenChange={(show) => {
        if (!show && !busy) onClose()
      }}
    >
      <Modal.Portal>
        <Modal.Overlay
          className="gp-scrim"
          style={verifying ? { visibility: 'hidden' } : undefined}
        />
        <Modal.Content
          aria-describedby={undefined}
          className={'gp-theme gp-modal' + (sheet ? ' gp-sheet' : '')}
          style={verifying ? { visibility: 'hidden' } : undefined}
          onOpenAutoFocus={() => {
            restore.current = document.activeElement as HTMLElement
          }}
          onCloseAutoFocus={(e) => {
            if (restore.current?.isConnected) {
              e.preventDefault()
              restore.current.focus()
            }
          }}
        >
          <div className="gp-header">
            <Modal.Title>{title}</Modal.Title>
            <Modal.Close asChild>
              <Button variant="ghost" aria-label={t('close')} disabled={busy}>
                <X />
              </Button>
            </Modal.Close>
          </div>
          {children}
        </Modal.Content>
      </Modal.Portal>
    </Modal.Root>
  )
}
export function Sheet(props: Overlay) {
  return <Surface {...props} sheet />
}
export function Dialog(props: Overlay) {
  return <Surface {...props} />
}
