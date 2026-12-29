/**
 * 원가계산기 계산 로직 (화면·DB와 무관한 순수 함수).
 *
 * 원칙: 모르는 값은 0원으로 넘기지 않는다. 매입가·수량·환산값이 비어 있으면
 * 그 줄을 "미입력"으로 남겨서, 원가가 실제보다 싸 보이는 일이 없게 한다.
 */
import type { Recipe, RecipeIngredient } from './recipes'

export type CostKind = 'buy' | 'batch' | 'alias'
export type PackUnit = 'g' | 'ml' | 'ea' | 'pk' | 'box'
export type UseUnit = PackUnit | 'T' | 't' | 'oz' | 'scoop'

export interface CostItem {
  name: string
  kind: CostKind
  pack_price: number | null
  pack_qty: number | null
  pack_unit: PackUnit
  /** 1개·1T 등이 몇 g인지 */
  unit_g: Partial<Record<UseUnit, number>>
  default_amount: string
  batch: RecipeIngredient[]
  batch_yield: number | null
  alias_of: string
}

export interface CostMenu {
  recipe_id: string
  sale_price: number | null
  overrides: Record<string, string>
  extras: RecipeIngredient[]
}

export type CostItemMap = Record<string, CostItem>

export const UNIT_LABEL: Record<UseUnit, string> = {
  g: 'g',
  ml: 'ml',
  ea: '개',
  pk: '팩',
  box: '박스',
  T: 'T(큰술)',
  t: 't(작은술)',
  oz: 'oz',
  scoop: '스쿱',
}

/** 따로 입력하지 않았을 때 쓰는 환산값 (ml은 g과 같다고 본다) */
export const DEFAULT_G: Partial<Record<UseUnit, number>> = { g: 1, ml: 1, T: 15, t: 5, oz: 30 }

export function emptyItem(name: string): CostItem {
  return {
    name,
    kind: 'buy',
    pack_price: null,
    pack_qty: null,
    pack_unit: 'g',
    unit_g: {},
    default_amount: '',
    batch: [],
    batch_yield: null,
    alias_of: '',
  }
}

export function emptyMenu(recipeId: string): CostMenu {
  return { recipe_id: recipeId, sale_price: null, overrides: {}, extras: [] }
}

// ── 수량 읽기 ───────────────────────────────────────────────
export interface Qty {
  qty: number
  unit: UseUnit
}

const NUM = String.raw`\d+(?:\.\d+)?`
const UNIT = String.raw`kg|g|ml|L|oz|ea|pcs|pk|box|scoop|개|장|팩|박스|스쿱|큰술|작은술|T|t`
const QTY_RE = new RegExp(
  String.raw`(?:(${NUM})\s+(?=\d+\s*/))?(${NUM})(?:\s*/\s*(${NUM}))?(?:\s*~\s*(${NUM}))?\s*(${UNIT})(?![A-Za-z])`,
  'g'
)

const UNIT_MAP: Record<string, [UseUnit, number]> = {
  kg: ['g', 1000],
  g: ['g', 1],
  L: ['ml', 1000],
  ml: ['ml', 1],
  oz: ['oz', 1],
  ea: ['ea', 1],
  pcs: ['ea', 1],
  개: ['ea', 1],
  장: ['ea', 1],
  pk: ['pk', 1],
  팩: ['pk', 1],
  box: ['box', 1],
  박스: ['box', 1],
  scoop: ['scoop', 1],
  스쿱: ['scoop', 1],
  T: ['T', 1],
  큰술: ['T', 1],
  t: ['t', 1],
  작은술: ['t', 1],
}

/**
 * "1/3T(1t)" 같은 수량 표기를 읽는다.
 *   바깥 배열 = 더해야 하는 양   ("4ea, 1/2t" → 두 개)
 *   안쪽 배열 = 같은 양의 다른 표기 ("25g (8ea)" → g 또는 ea 중 계산되는 쪽)
 * 범위("300~315g")는 가운데 값. 못 읽으면 null.
 */
