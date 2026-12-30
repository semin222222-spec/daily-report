'use client'

import { useState } from 'react'
import type { Recipe, RecipeCategory } from '@/lib/recipes'
import {
  SOURCE_LABEL,
  emptyMenu,
  parseAmount,
  problemText,
  type CostLine,
  type CostMenu,
  type MenuCost,
} from '@/lib/cost'
import { pct, won } from '@/lib/format'
import { NumField, TextField } from './fields'

type Sort = 'rate' | 'cost' | 'menu'

/** 원가율이 이 이상이면 빨간색으로 알린다 (%) */
const RATE_WARN = 30
const RATE_HIGH = 40

/** 하나도 계산되지 않은 메뉴는 0%가 아니라 "모름"이다 */
function isUnknown(cost: MenuCost) {
  return cost.missing === cost.lines.length
}

function rateTone(cost: MenuCost): 'high' | 'warn' | null {
  if (isUnknown(cost) || cost.rate == null) return null
  return cost.rate >= RATE_HIGH ? 'high' : cost.rate >= RATE_WARN ? 'warn' : null
}

const TONE_CLASS = { high: 'bg-bad text-white', warn: 'bg-bad/10 text-bad' }

export function MenuTab({
  categories,
  recipes,
  menus,
  costs,
  itemNames,
  todos,
  onGuide,
  patchMenu,
}: {
  categories: RecipeCategory[]
  recipes: Recipe[]
  menus: Record<string, CostMenu>
  costs: Record<string, MenuCost>
  itemNames: string[]
  /** 메뉴별로 더 넣어야 하는 재료 수 */
  todos: Record<string, number>
  onGuide: (recipeId: string) => void
  patchMenu: (recipe: Recipe, patch: Partial<CostMenu>) => void
}) {
  const [open, setOpen] = useState<string | null>(null)
  const [sort, setSort] = useState<Sort>('rate')

  // 아직 모르는 메뉴는 맨 뒤로. 덜 채운 메뉴는 지금까지 계산된 "최소" 값으로 줄을 세운다
  const rank = (id: string) => {
    const c = costs[id]
    return isUnknown(c) ? -1 : (sort === 'cost' ? c.cost : c.rate) ?? -1
  }
  const groups =
    sort !== 'menu'
      ? [
          {
            id: sort,
            name: sort === 'rate' ? '원가율 높은 순' : '원가 금액 높은 순',
            list: [...recipes].sort((a, b) => rank(b.id) - rank(a.id)),
          },
        ]
      : categories
          .map((c) => ({
            id: c.id,
            name: c.name,
            list: recipes.filter((r) => r.category_id === c.id),
          }))
          .filter((g) => g.list.length > 0)

  return (
    <>
      <div className="mb-3 flex flex-wrap items-center gap-2 text-[12.5px] text-muted">
        <p className="min-w-0 flex-1">메뉴를 누르면 재료별 금액이 나옵니다.</p>
        <select
          aria-label="정렬"
          value={sort}
          onChange={(e) => setSort(e.target.value as Sort)}
          className="fld-input !w-auto !py-2"
        >
          <option value="rate">원가율 높은 순</option>
          <option value="cost">원가 금액 높은 순</option>
          <option value="menu">분류별</option>
        </select>
      </div>
      <p className="mb-3 flex flex-wrap items-center gap-x-2 gap-y-1 text-[12px] text-muted">
        <span className={`pill ${TONE_CLASS.high}`}>원가율 {RATE_HIGH}% 이상</span>
        <span className={`pill ${TONE_CLASS.warn}`}>
          {RATE_WARN}~{RATE_HIGH}%
        </span>
        <span>&ldquo;최소&rdquo;는 재료를 다 넣으면 더 올라갑니다.</span>
      </p>

      <datalist id="cost-item-names">
        {itemNames.map((n) => (
          <option key={n} value={n} />
        ))}
      </datalist>

      {groups.map((g) => (
        <section key={g.id} className="mb-5">
          <h3 className="mb-2 text-[13.5px] font-bold text-ink-2">{g.name}</h3>
          <div className="overflow-hidden rounded-card border border-line bg-surface shadow-card">
            {g.list.map((r) => (
              <MenuRow
                key={r.id}
                recipe={r}
                menu={menus[r.id] ?? emptyMenu(r.id)}
                cost={costs[r.id]}
                todo={todos[r.id]}
                onGuide={() => onGuide(r.id)}
                open={open === r.id}
                onToggle={() => setOpen(open === r.id ? null : r.id)}
                patch={(p) => patchMenu(r, p)}
              />
            ))}
          </div>
        </section>
      ))}
    </>
  )
}

