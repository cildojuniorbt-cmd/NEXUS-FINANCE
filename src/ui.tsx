// Componentes visuais compartilhados.
import { useEffect, useId } from 'react'
import type { ReactNode } from 'react'
import { X } from 'lucide-react'

export function Modal({ title, children, onClose }: { title: string; children: ReactNode; onClose: () => void }) {
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', k)
    return () => window.removeEventListener('keydown', k)
  }, [onClose])
  return <div className="modal-backdrop" onMouseDown={e => { if (e.target === e.currentTarget) onClose() }}>
    <div className="modal" role="dialog" aria-modal="true" aria-label={title}>
      <div className="modal-head"><h3>{title}</h3><button className="icon-button" onClick={onClose} aria-label="Fechar"><X size={18} /></button></div>
      {children}
    </div>
  </div>
}

export function Empty({ text }: { text: string }) { return <div className="empty">{text}</div> }

/** Logo NEXUS: "N" dourado facetado. */
export function NexusMark({ size = 44 }: { size?: number }) {
  const uid = useId().replace(/:/g, '')
  const g1 = `nx1${uid}`, g2 = `nx2${uid}`
  return <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden="true" className="nexus-mark">
    <defs>
      <linearGradient id={g1} x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#f6dfae" /><stop offset=".45" stopColor="#cfa86c" /><stop offset="1" stopColor="#8a6436" /></linearGradient>
      <linearGradient id={g2} x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#7a5528" /><stop offset="1" stopColor="#c9a46a" /></linearGradient>
    </defs>
    <path d="M8 58V6l10 4v24z" fill={`url(#${g1})`} />
    <path d="M8 6h12l26 36V54z" fill={`url(#${g2})`} opacity=".95" />
    <path d="M46 6l10 4v48l-10-4z" fill={`url(#${g1})`} />
    <path d="M18 34l10 14v10H18z" fill={`url(#${g1})`} opacity=".85" />
  </svg>
}