export function parseAmount(raw: string): Qty[][] | null {
  // T(큰술)/t(작은술)만 대소문자를 구분하고 나머지 단위는 표기를 통일한다
  const text = raw
    .trim()
    .replace(/(\d),(?=\d{3})/g, '$1')
    .replace(/kg|ml|oz|ea|pcs|pk|box|scoop/gi, (m) => m.toLowerCase())
    .replace(/(\d\s*)G(?![A-Za-z])/g, '$1g')
    .replace(/(\d\s*)l(?![A-Za-z])/g, '$1L')
  if (!text) return null
  if (/^0+(\.0+)?$/.test(text)) return [[{ qty: 0, unit: 'g' }]]

  const parts: Qty[][] = []
  for (const chunk of text.split(/[,+]/)) {
    if (!chunk.trim()) continue
    const alts: Qty[] = []
    for (const m of Array.from(chunk.matchAll(QTY_RE))) {
      const [, whole, a, b, to, u] = m
      if (b && Number(b) === 0) return null
      let n = Number(a) / (b ? Number(b) : 1) + (whole ? Number(whole) : 0)
      if (to) n = (n + Number(to)) / 2
      const [unit, mul] = UNIT_MAP[u]
      alts.push({ qty: n * mul, unit })
    }
    // 한 조각이라도 못 읽으면 전체를 못 읽은 것으로 본다 (일부만 더하면 원가가 싸게 나온다)
    if (alts.length === 0) return null
    parts.push(alts)
  }
  return parts.length ? parts : null
}

const TRAILING_RE = new RegExp(String.raw`^(.*\D)\s*(${NUM}(?:\s*/\s*${NUM})?\s*(?:${UNIT}))$`)

/** "참기름10g" → 참기름 / 10g, "와사비(소스볼1)" → 와사비 */
export function splitName(raw: string): { name: string; amount: string } {
  const clean = raw.replace(/\([^)]*\d[^)]*\)/g, '').replace(/\s+/g, ' ').trim()
  const m = clean.match(TRAILING_RE)
  return m ? { name: m[1].trim(), amount: m[2].trim() } : { name: clean, amount: '' }
}

// ── 재료 찾기 ───────────────────────────────────────────────
/** 표기만 다른 이름을 대표 이름으로 */
export function canonical(name: string, items: CostItemMap): string {
  const seen = new Set<string>()
  let cur = name
  while (items[cur]?.kind === 'alias' && items[cur].alias_of && !seen.has(cur)) {
    seen.add(cur)
    cur = items[cur].alias_of
  }
  return cur
}

export function gramsPer(unit: UseUnit, item: CostItem): number | null {
  const own = item.unit_g[unit]
  if (own) return own
  if (unit === 't' && item.unit_g.T) return item.unit_g.T / 3
  return DEFAULT_G[unit] ?? null
}

/** 재료 하나를 "얼마에 얼마만큼"으로 푼 것 */
interface Resolved {
  price: number
  qty: number
  unit: PackUnit
  item: CostItem
}
export type Problem =
  | { type: 'price'; name: string } // 매입가 미입력
  | { type: 'convert'; name: string; unit: UseUnit } // 1개가 몇 g인지 필요
  | { type: 'amount'; name: string } // 수량이 없거나 못 읽음
  | { type: 'cycle'; name: string } // 배합이 자기 자신을 가리킴

export type Result<T> = { ok: true; value: T } | { ok: false; problems: Problem[] }

