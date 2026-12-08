import { describe, expect, it } from 'vitest'
import { fundTotals } from '../totals'

const holding = (
  cost: number,
  value: number | null,
  positions: number,
  marked: number
) => ({
  total_cost_basis_dollars: cost,
  total_current_value_dollars: value,
  position_count: positions,
  marked_position_count: marked,
})

describe('fundTotals', () => {
  it('sums cost, value and positions across companies', () => {
    const t = fundTotals([holding(100, 150, 2, 2), holding(300, 402, 1, 1)])
    expect(t.positions).toBe(3)
    expect(t.costBasis).toBe(400)
    expect(t.currentValue).toBe(552)
    expect(t.multiple).toBeCloseTo(1.38)
  })

  it('withholds the multiple while any position is unmarked', () => {
    const t = fundTotals([holding(100, 150, 2, 2), holding(300, null, 1, 0)])
    expect(t.currentValue).toBe(150)
    expect(t.markedPositions).toBe(2)
    expect(t.multiple).toBeNull()
  })

  it('shows no value when nothing is marked', () => {
    const t = fundTotals([holding(100, null, 1, 0)])
    expect(t.currentValue).toBeNull()
    expect(t.multiple).toBeNull()
  })

  it('withholds the multiple when cost basis is zero', () => {
    expect(fundTotals([holding(0, 50, 1, 1)]).multiple).toBeNull()
    expect(fundTotals([]).multiple).toBeNull()
  })
})