function MenuRow({
  recipe,
  menu,
  cost,
  todo,
  onGuide,
  open,
  onToggle,
  patch,
}: {
  recipe: Recipe
  menu: CostMenu
  cost: MenuCost
  todo: number
  onGuide: () => void
  open: boolean
  onToggle: () => void
  patch: (p: Partial<CostMenu>) => void
}) {
  const empty = cost.lines.length === 0
  const finished = cost.complete && cost.rate != null
  const unknown = isUnknown(cost)
  const tone = rateTone(cost)
  const atLeast = cost.missing > 0 ? '최소 ' : ''

  return (
    <div className="border-b border-line-soft last:border-b-0">
      <div className="flex items-center gap-2 px-3 py-1.5 sm:px-4">
        <button
          type="button"
          onClick={onToggle}
          aria-expanded={open}
          className="flex min-h-[44px] min-w-0 flex-1 items-center gap-2 text-left"
        >
          <span className={`text-[11px] text-muted transition ${open ? 'rotate-90' : ''}`}>▶</span>
          <span className="min-w-0 flex-1 text-[14px] font-bold">{recipe.name}</span>
          {!unknown && (
            <span className="shrink-0 text-right tabular-nums">
              {cost.rate != null && (
                <span
                  className={
                    tone
                      ? `pill !text-[13px] ${TONE_CLASS[tone]}`
                      : `block text-[14px] font-extrabold ${finished ? '' : 'text-muted'}`
                  }
                >
                  {atLeast + pct(cost.rate)}
                </span>
              )}
              <span className="block text-[11.5px] text-muted">
                원가 {atLeast + won(cost.cost)}
              </span>
            </span>
          )}
        </button>
        {!finished &&
          (empty ? (
            <span className="text-[12px] text-muted">레시피에 재료 없음</span>
          ) : (
            <button type="button" onClick={onGuide} className="btn-ghost shrink-0 !px-3 !py-1.5 !text-xs">
              {todo > 0 ? `재료 ${todo}개 넣기` : '판매가 넣기'}
            </button>
          ))}
      </div>
      {open && (
        <div className="border-t border-line-soft bg-page/60 px-3 pt-3 sm:px-4">
          <MenuResult name={recipe.name} menu={menu} cost={cost} patch={patch} />
        </div>
      )}
      {open && <MenuDetail recipe={recipe} menu={menu} cost={cost} patch={patch} />}
    </div>
  )
}

/** 판매가 입력 + 원가·원가율·남는 돈 */
export function MenuResult({
  name,
  menu,
  cost,
  patch,
}: {
  name: string
  menu: CostMenu
  cost: MenuCost
  patch: (p: Partial<CostMenu>) => void
}) {
  // 아직 하나도 계산되지 않았으면 "₩0"이 아니라 빈 값으로 둔다
  const unknown = isUnknown(cost)
  const atLeast = cost.missing > 0 ? '최소 ' : ''
  const atMost = cost.missing > 0 ? '최대 ' : ''
  return (
    <>
      <label className="flex items-center gap-3 text-[13px] font-bold">
        <span className="flex-1">판매가</span>
        <span className="w-[150px]">
          <NumField
            aria-label={`${name} 판매가`}
            placeholder="0"
            suffix="원"
            value={menu.sale_price}
            onCommit={(v) => patch({ sale_price: v })}
          />
        </span>
      </label>
      <dl className="mt-3 grid grid-cols-3 gap-2 tabular-nums">
        <Figure label="원가" value={unknown ? '–' : atLeast + won(cost.cost)} />
        <Figure
          label="원가율"
          value={unknown || cost.rate == null ? '–' : atLeast + pct(cost.rate)}
          strong
          bad={rateTone(cost) != null}
        />
        <Figure
          label="남는 돈"
          value={unknown || cost.margin == null ? '–' : atMost + won(cost.margin)}
          bad={!unknown && cost.margin != null && cost.margin < 0}
        />
      </dl>
    </>
  )
}