function resolve(rawName: string, items: CostItemMap, stack: string[]): Result<Resolved> {
  const name = canonical(rawName, items)
  const item = items[name]
  if (!item) return { ok: false, problems: [{ type: 'price', name }] }
  if (stack.includes(name) || item.kind === 'alias') {
    return { ok: false, problems: [{ type: 'cycle', name }] }
  }

  if (item.kind === 'buy') {
    if (item.pack_price == null || !item.pack_qty) {
      return { ok: false, problems: [{ type: 'price', name }] }
    }
    return {
      ok: true,
      value: { price: item.pack_price, qty: item.pack_qty, unit: item.pack_unit, item },
    }
  }

  // 직접 만드는 재료: 배합 재료값 합계 ÷ 완성량
  if (item.batch.length === 0) return { ok: false, problems: [{ type: 'price', name }] }
  const problems: Problem[] = []
  let price = 0
  let grams = 0
  for (const c of item.batch) {
    const r = costOf(c.name, c.amount, items, [...stack, name])
    if (r.ok) price += r.value
    else problems.push(...r.problems)

    if (item.batch_yield == null) {
      const g = amountGrams(c.amount, items[canonical(c.name, items)] ?? emptyItem(c.name))
      if (g.ok) grams += g.value
      else problems.push(...g.problems)
    }
  }
  if (problems.length) return { ok: false, problems: dedupe(problems) }
  const qty = item.batch_yield ?? grams
  if (!qty) return { ok: false, problems: [{ type: 'amount', name }] }
  return { ok: true, value: { price, qty, unit: 'g', item } }
}

function amountGrams(amount: string, item: CostItem): Result<number> {
  const parts = parseAmount(amount)
  if (!parts) return { ok: false, problems: [{ type: 'amount', name: item.name }] }
  let sum = 0
  for (const alts of parts) {
    const hit = alts.find((q) => gramsPer(q.unit, item) != null)
    if (!hit) {
      return { ok: false, problems: [{ type: 'convert', name: item.name, unit: alts[0].unit }] }
    }
    sum += hit.qty * gramsPer(hit.unit, item)!
  }
  return { ok: true, value: sum }
}

/** 재료를 amount 만큼 쓸 때의 원가 */
export function costOf(
  name: string,
  amount: string,
  items: CostItemMap,
  stack: string[] = []
): Result<number> {
  const parts = parseAmount(amount)
  if (parts && parts.every((alts) => alts[0].qty === 0)) return { ok: true, value: 0 }

  const r = resolve(name, items, stack)
  const problems: Problem[] = r.ok ? [] : [...r.problems]
  if (!parts) problems.push({ type: 'amount', name })
  if (!r.ok || !parts) return { ok: false, problems }

  const { price, qty, unit, item } = r.value
  let cost = 0
  for (const alts of parts) {
    const same = alts.find((q) => q.unit === unit)
    if (same) {
      cost += (price / qty) * same.qty
      continue
    }
    const packG = gramsPer(unit, item)
    const hit = alts.find((q) => gramsPer(q.unit, item) != null)
    if (packG == null) problems.push({ type: 'convert', name: item.name, unit })
    if (!hit) problems.push({ type: 'convert', name: item.name, unit: alts[0].unit })
    if (packG != null && hit) {
      cost += (price / (qty * packG)) * hit.qty * gramsPer(hit.unit, item)!
    }
  }
  return problems.length ? { ok: false, problems: dedupe(problems) } : { ok: true, value: cost }
}

function dedupe(ps: Problem[]): Problem[] {
  const seen = new Set<string>()
  return ps.filter((p) => {
    const k = JSON.stringify(p)
    if (seen.has(k)) return false
    seen.add(k)
    return true
  })
}

// ── 메뉴 원가 ───────────────────────────────────────────────
export type LineSource = 'ingredient' | 'garnish' | 'sauce' | 'extra'
export interface CostLine {
  /** 수량 보정을 저장하는 key */
  key: string
  source: LineSource
  name: string
  /** 레시피에 적힌 수량 (없으면 빈 문자열) */
  recipeAmount: string
  /** 계산에 쓴 수량과 출처 */
  amount: string
  amountFrom: 'recipe' | 'override' | 'default' | 'none'
}

export const SOURCE_LABEL: Record<LineSource, string> = {
  ingredient: '재료',
  garnish: '가니쉬',
  sauce: '소스',
  extra: '추가',
}

