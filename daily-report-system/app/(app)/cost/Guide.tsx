'use client'

import { useState, type ReactNode } from 'react'
import type { Recipe } from '@/lib/recipes'
import {
  DEFAULT_G,
  UNIT_LABEL,
  canonical,
  convertUnits,
  emptyItem,
  isSentence,
  menuTodos,
  parseAmount,
  type CostItem,
  type CostItemMap,
  type CostMenu,
  type ItemUsage,
  type MenuCost,
} from '@/lib/cost'
import { won } from '@/lib/format'
import { TextField } from './fields'
import { BatchEditor, ConvertFields, PackFields } from './ItemTab'
import { MenuResult } from './MenuTab'

/** 메뉴 하나에 빠진 재료만 한 개씩 물어보는 입력 화면 */
export function Guide({
  recipe,
  menu,
  cost,
  items,
  usages,
  next,
  nextTodo,
  status,
  patchItem,
  patchMenu,
  onOpen,
  onClose,
}: {
  recipe: Recipe
  menu: CostMenu
  cost: MenuCost
  items: CostItemMap
  usages: ItemUsage[]
  next: Recipe | undefined
  nextTodo: number
  status: ReactNode
  patchItem: (name: string, patch: Partial<CostItem>) => void
  patchMenu: (patch: Partial<CostMenu>) => void
  onOpen: (recipeId: string) => void
  onClose: () => void
}) {
  // 물어볼 목록은 시작할 때 정한다. 값을 넣는 도중에 순서가 바뀌지 않게.
  const [queue, setQueue] = useState(() => menuTodos(cost, items))
  const [step, setStep] = useState(0)
  const left = menuTodos(cost, items)
  const name = queue[step]

  return (
    <div className="mx-auto max-w-[520px]">
      <div className="mb-3 flex items-center gap-2">
        <button type="button" onClick={onClose} className="btn-ghost !px-3 !py-1.5 !text-xs">
          ← 목록
        </button>
        {status}
      </div>

      <div className="card">
        {/* 다음 메뉴로 넘어간 것을 놓치지 않도록 메뉴 이름을 재료 이름과 따로 크게 보여준다 */}
        <div className="flex items-baseline justify-between gap-3">
          <p className="min-w-0 text-[15.5px] font-extrabold text-brand-deep">
            <span className="mr-1.5 text-[12px] font-semibold text-muted">메뉴</span>
            {recipe.name}
          </p>
          {name && (
            <p className="shrink-0 text-[12.5px] font-semibold text-muted">
              재료 {step + 1}/{queue.length}
            </p>
          )}
        </div>
        {queue.length > 0 && (
          <div className="bar mt-2" aria-hidden>
            <span style={{ width: `${(step / queue.length) * 100}%` }} />
          </div>
        )}

        {name ? (
          <Question
            key={name}
            name={name}
            menu={menu}
            cost={cost}
            items={items}
            usage={usages.find((u) => u.name === name)}
            ready={!left.includes(name)}
            isLast={step === queue.length - 1}
            patchItem={(p) => patchItem(name, p)}
            patchMenu={patchMenu}
            onPrev={step > 0 ? () => setStep(step - 1) : undefined}
            onNext={() => setStep(step + 1)}
          />
        ) : (
          <div className="mt-4">
            <h3 className="mb-4 text-[19px] font-extrabold">
              {left.length > 0 ? `아직 재료 ${left.length}개가 비어 있어요` : '재료 입력 끝'}
            </h3>
            <MenuResult name={recipe.name} menu={menu} cost={cost} patch={patchMenu} />
            {left.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  setQueue(left)
                  setStep(0)
                }}
                className="btn-ghost mt-5 w-full"
              >
                빈 재료 {left.length}개 다시 보기
              </button>
            )}
            {next && (
              <button type="button" onClick={() => onOpen(next.id)} className="btn mt-3 w-full">
                다음 메뉴: {next.name}
                {nextTodo > 0 ? ` (재료 ${nextTodo}개)` : ' (판매가만)'}
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  )
}

function Question({
  name,
  menu,
  cost,
  items,
  usage,
  ready,
  isLast,
  patchItem,
  patchMenu,
  onPrev,
  onNext,
}: {
  name: string
  menu: CostMenu
  cost: MenuCost
  items: CostItemMap
  usage: ItemUsage | undefined
  ready: boolean
  isLast: boolean
  patchItem: (p: Partial<CostItem>) => void
  patchMenu: (p: Partial<CostMenu>) => void
  onPrev?: () => void
  onNext: () => void
}) {
  const item = items[name] ?? emptyItem(name)
  const sentence = isSentence(name)
  const lines = cost.lines
    .map((l) => l.line)
    .filter((l) => l.source !== 'extra' && canonical(l.name, items) === name)
  const blank = lines.some((l) => l.amountFrom === 'none' || l.amountFrom === 'default')
  const blanks = usage?.blanks ?? 0
  // T·t·oz는 기본 환산값이 있으니 여기서는 묻지 않는다 (재료 탭에서 고칠 수 있다)
  const units = convertUnits(item, usage?.units ?? []).filter((u) => !DEFAULT_G[u])
  const amounts = lines.map((l) => l.recipeAmount).filter(Boolean)
  // 조각과 통째를 헷갈리면 금액이 크게 튀므로, 넣은 자리에서 바로 보여준다
  const results = cost.lines.filter((l) => lines.includes(l.line)).map((l) => l.result)
  const spent = results.every((r) => r.ok)
    ? results.reduce((s, r) => s + (r.ok ? r.value : 0), 0)
    : null
  const pieces = item.kind === 'buy' && (usage?.units ?? []).includes('ea')
  // 가격이 이미 있으면 다시 묻지 않고, 비어 있는 것만 묻는다. 입력 도중에 칸이 사라지지 않게 처음에 정한다.
  const priced = item.kind === 'buy' && item.pack_price != null && !!item.pack_qty
  const [askPrice, setAskPrice] = useState(!priced)
  const forBatch = lines.length === 0 ? usage?.batches ?? [] : []

  function exclude() {
    const overrides = { ...menu.overrides }
    for (const l of lines) overrides[l.key] = '0'
    patchMenu({ overrides })
    onNext()
  }

  return (
    <div className="mt-4">
      <h3 className={sentence ? 'text-[14px] font-bold leading-relaxed' : 'text-[22px] font-extrabold'}>
        {name}
      </h3>
      <p className="mt-1 text-[13px] text-muted">
        {sentence
          ? '레시피 소스 칸에 문장으로 적혀 있어 계산할 수 없어요. 빼고, 필요하면 메뉴 상세에서 재료로 추가하세요.'
          : forBatch.length > 0
            ? `${forBatch.join(', ')} 만들 때 들어가요`
            : amounts.length > 0
              ? `이 메뉴에 ${amounts.join(', ')} 들어가요`
              : '레시피에 수량이 없어요'}
      </p>

      {!sentence && (
        <div className="mt-5 space-y-4">
          {item.kind === 'batch' ? (
            <BatchEditor item={item} items={items} patch={patchItem} />
          ) : !askPrice ? (
            <p className="flex items-center gap-2 text-[13px] text-ink-2">
              <span className="flex-1">
                매입가는 있어요: {item.pack_qty!.toLocaleString('ko-KR')}
                {UNIT_LABEL[item.pack_unit]} {won(item.pack_price!)}
              </span>
              <button
                type="button"
                onClick={() => setAskPrice(true)}
                className="min-h-[40px] px-2 text-[12.5px] font-semibold text-muted underline"
              >
                고치기
              </button>
            </p>
          ) : (
            <div>
              <p className="fld-label">얼마에, 얼마만큼 사 오세요?</p>
              <PackFields item={item} patch={patchItem} autoFocus />
              {pieces && (
                <p className="mt-1.5 text-[11.5px] leading-relaxed text-muted">
                  레시피의 1ea가 썬 한 조각이면 조각 기준으로 넣으세요. 예: 한 개를 40조각으로 썰면
                  양은 40개.
                </p>
              )}
            </div>
          )}
          <ConvertFields item={item} units={units} patch={patchItem} />
          {!askPrice && units.includes('ea') && (
            <p className="!mt-1.5 text-[11.5px] leading-relaxed text-muted">
              레시피의 1ea가 썬 한 조각이면 그 한 조각의 무게를 넣으세요.
            </p>
          )}
          {blank && (
            <div>
              <p className="fld-label">한 번에 얼마나 넣으세요?</p>
              <TextField
                aria-label={`${name} 1회 사용량`}
                placeholder="예: 2g, 1ea, 1/2T"
                value={item.default_amount}
                onCommit={(v) => patchItem({ default_amount: v })}
              />
              <p
                className={`mt-1 text-[11.5px] ${
                  item.default_amount && !parseAmount(item.default_amount) ? 'text-bad' : 'text-muted'
                }`}
              >
                {item.default_amount && !parseAmount(item.default_amount)
                  ? '수량을 읽을 수 없어요. 단위까지 적어주세요.'
                  : blanks > 1
                    ? `수량이 없는 메뉴 ${blanks}개에 같이 적용돼요.`
                    : '단위까지 적어주세요.'}
              </p>
            </div>
          )}
        </div>
      )}

      {ready && spent != null && lines.length > 0 && (
        <p className="mt-4 text-[13.5px] font-bold">이 메뉴에 {won(spent)}어치 들어가요</p>
      )}

      <div className="mt-6 flex gap-2.5">
        {onPrev && (
          <button type="button" onClick={onPrev} className="btn-ghost">
            이전
          </button>
        )}
        <button type="button" onClick={onNext} className={`flex-1 ${ready ? 'btn' : 'btn-ghost'}`}>
          {ready ? (isLast ? '결과 보기' : '다음') : '나중에 넣기'}
        </button>
      </div>
      {lines.length > 0 && !ready && (
        <button
          type="button"
          onClick={exclude}
          className="mt-2 min-h-[40px] w-full text-[12.5px] font-semibold text-muted underline"
        >
          이 메뉴 원가에서 빼기
        </button>
      )}
    </div>
  )
}
