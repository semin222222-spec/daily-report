'use client'

import { useEffect, useState } from 'react'

/**
 * 칸에서 나갈 때(또는 Enter) 한 번만 저장하는 입력칸.
 * parse가 undefined를 돌려주면 잘못된 값이므로 저장하지 않고 원래 값으로 되돌린다.
 */
function CommitField<T>({
  value,
  parse,
  onCommit,
  className = '',
  ...rest
}: {
  value: string
  parse: (s: string) => T | undefined
  onCommit: (v: T) => void
  className?: string
  placeholder?: string
  inputMode?: 'decimal' | 'text'
  list?: string
  autoFocus?: boolean
  'aria-label': string
}) {
  const [text, setText] = useState(value)
  useEffect(() => setText(value), [value])

  function commit() {
    if (text === value) return
    const v = parse(text)
    if (v === undefined) setText(value)
    else onCommit(v)
  }

  return (
    <input
      {...rest}
      type="text"
      value={text}
      onChange={(e) => setText(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === 'Enter' && !e.nativeEvent.isComposing) e.currentTarget.blur()
      }}
      className={`fld-input !px-2.5 !py-2 ${className}`}
    />
  )
}

const comma = (n: number) => n.toLocaleString('ko-KR', { maximumFractionDigits: 3 })

export function NumField({
  value,
  onCommit,
  allowZero = false,
  suffix,
  ...rest
}: {
  value: number | null
  onCommit: (v: number | null) => void
  allowZero?: boolean
  suffix?: string
  className?: string
  placeholder?: string
  autoFocus?: boolean
  'aria-label': string
}) {
  return (
    <span className="relative block">
      <CommitField
        {...rest}
        inputMode="decimal"
        className={`text-right tabular-nums ${suffix ? '!pr-7' : ''} ${rest.className ?? ''}`}
        value={value == null ? '' : comma(value)}
        parse={(s) => {
          const t = s.replace(/[,\s원₩]/g, '')
          if (!t) return null
          const n = Number(t)
          return Number.isFinite(n) && n >= 0 && (n > 0 || allowZero) ? n : undefined
        }}
        onCommit={onCommit}
      />
      {suffix && (
        <span className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-[12px] text-muted">
          {suffix}
        </span>
      )}
    </span>
  )
}

export function TextField({
  value,
  onCommit,
  ...rest
}: {
  value: string
  onCommit: (v: string) => void
  className?: string
  placeholder?: string
  list?: string
  'aria-label': string
}) {
  return <CommitField {...rest} value={value} parse={(s) => s.trim()} onCommit={onCommit} />
}
