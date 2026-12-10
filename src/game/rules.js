import { GROUPS, TILES, houseCost, mortgageValue, unmortgageCost } from './data.js'

export function monopolyReady(state, playerIndex, group) {
  const ids = GROUPS[group]
  if (!ids) return false
  return ids.every((id) => state.own[id].owner === playerIndex && !state.own[id].mortgaged)
}

export function calcRent(state, tileId, special) {
  const tile = TILES[tileId]
  const own = state.own[tileId]
  if (!tile || !own || own.owner == null || own.mortgaged) return 0

  if (tile.type === 'property') {
    if (own.houses > 0) return tile.rent[own.houses]
    if (monopolyReady(state, own.owner, tile.group)) return tile.rent[0] * 2
    return tile.rent[0]
  }

  if (tile.type === 'rail') {
    const count = GROUPS.rail.filter((id) => {
      const item = state.own[id]
      return item.owner === own.owner && !item.mortgaged
    }).length
    let rent = [0, 25, 50, 100, 200][count] || 0
    if (special === 'rail2') rent *= 2
    return rent
  }

  if (tile.type === 'util') {
    if (special === 'util10') return 10 * (state.diceSum || 0)
    const count = GROUPS.util.filter((id) => {
      const item = state.own[id]
      return item.owner === own.owner && !item.mortgaged
    }).length
    return (count >= 2 ? 10 : 4) * (state.diceSum || 0)
  }

  return 0
}

export function canBuild(state, playerIndex, tileId) {
  const tile = TILES[tileId]
  if (!tile || tile.type !== 'property') return false
  const own = state.own[tileId]
  if (!own || own.owner !== playerIndex || own.mortgaged || own.houses >= 5) return false
  if (!monopolyReady(state, playerIndex, tile.group)) return false
  const counts = GROUPS[tile.group].map((id) => state.own[id].houses)
  if (own.houses !== Math.min(...counts)) return false
  if (state.players[playerIndex].money < houseCost(tile)) return false
  if (own.houses < 4) return state.housesLeft >= 1
  return state.hotelsLeft >= 1
}

export function canSell(state, playerIndex, tileId) {
  const tile = TILES[tileId]
  if (!tile || tile.type !== 'property') return false
  const own = state.own[tileId]
  if (!own || own.owner !== playerIndex || own.houses <= 0) return false
  const counts = GROUPS[tile.group].map((id) => state.own[id].houses)
  if (own.houses !== Math.max(...counts)) return false
  if (own.houses === 5 && state.housesLeft < 4) return false
  return true
}

export function evenSellIds(state, playerIndex, tileId) {
  if (!canSell(state, playerIndex, tileId)) return []
  const ids = GROUPS[TILES[tileId].group]
  const level = state.own[ids[0]].houses
  const even = ids.every((id) => state.own[id].owner === playerIndex && state.own[id].houses === level)
  if (!even) return [tileId]
  if (level === 5 && state.housesLeft < 4 * ids.length) return [tileId]
  return ids.slice()
}

export function stuckHotelId(state, playerIndex) {
  for (let id = 0; id < 40; id += 1) {
    const own = state.own[id]
    const tile = TILES[id]
    if (own.owner !== playerIndex || own.houses !== 5 || tile.type !== 'property') continue
    if (canSell(state, playerIndex, id)) continue
    const counts = GROUPS[tile.group].map((gid) => state.own[gid].houses)
    if (own.houses === Math.max(...counts) && state.housesLeft < 4) return id
  }
  return null
}

export function canMortgage(state, playerIndex, tileId) {
  const tile = TILES[tileId]
  if (!tile?.price) return false
  const own = state.own[tileId]
  if (!own || own.owner !== playerIndex || own.mortgaged) return false
  if (tile.type === 'property' && own.houses > 0) return false
  return true
}

export function canUnmortgage(state, playerIndex, tileId) {
  const tile = TILES[tileId]
  const own = state.own[tileId]
  if (!tile || !own || own.owner !== playerIndex || !own.mortgaged) return false
  return state.players[playerIndex].money >= unmortgageCost(tile)
}

export function canRaiseFunds(state, playerIndex) {
  for (let id = 0; id < 40; id += 1) {
    if (canSell(state, playerIndex, id) || canMortgage(state, playerIndex, id)) return true
  }
  return stuckHotelId(state, playerIndex) != null
}

export function cashIfLiquidated(state, playerIndex) {
  let total = state.players[playerIndex].money
  for (let id = 0; id < 40; id += 1) {
    const own = state.own[id]
    const tile = TILES[id]
    if (own.owner !== playerIndex || !tile?.price) continue
    if (tile.type === 'property' && own.houses > 0) {
      total += own.houses * Math.floor(houseCost(tile) / 2)
    }
    if (!own.mortgaged) total += mortgageValue(tile)
  }
  return total
}

export function canSettleDebt(state, playerIndex, amount) {
  return cashIfLiquidated(state, playerIndex) >= amount
}

export function groupHasBuildings(state, tileId) {
  const tile = TILES[tileId]
  if (!tile || tile.type !== 'property') return false
  return GROUPS[tile.group].some((id) => state.own[id].houses > 0)
}

export function tradableProps(state, playerIndex) {
  const ids = []
  for (let id = 0; id < 40; id += 1) {
    if (state.own[id].owner !== playerIndex) continue
    if (groupHasBuildings(state, id)) continue
    ids.push(id)
  }
  return ids
}

export function netWorth(state, playerIndex) {
  const player = state.players[playerIndex]
  if (!player || player.bankrupt) return 0
  let worth = player.money + player.jailCards.length * 50
  for (let id = 0; id < 40; id += 1) {
    const own = state.own[id]
    if (own.owner !== playerIndex) continue
    const tile = TILES[id]
    worth += own.mortgaged ? mortgageValue(tile) : tile.price
    if (own.houses > 0 && tile.type === 'property') worth += own.houses * houseCost(tile)
  }
  return worth
}

export function rankings(state) {
  return state.players
    .map((player, index) => ({
      index,
      name: player.name,
      bankrupt: player.bankrupt,
      worth: netWorth(state, index),
      money: player.money,
      color: player.color,
    }))
    .sort((a, b) => b.worth - a.worth || a.index - b.index)
}

export function taxPercent(state, playerIndex) {
  return Math.floor(netWorth(state, playerIndex) * 0.1)
}
