import { useState, type ReactNode } from 'react'
import '../../stylesheets/datacat/autoscale.css'
import '../../stylesheets/datacat/ingester.css'

interface Props {
  title: string
  children: ReactNode
  className?: string
  note?: string
}

const AutoscaleSection = ({ title, children, className = '', note }: Props) => {
  const [open, setOpen] = useState(false)

  return (
    <div className={`as-section ${className}`}>
      <div className="as-section-header">
        <button type="button" className="ing-panel-toggle" onClick={() => setOpen(!open)} aria-expanded={open}>
          {title}
          <svg width="12" height="12" viewBox="0 0 10 10" fill="none" xmlns="http://www.w3.org/2000/svg" className={`stats-v ${open ? 'open' : ''}`}>
            <path d="M2 3.5L5 6.5L8 3.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </button>

        {note !== undefined && <span className="as-section-note">{note}</span>}
      </div>

      <div className={`as-collapse ${open ? 'open' : ''}`} inert={!open}>
        <div className="as-collapse-inner">{children}</div>
      </div>
    </div>
  )
}

export default AutoscaleSection
