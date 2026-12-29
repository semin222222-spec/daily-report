'use client'

import { useMemo, useRef, useState } from 'react'
import type { Recipe, RecipeCategory } from '@/lib/recipes'
import {
  collectItems,
  emptyItem,
  emptyMenu,
  menuCost,
  menuTodos,
  type CostItem,
  type CostItemMap,
  type CostMenu,
} from '@/lib/cost'
import { pct } from '@/lib/format'
import type { SaveResult } from './actions'
import { Guide } from './Guide'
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
  /** 한 개씩 묻는 입력 화면을 열어둔 메뉴 */
  const [guide, setGuide] = useState<string | null>(null)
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
  const finished = rated.length

  // 남은 재료가 적은 메뉴부터 권한다. 하나 끝낼 때마다 겹치는 재료가 빠져 다음이 짧아진다.
  const todos = Object.fromEntries(
    recipes.map((r) => [r.id, menuTodos(costs[r.id], items).length])
  )
  const nextOf = (skip?: string) =>
    recipes
      .filter((r) => r.id !== skip && costs[r.id].lines.length > 0)
      .filter((r) => !costs[r.id].complete || costs[r.id].rate == null)
      .sort((a, b) => todos[a.id] - todos[b.id])[0]
  const next = nextOf()
  const guided = recipes.find((r) => r.id === guide)

  const status = (
    <span className="ml-auto text-[12px] text-muted" role="status">
      {pending > 0 ? '저장 중…' : saved && !error ? '저장됨' : '자동 저장'}
    </span>
  )
  const alert = error && (
    <div
      role="alert"
      className="mb-3 flex items-center gap-2 rounded-[10px] bg-bad/10 px-3 py-2 text-[13px] text-bad"
    >
      <span className="flex-1">{error}</span>
      <button type="button" onClick={() => setError('')} className="min-h-[40px] px-2 font-bold">
        닫기
      </button>
    </div>
  )

  if (guided) {
    return (
      <>
        {alert}
        <Guide
          key={guided.id}
          recipe={guided}
          menu={menus[guided.id] ?? emptyMenu(guided.id)}
          cost={costs[guided.id]}
          items={items}
          usages={usages}
          next={nextOf(guided.id)}
          nextTodo={todos[nextOf(guided.id)?.id ?? ''] ?? 0}
          status={status}
          patchItem={patchItem}
          patchMenu={(p) => patchMenu(guided, p)}
          onOpen={setGuide}
          onClose={() => setGuide(null)}
        />
      </>
    )
  }

  return (
    <>
      <div className="card mb-5">
        <div className="flex items-baseline justify-between gap-3">
          <p className="text-[15.5px] font-bold">
            메뉴 {recipes.length}개 중 {finished}개 완성
          </p>
          {avgRate != null && (
            <p className="text-[12.5px] text-muted">
              평균 원가율 <b className="text-ink">{pct(avgRate)}</b>
            </p>
          )}
        </div>
        <div className="bar mt-2.5" aria-hidden>
          <span style={{ width: `${recipes.length ? (finished / recipes.length) * 100 : 0}%` }} />
        </div>
        {next && (
          <button type="button" onClick={() => setGuide(next.id)} className="btn mt-4 w-full">
            {finished ? '이어서 넣기' : '여기서 시작'}: {next.name}
            {todos[next.id] > 0 ? ` (재료 ${todos[next.id]}개)` : ' (판매가만)'}
          </button>
        )}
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
        {status}
      </div>

      {alert}

      {tab === 'menu' ? (
        <MenuTab
          categories={categories}
          recipes={recipes}
          menus={menus}
          costs={costs}
          itemNames={real.map((u) => u.name)}
          todos={todos}
          onGuide={setGuide}
          patchMenu={patchMenu}
        />
      ) : (
        <ItemTab usages={usages} items={items} patchItem={patchItem} />
      )}
    </>
  )
}
