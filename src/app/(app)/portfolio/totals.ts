/**
 * Fund-level totals for the Portfolio page, summed from the per-company
 * holdings the page already loads. Kept pure so the rules are testable:
 * a current value counts only marked positions, and a multiple is shown
 * only when every position is marked, since a multiple over a partly
 * marked fund compares part of the value with all of the cost.
 */

export interface HoldingTotals {
  total_cost_basis_dollars: number
  total_current_value_dollars: number | null
  position_count: number
  marked_position_count: number
}

export interface FundTotals {
  positions: number
  markedPositions: number
  costBasis: number
  currentValue: number | null
  multiple: number | null
}

export function fundTotals(holdings: HoldingTotals[]): FundTotals {
  let positions = 0
  let markedPositions = 0
  let costBasis = 0
  let currentValue = 0
  for (const h of holdings) {
    positions += h.position_count
    markedPositions += h.marked_position_count
    costBasis += h.total_cost_basis_dollars
    currentValue += h.total_current_value_dollars ?? 0
  }
  const anyMarked = markedPositions > 0
  const allMarked = positions > 0 && markedPositions === positions
  return {
    positions,
    markedPositions,
    costBasis,
    currentValue: anyMarked ? currentValue : null,
    multiple: allMarked && costBasis > 0 ? currentValue / costBasis : null,
  }
}
