import Link from 'next/link'
import { createClient } from '@/lib/supabase/server'
import { assertOwner, getSessionContext } from '@/lib/session'
import type { Recipe, RecipeCategory } from '@/lib/recipes'
import type { CostItem, CostMenu } from '@/lib/cost'
import { saveCostItem, saveCostMenu } from './actions'
import { CostCalculator } from './CostCalculator'

export const dynamic = 'force-dynamic'

/** 08. 원가계산기 — 오너 전용. DB도 is_owner() 로 잠겨 있다 (035 마이그레이션) */
export default async function CostPage() {
  const { profile } = await getSessionContext()
  assertOwner(profile)
  const supabase = createClient()

  const [catRes, recipeRes, itemRes, menuRes] = await Promise.all([
    supabase.from('recipe_categories').select('*').order('sort_order', { ascending: true }),
    supabase.from('recipes').select('*').order('sort_order', { ascending: true }),
    supabase
      .from('cost_items')
      .select(
        'name, kind, pack_price, pack_qty, pack_unit, unit_g, default_amount, batch, batch_yield, alias_of'
      ),
    supabase.from('cost_menus').select('recipe_id, sale_price, overrides, extras'),
  ])
  const error = catRes.error ?? recipeRes.error ?? itemRes.error ?? menuRes.error

  return (
    <>
      <div className="mb-4">
        <Link href="/owner-center" className="text-[13px] font-semibold text-muted hover:text-ink">
          ← 점주센터
        </Link>
        <div className="mt-1 flex items-center gap-2.5">
          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-brand/[.08] text-[22px]">
            🧮
          </span>
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-[19px] font-extrabold">08. 원가계산기</h2>
              <span className="adminonly-tag">관리자만</span>
            </div>
            <p className="text-[12.5px] text-muted">
              점주센터 레시피의 재료·수량으로 계산합니다. 레시피를 고치면 원가도 바뀝니다.
            </p>
          </div>
        </div>
      </div>

      {error ? (
        // 못 읽은 채로 빈 표를 보여주면 저장된 값을 덮어쓸 수 있다
        <div className="card text-[13.5px] text-bad">
          원가 자료를 불러오지 못했습니다. 새로고침해 주세요. ({error.message})
        </div>
      ) : (
        <CostCalculator
          categories={(catRes.data ?? []) as RecipeCategory[]}
          recipes={(recipeRes.data ?? []) as Recipe[]}
          initialItems={(itemRes.data ?? []) as CostItem[]}
          initialMenus={(menuRes.data ?? []) as CostMenu[]}
          saveItem={saveCostItem}
          saveMenu={saveCostMenu}
        />
      )}
    </>
  )
}