function Figure({
  label,
  value,
  strong,
  bad,
}: {
  label: string
  value: string
  strong?: boolean
  bad?: boolean
}) {
  return (
    <div className="min-w-0">
      <dt className="text-[11.5px] text-muted">{label}</dt>
      <dd
        className={`text-[14px] ${strong ? 'font-extrabold' : 'font-semibold'} ${bad ? 'text-bad' : ''}`}
      >
        {value}
      </dd>
    </div>
  )
}

function MenuDetail({
  recipe,
  menu,
  cost,
  patch,
}: {
  recipe: Recipe
  menu: CostMenu
  cost: MenuCost
  patch: (p: Partial<CostMenu>) => void
}) {
  function setOverride(key: string, amount: string) {
    const overrides = { ...menu.overrides }
    if (amount) overrides[key] = amount
    else delete overrides[key]
    patch({ overrides })
  }

  // 추가 재료 줄은 menu.extras 순서 그대로 나온다
  const extraLines = cost.lines.filter((l) => l.line.source === 'extra')
  const recipeLines = cost.lines.filter((l) => l.line.source !== 'extra')

  return (
    <div className="bg-page/60 px-3 py-3 sm:px-4">
      {recipeLines.length > 0 && (
        <ul>
          {recipeLines.map(({ line, result }) => {
            const excluded = line.amountFrom === 'override' && line.amount === '0'
            return (
              <li
                key={line.key}
                className="grid grid-cols-[1fr_104px_76px] items-center gap-x-2 border-b border-line-soft py-1.5 last:border-b-0"
              >
                <LineName line={line} excluded={excluded} />
                <TextField
                  aria-label={`${line.name} 원가 계산용 수량`}
                  placeholder={line.recipeAmount || '예: 5g'}
                  className={line.amountFrom === 'override' ? '!border-brand/50' : ''}
                  value={line.amount}
                  onCommit={(v) => setOverride(line.key, v === line.recipeAmount ? '' : v)}
                />
                <span className="text-right text-[13px] font-semibold tabular-nums">
                  {result.ok ? won(result.value) : <span className="text-muted">–</span>}
                </span>
                <LineNote
                  line={line}
                  problems={result.ok ? [] : result.problems.map(problemText)}
                  excluded={excluded}
                  onExclude={() => setOverride(line.key, '0')}
                  onReset={() => setOverride(line.key, '')}
                />
              </li>
            )
          })}
        </ul>
      )}

      {menu.extras.length > 0 && (
        <ul className="border-t border-line-soft">
          {menu.extras.map((e, i) => {
            const result = extraLines[i]?.result
            const set = (p: Partial<typeof e>) =>
              patch({ extras: menu.extras.map((x, j) => (j === i ? { ...x, ...p } : x)) })
            return (
              <li
                key={i}
                className="grid grid-cols-[1fr_104px_76px] items-center gap-x-2 border-b border-line-soft py-1.5"
              >
                <span className="text-[13.5px]">
                  {e.name} <span className="pill bg-line-soft text-muted">추가</span>
                </span>
                <TextField
                  aria-label={`${e.name} 수량`}
                  placeholder="예: 1ea"
                  value={e.amount}
                  onCommit={(v) => set({ amount: v })}
                />
                <span className="text-right text-[13px] font-semibold tabular-nums">
                  {result?.ok ? won(result.value) : <span className="text-muted">–</span>}
                </span>
                <span className="col-span-3 flex flex-wrap items-center gap-x-2 text-[11.5px] text-brand-deep">
                  {result && !result.ok && result.problems.map(problemText).join(' · ')}
                  <button
                    type="button"
                    onClick={() => patch({ extras: menu.extras.filter((_, j) => j !== i) })}
                    className="min-h-[32px] font-semibold text-muted underline"
                  >
                    빼기
                  </button>
                </span>
              </li>
            )
          })}
        </ul>
      )}

      <AddExtra
        label={recipe.name}
        onAdd={(name, amount) => patch({ extras: [...menu.extras, { name, amount }] })}
      />
      <p className="mt-2 text-[11.5px] leading-relaxed text-muted">
        여기서 바꾼 수량은 원가 계산에만 쓰이고 레시피는 그대로입니다. 재료와 가니쉬에 같은 이름이
        있으면 한 번만 계산합니다.
      </p>
    </div>
  )
}