/**
 * 레시피 → 원가 줄. 가니쉬·소스는 이름만 적혀 있어 수량이 비어 있고,
 * 이미 재료에 있는 이름이면 같은 것을 두 번 세지 않도록 뺀다.
 */
export function menuLines(recipe: Recipe, menu: CostMenu, items: CostItemMap): CostLine[] {
  const lines: CostLine[] = []
  /** 이미 나온 이름 그대로 / 대표 이름 중 수량이 안 적힌 것 */
  const usedNames = new Set<string>()
  const usedBlank = new Set<string>()
  const count: Record<string, number> = {}

  const push = (source: LineSource, rawName: string, rawAmount: string) => {
    const split = splitName(rawName)
    if (!split.name) return
    const recipeAmount = rawAmount.trim() || split.amount
    const base = `${source}:${split.name}`
    count[base] = (count[base] ?? 0) + 1
    const key = count[base] > 1 ? `${base}:${count[base]}` : base

    const over = source === 'extra' ? undefined : menu.overrides[key]
    const def = items[canonical(split.name, items)]?.default_amount ?? ''
    const [amount, amountFrom]: [string, CostLine['amountFrom']] = over
      ? [over, 'override']
      : recipeAmount
        ? [recipeAmount, 'recipe']
        : def
          ? [def, 'default']
          : ['', 'none']
    lines.push({ key, source, name: split.name, recipeAmount, amount, amountFrom })
    usedNames.add(split.name)
    if (!recipeAmount) usedBlank.add(canonical(split.name, items))
  }

  for (const i of recipe.ingredients) push('ingredient', i.name, i.amount)
  for (const source of ['garnish', 'sauce'] as const) {
    for (const token of recipe[source].split(/[,\n]/)) {
      const { name, amount } = splitName(token)
      // "명란 1t"처럼 수량까지 적힌 가니쉬는 재료와 별개로 더 들어가는 양이다
      // 이름만 다른 재료(파마산 1T + 그라나파다노)는 앞줄에 수량이 있으면 따로 더 올리는 것으로 본다
      const repeated = usedNames.has(name) || usedBlank.has(canonical(name, items))
      if (name && (amount || !repeated)) push(source, token, '')
    }
  }
  for (const e of menu.extras) push('extra', e.name, e.amount)
  return lines
}

export interface MenuCost {
  lines: { line: CostLine; result: Result<number> }[]
  /** 계산된 줄만 더한 금액 */
  cost: number
  /** 계산하지 못한 줄 수. 0이 아니면 cost는 "최소 금액"이다 */
  missing: number
  /** 재료가 하나도 없는 메뉴는 원가를 말할 수 없다 */
  complete: boolean
  salePrice: number | null
  /** 원가율 % */
  rate: number | null
  margin: number | null
}

export function menuCost(recipe: Recipe, menu: CostMenu, items: CostItemMap): MenuCost {
  const lines = menuLines(recipe, menu, items).map((line) => ({
    line,
    result: costOf(line.name, line.amount, items),
  }))
  let cost = 0
  let missing = 0
  for (const { result } of lines) {
    if (result.ok) cost += result.value
    else missing++
  }
  const salePrice = menu.sale_price
  return {
    lines,
    cost,
    missing,
    complete: missing === 0 && lines.length > 0,
    salePrice,
    rate: salePrice ? (cost / salePrice) * 100 : null,
    margin: salePrice ? salePrice - cost : null,
  }
}

// ── 단가표에 보여줄 재료 목록 ───────────────────────────────
export interface ItemUsage {
  name: string
  /** 이 재료를 쓰는 메뉴 이름 */
  menus: string[]
  /** 이 재료를 배합에 쓰는 재료 이름 */
  batches: string[]
  /** 레시피에 나온 단위 (환산값을 물어볼 때 쓴다) */
  units: UseUnit[]
  /** 수량이 안 적힌 메뉴 수 */
  blanks: number
}

/** 문장이 통째로 들어간 소스 칸은 재료로 보지 않는다 */
const MAX_NAME = 20

