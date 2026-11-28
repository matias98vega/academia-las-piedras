import * as React from 'react'
import { Label } from '@/components/ui/label'
import { cn } from '@/lib/utils'

export function Field({ label, hint, error, children, className, htmlFor }: { label: string; hint?: React.ReactNode; error?: React.ReactNode; children: React.ReactNode; className?: string; htmlFor?: string }) {
  return (
    <div className={cn('flex flex-col gap-2', className)}>
      <Label htmlFor={htmlFor}>{label}</Label>
      {children}
      {error ? (
        <p key="error" className="animate-fade text-xs text-destructive">
          {error}
        </p>
      ) : hint ? (
        <p key="hint" className="animate-fade text-xs text-muted-foreground">
          {hint}
        </p>
      ) : null}
    </div>
  )
}