function LineName({ line, excluded }: { line: CostLine; excluded: boolean }) {
  return (
    <span
      className={`min-w-0 break-words text-[13.5px] ${excluded ? 'text-muted line-through' : ''}`}
    >
      {line.name}{' '}
      {line.source !== 'ingredient' && (
        <span className="pill bg-line-soft text-muted">{SOURCE_LABEL[line.source]}</span>
      )}
    </span>
  )
}

function LineNote({
  line,
  problems,
  excluded,
  onExclude,
  onReset,
}: {
  line: CostLine
  problems: string[]
  excluded: boolean
  onExclude: () => void
  onReset: () => void
}) {
  const unreadable = line.amount && !parseAmount(line.amount)
  const note = excluded
    ? '원가에서 뺌'
    : unreadable
      ? '수량을 읽을 수 없어요 (예: 5g, 1ea, 1/2T)'
      : problems.join(' · ')
  const from =
    line.amountFrom === 'override' && !excluded
      ? line.recipeAmount
        ? `레시피는 ${line.recipeAmount}`
        : '직접 입력'
      : line.amountFrom === 'default'
        ? '1회 사용량 적용'
        : ''
  if (!note && !from) return null
  return (
    <span className="col-span-3 flex flex-wrap items-center gap-x-2 text-[11.5px]">
      {from && <span className="text-muted">{from}</span>}
      {note && <span className={excluded ? 'text-muted' : 'text-brand-deep'}>{note}</span>}
      {line.amountFrom === 'override' ? (
        <button type="button" onClick={onReset} className="min-h-[32px] text-muted underline">
          되돌리기
        </button>
      ) : (
        line.amountFrom === 'none' && (
          <button type="button" onClick={onExclude} className="min-h-[32px] text-muted underline">
            원가에서 빼기
          </button>
        )
      )}
    </span>
  )
}

function AddExtra({
  label,
  onAdd,
}: {
  label: string
  onAdd: (name: string, amount: string) => void
}) {
  const [name, setName] = useState('')
  const [amount, setAmount] = useState('')
  return (
    <form
      className="mt-3 grid grid-cols-[1fr_104px_76px] gap-2"
      onSubmit={(e) => {
        e.preventDefault()
        if (!name.trim()) return
        onAdd(name.trim(), amount.trim())
        setName('')
        setAmount('')
      }}
    >
      <input
        aria-label={`${label} 추가 재료 이름`}
        list="cost-item-names"
        placeholder="재료 추가 (예: 포장용기)"
        value={name}
        maxLength={20}
        onChange={(e) => setName(e.target.value)}
        className="fld-input !px-2.5 !py-2"
      />
      <input
        aria-label={`${label} 추가 재료 수량`}
        placeholder="1ea"
        value={amount}
        maxLength={30}
        onChange={(e) => setAmount(e.target.value)}
        className="fld-input !px-2.5 !py-2"
      />
      <button type="submit" className="btn-ghost !px-2 !py-1.5 !text-xs">
        추가
      </button>
    </form>
  )
}