export function collectItems(
  recipes: Recipe[],
  menus: Record<string, CostMenu>,
  items: CostItemMap
): ItemUsage[] {
  const map = new Map<string, ItemUsage>()
  const get = (name: string) => {
    let u = map.get(name)
    if (!u) map.set(name, (u = { name, menus: [], batches: [], units: [], blanks: 0 }))
    return u
  }
  const addUnits = (u: ItemUsage, amount: string) => {
    for (const alts of parseAmount(amount) ?? []) {
      // "25g (8ea)"처럼 무게가 같이 적혀 있으면 1개 무게를 따로 물을 필요가 없다
      const weight = alts.filter((q) => q.unit === 'g' || q.unit === 'ml')
      for (const q of weight.length ? weight : alts) {
        if (q.qty > 0 && !u.units.includes(q.unit)) u.units.push(q.unit)
      }
    }
  }

  for (const r of recipes) {
    for (const l of menuLines(r, menus[r.id] ?? emptyMenu(r.id), items)) {
      if (l.name.length > MAX_NAME) continue
      for (const name of Array.from(new Set([l.name, canonical(l.name, items)]))) {
        const u = get(name)
        if (!u.menus.includes(r.name)) u.menus.push(r.name)
        addUnits(u, l.amount)
        if (l.amountFrom === 'none' || l.amountFrom === 'default') u.blanks++
      }
    }
  }
  for (const it of Object.values(items)) {
    if (it.kind !== 'batch') continue
    for (const c of it.batch) {
      for (const name of Array.from(new Set([c.name, canonical(c.name, items)]))) {
        const u = get(name)
        if (!u.batches.includes(it.name)) u.batches.push(it.name)
        addUnits(u, c.amount)
      }
    }
  }
  // 레시피에서 빠졌어도 값을 넣어둔 재료는 계속 보여준다
  for (const name of Object.keys(items)) get(name)

  return Array.from(map.values()).sort(
    (a, b) =>
      b.menus.length + b.batches.length - (a.menus.length + a.batches.length) ||
      a.name.localeCompare(b.name, 'ko')
  )
}

/** 이 재료에서 환산값을 받아야(또는 고칠 수) 있는 단위 */
export function convertUnits(item: CostItem, units: UseUnit[]): UseUnit[] {
  if (item.kind !== 'buy') return units.filter((u) => u !== 'g' && u !== 'ml')
  const others = units.filter((u) => u !== item.pack_unit)
  if (others.length === 0) return []
  const all = Array.from(new Set<UseUnit>([item.pack_unit, ...others]))
  return all.filter((u) => u !== 'g' && u !== 'ml')
}

/** 1g(또는 1개)당 얼마인지 */
export function unitPrice(name: string, items: CostItemMap): { price: number; unit: PackUnit } | null {
  const r = resolve(name, items, [])
  return r.ok ? { price: r.value.price / r.value.qty, unit: r.value.unit } : null
}

export function problemText(p: Problem): string {
  switch (p.type) {
    case 'price':
      return `${p.name} 매입가 미입력`
    case 'convert':
      return `${p.name} 1${UNIT_LABEL[p.unit]} 무게 필요`
    case 'amount':
      return `${p.name} 수량 미입력`
    case 'cycle':
      return `${p.name} 배합이 자기 자신을 가리킴`
  }
}

/** 이 메뉴의 원가를 마저 계산하려면 값을 넣어야 하는 재료들 (대표 이름, 중복 없이) */
export function menuTodos(cost: MenuCost, items: CostItemMap): string[] {
  const names = new Set<string>()
  for (const { result } of cost.lines) {
    if (!result.ok) for (const p of result.problems) names.add(canonical(p.name, items))
  }
  return Array.from(names)
}

/** 문장이 통째로 적힌 소스 칸처럼, 재료 이름으로 보기 어려운 줄 */
export function isSentence(name: string): boolean {
  return name.length > MAX_NAME
}
