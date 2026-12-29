'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { getSessionContext } from '@/lib/session'
import type { CostItem, CostMenu, PackUnit } from '@/lib/cost'
import type { RecipeIngredient } from '@/lib/recipes'

/** 원가계산기 저장 — 오너만. RLS(is_owner)가 최종 방어선이고 여기서도 확인한다. */

export type SaveResult = { ok: true } | { ok: false; error: string }

const UNITS: PackUnit[] = ['g', 'ml', 'ea', 'pk', 'box']

const text = (v: unknown, max: number) => String(v ?? '').trim().slice(0, max)

/** 0 이상의 숫자만, 아니면 null */
function num(v: unknown, allowZero: boolean): number | null {
  if (v == null || v === '') return null
  const n = Number(v)
  if (!Number.isFinite(n) || n < 0 || n > 1e9 || (n === 0 && !allowZero)) return null
  return n
}

function lines(v: unknown): RecipeIngredient[] {
  if (!Array.isArray(v)) return []
  return v
    .slice(0, 50)
    .map((x) => ({ name: text(x?.name, 40), amount: text(x?.amount, 30) }))
    .filter((x) => x.name)
}

async function ownerClient() {
  const { profile } = await getSessionContext()
  return profile.role === 'owner' ? createClient() : null
}

export async function saveCostItem(item: CostItem): Promise<SaveResult> {
  const supabase = await ownerClient()
  if (!supabase) return { ok: false, error: '관리자만 바꿀 수 있습니다.' }
  const name = text(item.name, 60)
  if (!name) return { ok: false, error: '재료 이름이 없습니다.' }

  const unit_g: Record<string, number> = {}
  for (const u of ['ea', 'pk', 'box', 'T', 't', 'oz', 'scoop'] as const) {
    const n = num(item.unit_g?.[u], false)
    if (n) unit_g[u] = n
  }
  const { error } = await supabase.from('cost_items').upsert({
    name,
    kind: item.kind === 'batch' || item.kind === 'alias' ? item.kind : 'buy',
    pack_price: num(item.pack_price, true),
    pack_qty: num(item.pack_qty, false),
    pack_unit: UNITS.includes(item.pack_unit) ? item.pack_unit : 'g',
    unit_g,
    default_amount: text(item.default_amount, 30),
    batch: lines(item.batch),
    batch_yield: num(item.batch_yield, false),
    alias_of: text(item.alias_of, 60),
  })
  if (error) return { ok: false, error: error.message }
  revalidatePath('/owner-center/cost')
  return { ok: true }
}

export async function saveCostMenu(menu: CostMenu): Promise<SaveResult> {
  const supabase = await ownerClient()
  if (!supabase) return { ok: false, error: '관리자만 바꿀 수 있습니다.' }

  const overrides: Record<string, string> = {}
  for (const [k, v] of Object.entries(menu.overrides ?? {}).slice(0, 100)) {
    const amount = text(v, 30)
    if (amount) overrides[k.slice(0, 260)] = amount
  }
  const { error } = await supabase.from('cost_menus').upsert({
    recipe_id: menu.recipe_id,
    sale_price: num(menu.sale_price, true),
    overrides,
    extras: lines(menu.extras),
  })
  if (error) return { ok: false, error: error.message }
  revalidatePath('/owner-center/cost')
  return { ok: true }
}
