'use client'

import { useState } from 'react'
import { ingredientsToLines, parseNameValueLines } from '@/lib/recipes'
import {
  UNIT_LABEL,
  DEFAULT_G,
  convertUnits,
  emptyItem,
  gramsPer,
  parseAmount,
  problemText,
  costOf,
  unitPrice,
  type CostItem,
  type CostItemMap,
  type CostKind,
  type ItemUsage,
  type PackUnit,
  type UseUnit,
} from '@/lib/cost'
import { NumField, TextField } from './fields'

type Filter = 'all' | 'todo' | 'done'

/** 값이 다 들어가서 계산에 쓸 수 있는 재료인가 */
export function isReady(u: ItemUsage, items: CostItemMap): boolean {
  const item = items[u.name]
  if (item?.kind === 'alias') return true
  if (!item || !unitPrice(u.name, items)) return false
  return !(needsConvert(item, u).length > 0)
}

/** 꼭 받아야 하는 환산값 (T·t·oz는 기본값이 있어 빠진다) */
function needsConvert(item: CostItem, u: ItemUsage) {
  return convertUnits(item, u.units).filter((x) => gramsPer(x, item) == null)
}

export function ItemTab({
  usages,
  items,
  patchItem,
}: {
  usages: ItemUsage[]
  items: CostItemMap
  patchItem: (name: string, patch: Partial<CostItem>) => void
}) {
  const [filter, setFilter] = useState<Filter>('all')
  const [query, setQuery] = useState('')
  // 입력하는 도중에 줄이 사라지지 않도록, 거를 목록은 버튼을 누른 순간에 정한다
  const [picked, setPicked] = useState<Set<string> | null>(null)

  function choose(f: Filter) {
    setFilter(f)
    setPicked(
      f === 'all'
        ? null
        : new Set(usages.filter((u) => isReady(u, items) === (f === 'done')).map((u) => u.name))
    )
  }

  const [open, setOpen] = useState<string | null>(null)
  const q = query.trim()
  const hit = usages.filter((u) => (!picked || picked.has(u.name)) && (!q || u.name.includes(q)))
  // 이름만 묶어둔 줄은 입력할 게 없으니 맨 아래로
  const isAlias = (u: ItemUsage) => items[u.name]?.kind === 'alias'
  const list = [...hit.filter((u) => !isAlias(u)), ...hit.filter(isAlias)]
  const names = usages.map((u) => u.name)

  return (
    <>
      <p className="mb-3 text-[12.5px] leading-relaxed text-muted">
        재료를 누르면 매입가를 넣거나 고칠 수 있습니다. 많이 쓰는 재료부터 나옵니다.
      </p>
      <div className="mb-3 flex flex-wrap gap-2">
        <input
          type="search"
          aria-label="재료 찾기"
          placeholder="재료 찾기"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          className="fld-input min-w-[140px] !w-auto flex-1 !py-2"
        />
        {(
          [
            ['all', '전체'],
            ['todo', '미입력'],
            ['done', '입력 완료'],
          ] as const
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            aria-pressed={filter === key}
            onClick={() => choose(key)}
            className={`min-h-[40px] rounded-full border px-3.5 text-[13px] font-bold ${
              filter === key ? 'border-brand bg-brand/10 text-brand-deep' : 'border-line bg-white text-ink-2'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      <div className="overflow-hidden rounded-card border border-line bg-surface shadow-card">
        {list.length === 0 && (
          <p className="px-4 py-8 text-center text-[13px] text-muted">해당하는 재료가 없습니다.</p>
        )}
        {list.map((u) => (
          <ItemRow
            key={u.name}
            usage={u}
            item={items[u.name] ?? emptyItem(u.name)}
            items={items}
            names={names}
            open={open === u.name}
            onToggle={() => setOpen(open === u.name ? null : u.name)}
            patch={(p) => patchItem(u.name, p)}
          />
        ))}
      </div>
    </>
  )
}

function ItemRow({
  usage,
  item,
  items,
  names,
  open,
  onToggle,
  patch,
}: {
  usage: ItemUsage
  item: CostItem
  items: CostItemMap
  names: string[]
  open: boolean
  onToggle: () => void
  patch: (p: Partial<CostItem>) => void
}) {
  const converts = item.kind === 'alias' ? [] : convertUnits(item, usage.units)
  const price = item.kind === 'alias' ? null : unitPrice(item.name, items)
  const ready = isReady(usage, items)

  return (
    <div className="border-b border-line-soft px-3 last:border-b-0 sm:px-4">
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={open}
        className="flex min-h-[48px] w-full items-center gap-2 text-left"
      >
        <span className="min-w-0 flex-1 truncate text-[14px] font-bold">{item.name}</span>
        {item.kind === 'alias' ? (
          <span className="text-[12px] text-muted">= {item.alias_of || '선택 필요'}</span>
        ) : (
          <span className={`pill ${ready ? 'pill-g' : 'bg-line-soft text-muted'}`}>
            {price ? perUnit(price) + (ready ? '' : ' · 무게 필요') : '미입력'}
          </span>
        )}
        <span className={`text-[11px] text-muted transition ${open ? 'rotate-90' : ''}`}>▶</span>
      </button>
      {open && (
      <div className="grid gap-x-4 pb-3 gap-y-2 sm:grid-cols-[1fr_330px] sm:items-start">
        <div className="min-w-0">
          <p className="text-[11.5px] leading-relaxed text-muted">
            {usedIn(usage)}
          </p>
          <select
            aria-label={`${item.name} 종류`}
            value={item.kind}
            onChange={(e) => patch({ kind: e.target.value as CostKind })}
            className="mt-1 min-h-[36px] max-w-full rounded-md border-0 bg-transparent p-0 text-[12px] font-semibold text-ink-2 underline"
          >
            <option value="buy">사 오는 재료</option>
            <option value="batch">매장에서 만드는 재료</option>
            <option value="alias">다른 재료와 같은 것</option>
          </select>
        </div>

        <div className="space-y-2">
          {item.kind === 'buy' && (
            <PackFields item={item} patch={patch} />
          )}

          {item.kind === 'batch' && <BatchEditor item={item} items={items} patch={patch} />}

          {item.kind === 'alias' && (
            <select
              aria-label={`${item.name}와 같은 재료`}
              value={item.alias_of}
              onChange={(e) => patch({ alias_of: e.target.value })}
              className="fld-input !py-2"
            >
              <option value="">어떤 재료와 같은가요?</option>
              {names
                .filter((n) => n !== item.name && items[n]?.kind !== 'alias')
                .sort((a, b) => a.localeCompare(b, 'ko'))
                .map((n) => (
                  <option key={n} value={n}>
                    {n}
                  </option>
                ))}
            </select>
          )}

          <ConvertFields item={item} units={converts} patch={patch} />

          {item.kind !== 'alias' && (usage.blanks > 0 || item.default_amount) && (
            <label className="flex items-center gap-2 text-[12.5px] text-ink-2">
              <span className="flex-1">
                1회 사용량{' '}
                <span className="text-muted">(수량 없는 메뉴 {usage.blanks}개에 적용)</span>
              </span>
              <span className="w-[120px]">
                <TextField
                  aria-label={`${item.name} 1회 사용량`}
                  placeholder="예: 2g"
                  value={item.default_amount}
                  onCommit={(v) => patch({ default_amount: v })}
                />
              </span>
            </label>
          )}
          {item.default_amount && !parseAmount(item.default_amount) && (
            <p className="text-[11.5px] text-bad">
              수량을 읽을 수 없어요. 5g, 1ea, 1/2T처럼 단위까지 적어주세요.
            </p>
          )}
        </div>
      </div>
      )}
    </div>
  )
}

export function BatchEditor({
  item,
  items,
  patch,
}: {
  item: CostItem
  items: CostItemMap
  patch: (p: Partial<CostItem>) => void
}) {
  const saved = ingredientsToLines(item.batch)
  const [text, setText] = useState(saved)
  // 이 재료 1g을 쓴다고 치고 계산해 보면 무엇이 비었는지 알 수 있다
  const check = item.batch.length > 0 ? costOf(item.name, '1g', items) : null

  return (
    <div className="space-y-2">
      <textarea
        aria-label={`${item.name} 배합`}
        rows={Math.max(3, item.batch.length)}
        placeholder={'한 줄에 하나씩\n설탕:300g\n맛소금:120g'}
        value={text}
        onChange={(e) => setText(e.target.value)}
        onBlur={() => {
          if (text === saved) return
          patch({
            batch: parseNameValueLines(text).map((l) => ({ name: l.name, amount: l.value })),
          })
        }}
        className="fld-input !px-2.5 !py-2 leading-relaxed"
      />
      <label className="flex items-center gap-2 text-[12.5px] text-ink-2">
        <span className="flex-1">
          완성량 <span className="text-muted">(비우면 배합 합계)</span>
        </span>
        <span className="w-[120px]">
          <NumField
            aria-label={`${item.name} 완성량`}
            placeholder="합계"
            suffix="g"
            value={item.batch_yield}
            onCommit={(v) => patch({ batch_yield: v })}
          />
        </span>
      </label>
      {check && !check.ok && (
        <p className="text-[11.5px] text-brand-deep">
          {check.problems.map(problemText).join(' · ')}
        </p>
      )}
    </div>
  )
}

function usedIn(u: ItemUsage): string {
  const parts = [...u.menus, ...u.batches.map((b) => `${b} 배합`)]
  return parts.length ? `${parts.length}곳 · ${parts.join(', ')}` : '지금 레시피에는 없음'
}

function perUnit({ price, unit }: { price: number; unit: PackUnit }): string {
  const n = price.toLocaleString('ko-KR', { maximumFractionDigits: price < 100 ? 2 : 0 })
  return `1${UNIT_LABEL[unit]} ₩${n}`
}

/** 얼마에 · 얼마만큼 · 단위 */
export function PackFields({
  item,
  patch,
  autoFocus,
}: {
  item: CostItem
  patch: (p: Partial<CostItem>) => void
  autoFocus?: boolean
}) {
  return (
    <div className="grid grid-cols-[1.3fr_1fr_84px] gap-2">
      <NumField
        aria-label={`${item.name} 매입가`}
        placeholder="매입가"
        autoFocus={autoFocus}
        suffix="원"
        allowZero
        value={item.pack_price}
        onCommit={(v) => patch({ pack_price: v })}
      />
      <NumField
        aria-label={`${item.name} 들어 있는 양`}
        placeholder="양"
        value={item.pack_qty}
        onCommit={(v) => patch({ pack_qty: v })}
      />
      <select
        aria-label={`${item.name} 단위`}
        value={item.pack_unit}
        onChange={(e) => patch({ pack_unit: e.target.value as PackUnit })}
        className="fld-input !px-2 !py-2"
      >
        {(['g', 'ml', 'ea', 'pk', 'box'] as const).map((u) => (
          <option key={u} value={u}>
            {UNIT_LABEL[u]}
          </option>
        ))}
      </select>
    </div>
  )
}

/** 1개·1팩 등이 몇 g인지 */
export function ConvertFields({
  item,
  units,
  patch,
}: {
  item: CostItem
  units: UseUnit[]
  patch: (p: Partial<CostItem>) => void
}) {
  return (
    <>
      {units.map((u) => (
        <label key={u} className="flex items-center gap-2 text-[12.5px] text-ink-2">
          <span className="flex-1">1{UNIT_LABEL[u]} 무게</span>
          <span className="w-[120px]">
            <NumField
              aria-label={`${item.name} 1${UNIT_LABEL[u]}의 무게`}
              placeholder={DEFAULT_G[u] ? `기본 ${DEFAULT_G[u]}` : '필요'}
              suffix="g"
              value={item.unit_g[u] ?? null}
              onCommit={(v) => {
                const unit_g = { ...item.unit_g }
                if (v) unit_g[u] = v
                else delete unit_g[u]
                patch({ unit_g })
              }}
            />
          </span>
        </label>
      ))}
    </>
  )
}
