import * as React from 'react'
import { cn } from '@/lib/utils'

/** Muestra el formato de WhatsApp (*negrita*, _cursiva_) como se verá en el chat. */
export function WhatsAppPreview({ text, className }: { text: string; className?: string }) {
  const parts = text.split(/(\*[^*\n]+\*|_[^_\n]+_)/g)
  return (
    <div className={cn('max-w-xl rounded-lg border bg-card px-4 py-3 text-sm leading-relaxed whitespace-pre-wrap shadow-xs', className)}>
      {parts.map((p, i) =>
        /^\*[^*]+\*$/.test(p) ? (
          <strong key={i}>{p.slice(1, -1)}</strong>
        ) : /^_[^_]+_$/.test(p) ? (
          <em key={i}>{p.slice(1, -1)}</em>
        ) : (
          <React.Fragment key={i}>{p}</React.Fragment>
        )
      )}
    </div>
  )
}
