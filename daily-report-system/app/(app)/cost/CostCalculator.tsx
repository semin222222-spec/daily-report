'use client'

import { useMemo, useRef, useState } from 'react'
import type { Recipe, RecipeCategory } from '@/lib/recipes'
import {
  collectItems,
  emptyItem,
  emptyMenu,
  menuCost,
  unitPrice,
  type CostItem,
  type CostItemMap,
  type CostMenu,
} from '@/lib/cost'
import { pct } from '@/lib/format'
import type { SaveResult } from './actions'
import { ItemTab } from './ItemTab'
import { MenuTab } from './MenuTab'

export function CostCalculator({
  categories,
  recipes,
  initialItems,
  initialMenus,
  saveItem,
  saveMenu,
}: {
  categories: RecipeCategory[]
  recipes: Recipe[]
  initialItems: CostItem[]
  initialMenus: CostMenu[]
  saveItem: (item: CostItem) => Promise<SaveResult>
  saveMenu: (menu: CostMenu) => Promise<SaveResult>
}) {
  const [tab, setTab] = useState<'menu' | 'item'>('menu')
  const [items, setItems] = useState<CostItemMap>(() =>
    Object.fromEntries(initialItems.map((i) => [i.name, i]))
  )
  const [menus, setMenus] = useState<Record<string, CostMenu>>(() =>
    Object.fromEntries(initialMenus.map((m) => [m.recipe_id, m]))
  )
  // 연달아 고칠 때 직전 값을 놓치지 않도록 항상 최신 값을 들고 있는다
  const latest = useRef({ items, menus })
  const [pending, setPending] = useState(0)
  const [saved, setSaved] = useState(false)
  const [error, setError] = useState('')

  async function run(label: string, job: () => Promise<SaveResult>) {
    setPending((n) => n + 1)
    try {
      const r = await job()
      if (r.ok) setSaved(true)
      else setError(`"${label}" 저장 실패: ${r.error}`)
    } catch {
      setError(`"${label}" 저장 실패: 인터넷 연결을 확인하고 다시 입력해 주세요.`)
    } finally {
      setPending((n) => n - 1)
    }
  }

  function patchItem(name: string, patch: Partial<CostItem>) {
    const next = { ...(latest.current.items[name] ?? emptyItem(name)), ...patch }
    latest.current.items = { ...latest.current.items, [name]: next }
    setItems(latest.current.items)
    void run(name, () => saveItem(next))
  }

  function patchMenu(recipe: Recipe, patch: Partial<CostMenu>) {
    const next = { ...(latest.current.menus[recipe.id] ?? emptyMenu(recipe.id)), ...patch }
    latest.current.menus = { ...latest.current.menus, [recipe.id]: next }
    setMenus(latest.current.menus)
    void run(recipe.name, () => saveMenu(next))
  }

  const costs = useMemo(
    () =>
      Object.fromEntries(
        recipes.map((r) => [r.id, menuCost(r, menus[r.id] ?? emptyMenu(r.id), items)])
      ),
    [recipes, menus, items]
  )
  const usages = useMemo(() => collectItems(recipes, menus, items), [recipes, menus, items])

  const done = Object.values(costs).filter((c) => c.complete)
  const rated = done.filter((c) => c.rate != null)
  const avgRate = rated.length ? rated.reduce((s, c) => s + c.rate!, 0) / rated.length : null
  const real = usages.filter((u) => items[u.name]?.kind !== 'alias')
  const priced = real.filter((u) => unitPrice(u.name, items)).length

  return (
    <>
      <div className="mb-4 grid grid-cols-3 gap-2 sm:gap-3">
        <Stat label="매입가 입력" value={`${priced}/${real.length}`} sub="재료" />
        <Stat label="원가 계산 완료" value={`${done.length}/${recipes.length}`} sub="메뉴" />
        <Stat
          label="평균 원가율"
          value={avgRate == null ? '–' : pct(avgRate)}
          sub={rated.length ? `완료 ${rated.length}개 기준` : '완료된 메뉴 없음'}
        />
      </div>

      <div className="mb-3 flex items-center gap-2">
        <div className="flex rounded-[12px] border border-line bg-white p-1" role="tablist">
          {(
            [
              ['menu', '메뉴별 원가'],
              ['item', '재료 매입가'],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={tab === key}
              onClick={() => setTab(key)}
              className={`min-h-[40px] rounded-[9px] px-3.5 text-[13.5px] font-bold transition ${
                tab === key ? 'bg-brand text-white' : 'text-ink-2 hover:text-ink'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
        <span className="ml-auto text-[12px] text-muted" role="status">
          {pending > 0 ? '저장 중…' : saved && !error ? '저장됨' : '칸을 벗어나면 저장'}
        </span>
      </div>

      {error && (
        <div
          role="alert"
          className="mb-3 flex items-center gap-2 rounded-[10px] bg-bad/10 px-3 py-2 text-[13px] text-bad"
        >
          <span className="flex-1">{error}</span>
          <button type="button" onClick={() => setError('')} className="min-h-[40px] px-2 font-bold">
            닫기
          </button>
        </div>
      )}

      {tab === 'menu' ? (
        <MenuTab
          categories={categories}
          recipes={recipes}
          menus={menus}
          costs={costs}
          itemNames={real.map((u) => u.name)}
          patchMenu={patchMenu}
        />
      ) : (
        <ItemTab usages={usages} items={items} patchItem={patchItem} />
      )}
    </>
  )
}

function Stat({ label, value, sub }: { label: string; value: string; sub: string }) {
  return (
    <div className="rounded-card border border-line bg-surface px-3 py-3 shadow-card sm:px-[18px]">
      <div className="text-[11.5px] font-semibold text-muted sm:text-[12.5px]">{label}</div>
      <div className="mt-1 text-[19px] font-extrabold tabular-nums sm:text-[22px]">{value}</div>
      <div className="text-[11px] text-muted">{sub}</div>
    </div>
  )
}
