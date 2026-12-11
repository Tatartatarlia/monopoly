import { GROUPS, TILES, houseCost, unmortgageCost } from './data.js'
import { canBuild, canMortgage, canSell, canUnmortgage, groupHasBuildings, monopolyReady, netWorth, stuckHotelId, taxPercent } from './rules.js'

export function actorIndex(state) {
  if (state.phase === 'offer' && state.offer) return state.offer.to
  if (state.phase === 'auction' && state.auction) return state.auction.turn
  if (state.phase === 'debt' && state.debt) return state.debt.debtor
  return state.current
}

function ownedInGroup(state, playerIndex, group) {
  return GROUPS[group].filter((id) => state.own[id].owner === playerIndex).length
}

export function wouldComplete(state, playerIndex, tileId) {
  const tile = TILES[tileId]
  if (!tile?.group || state.own[tileId].owner != null) return false
  return ownedInGroup(state, playerIndex, tile.group) === GROUPS[tile.group].length - 1
}

export function wantsToBuy(state, playerIndex, tileId) {
  const tile = TILES[tileId]
  const player = state.players[playerIndex]
  if (!tile?.price || player.money < tile.price) return false
  const after = player.money - tile.price
  const completes = wouldComplete(state, playerIndex, tileId)
  const owned = tile.group ? ownedInGroup(state, playerIndex, tile.group) : 0
  const oneAway = tile.group && owned === GROUPS[tile.group].length - 2
  if (completes && after >= 40) return true
  if (tile.type === 'rail' && after >= 80) return true
  if (tile.type === 'util' && after >= 100) return true
  if (oneAway && after >= 70) return true
  if (after >= 420) return true
  if (tile.price <= 140 && after >= 230) return true
  if (tile.price <= 220 && after >= 320) return true
  return false
}

export function maxBid(state, playerIndex, tileId) {
  const tile = TILES[tileId]
  const player = state.players[playerIndex]
  if (!tile?.price) return 0
  const completes = wouldComplete(state, playerIndex, tileId)
  const owned = tile.group ? ownedInGroup(state, playerIndex, tile.group) : 0
  const oneAway = tile.group && owned === GROUPS[tile.group].length - 2
  let cap = Math.floor(tile.price * 0.82)
  if (completes) cap = Math.floor(tile.price * 2.1)
  else if (oneAway) cap = Math.floor(tile.price * 1.25)
  else if (tile.type === 'rail') cap = Math.floor(tile.price * 1.1)
  else if (tile.type === 'util') cap = Math.floor(tile.price * 0.95)
  const reserve = completes ? 30 : 140
  return Math.max(0, Math.min(cap, player.money - reserve))
}

export function pickBuild(state, playerIndex) {
  const player = state.players[playerIndex]
  const reserve = 160
  let best = null
  let bestScore = -1
  for (let id = 0; id < 40; id += 1) {
    if (!canBuild(state, playerIndex, id)) continue
    const tile = TILES[id]
    const houses = state.own[id].houses
    if (houses >= 2 && player.money < 700) continue
    const cost = houseCost(tile)
    if (player.money - cost < reserve) continue
    const next = tile.rent[houses + 1]
    const current = houses === 0 ? tile.rent[0] * 2 : tile.rent[houses]
    const score = (next - current) / cost
    if (score > bestScore) {
      best = id
      bestScore = score
    }
  }
  return best
}

export function pickBuildRound(state, playerIndex) {
  const player = state.players[playerIndex]
  let best = null
  let bestScore = -1
  for (const group of Object.keys(GROUPS)) {
    if (group === 'rail' || group === 'util') continue
    if (!monopolyReady(state, playerIndex, group)) continue
    const ids = GROUPS[group]
    const level = Math.min(...ids.map((id) => state.own[id].houses))
    if (level >= 5) continue
    const targets = ids.filter((id) => state.own[id].houses === level)
    const cost = houseCost(TILES[ids[0]])
    const total = cost * targets.length
    if (player.money < total) continue
    if (level < 4 && state.housesLeft < targets.length) continue
    if (level === 4 && state.hotelsLeft < targets.length) continue
    let gain = 0
    for (const id of targets) {
      const tile = TILES[id]
      const houses = state.own[id].houses
      const current = houses === 0 ? tile.rent[0] * 2 : tile.rent[houses]
      gain += tile.rent[houses + 1] - current
    }
    const score = gain / total
    if (score > bestScore) {
      best = { ids: targets, group, level }
      bestScore = score
    }
  }
  return best
}

export function pickSell(state, playerIndex) {
  let best = null
  let bestScore = Infinity
  for (let id = 0; id < 40; id += 1) {
    if (!canSell(state, playerIndex, id)) continue
    const score = houseCost(TILES[id]) * 10 + state.own[id].houses
    if (score < bestScore) {
      best = id
      bestScore = score
    }
  }
  return best
}

export function pickMortgage(state, playerIndex) {
  let best = null
  let bestScore = Infinity
  for (let id = 0; id < 40; id += 1) {
    if (!canMortgage(state, playerIndex, id)) continue
    const tile = TILES[id]
    let score = tile.price
    if (tile.group && monopolyReady(state, playerIndex, tile.group)) score += 1200
    else if (tile.group && ownedInGroup(state, playerIndex, tile.group) === GROUPS[tile.group].length - 1) score += 380
    if (score < bestScore) {
      best = id
      bestScore = score
    }
  }
  return best
}

export function pickUnmortgage(state, playerIndex) {
  const player = state.players[playerIndex]
  let best = null
  let bestScore = 0
  for (let id = 0; id < 40; id += 1) {
    if (!canUnmortgage(state, playerIndex, id)) continue
    const tile = TILES[id]
    const after = player.money - unmortgageCost(tile)
    let score = 0
    if (tile.type === 'property') {
      const ids = GROUPS[tile.group]
      const owned = ids.filter((gid) => state.own[gid].owner === playerIndex).length
      const mortgaged = ids.filter((gid) => state.own[gid].owner === playerIndex && state.own[gid].mortgaged).length
      if (owned === ids.length && after >= 120) score = mortgaged === 1 ? 1000 : 700
      else if (after >= 350) score = 200
    } else if (tile.type === 'rail' && after >= 200) {
      const live = GROUPS.rail.filter((gid) => state.own[gid].owner === playerIndex && (gid === id || !state.own[gid].mortgaged)).length
      score = 300 + live * 40
    } else if (tile.type === 'util' && after >= 250) {
      score = 180
    }
    if (score > bestScore) {
      best = id
      bestScore = score
    }
  }
  return best
}

function developedMonopoly(state, playerIndex) {
  for (const group of Object.keys(GROUPS)) {
    if (group === 'rail' || group === 'util') continue
    if (!monopolyReady(state, playerIndex, group)) continue
    if (GROUPS[group].some((id) => state.own[id].houses > 0)) return true
  }
  return false
}

function jailAction(state) {
  const player = state.players[state.current]
  if (player.jailTurns >= 2) return { type: 'JAIL_ROLL' }
  const developed = developedMonopoly(state, state.current)
  if (developed && player.money > 80) return { type: 'JAIL_ROLL' }
  if (player.jailCards.length > 0) return { type: 'JAIL_CARD' }
  if (player.money >= 50) return { type: 'JAIL_PAY' }
  return { type: 'JAIL_ROLL' }
}

function gainValue(state, tileId, playerIndex) {
  const tile = TILES[tileId]
  const own = state.own[tileId]
  let value = own.mortgaged ? Math.floor(tile.price * 0.45) : tile.price
  if (tile.type === 'rail') {
    const have = ownedInGroup(state, playerIndex, 'rail')
    value = Math.floor((170 + have * 45) * (own.mortgaged ? 0.5 : 1))
    return value
  }
  if (tile.type === 'util') return own.mortgaged ? 70 : 150
  const have = ownedInGroup(state, playerIndex, tile.group)
  if (have + 1 === GROUPS[tile.group].length) value += Math.floor(tile.price * 1.7)
  else if (GROUPS[tile.group].length > 2 && have + 1 === GROUPS[tile.group].length - 1) value += Math.floor(tile.price * 0.35)
  return value
}

function lossValue(state, tileId, playerIndex, receiver) {
  const tile = TILES[tileId]
  const own = state.own[tileId]
  if (tile.type === 'rail') {
    const have = ownedInGroup(state, playerIndex, 'rail')
    const value = 160 + Math.max(0, have - 1) * 30
    return own.mortgaged ? Math.floor(value * 0.5) : value
  }
  if (tile.type === 'util') return own.mortgaged ? 70 : 140
  let value = own.mortgaged ? Math.floor(tile.price * 0.5) : tile.price
  const have = ownedInGroup(state, playerIndex, tile.group)
  if (have === GROUPS[tile.group].length) value += tile.price
  const receiverHave = ownedInGroup(state, receiver, tile.group)
  if (receiverHave + 1 === GROUPS[tile.group].length) value += Math.floor(tile.price * 0.5)
  return value
}

function scoreTrade(state, trade) {
  const ai = trade.to
  let score = (trade.giveMoney || 0) - (trade.takeMoney || 0)
  score += (trade.giveCards ? 50 : 0)
  score -= (trade.takeCards ? 50 : 0)
  let breaksSet = false
  let completesYou = false
  for (const id of trade.giveProps || []) score += gainValue(state, id, ai)
  for (const id of trade.takeProps || []) {
    const tile = TILES[id]
    if (tile?.type === 'property') {
      const have = ownedInGroup(state, ai, tile.group)
      const youHave = ownedInGroup(state, trade.from, tile.group)
      if (have === GROUPS[tile.group].length) breaksSet = true
      if (youHave + 1 === GROUPS[tile.group].length) completesYou = true
    }
    score -= lossValue(state, id, ai, trade.from)
  }
  const cashAfter = state.players[ai].money + (trade.giveMoney || 0) - (trade.takeMoney || 0)
  return { score, cashAfter, breaksSet, completesYou }
}

export function reviewTrade(state, trade) {
  const name = state.players[trade.to].name
  const { score, cashAfter, breaksSet, completesYou } = scoreTrade(state, trade)
  if (trade.takeMoney > 0 && cashAfter < 50) {
    return { ok: false, reason: `${name} 交易后至少要留下 $50` }
  }
  if (score >= 0) return { ok: true, reason: `${name}会接受这笔交易` }
  const gap = Math.ceil(-score / 10) * 10
  const why = breaksSet ? '这会拆掉已凑齐的同色' : completesYou ? '这会让你凑齐同色' : '觉得不太划算'
  return { ok: false, reason: `${name}${why}。你再加大约 $${gap} 就会答应` }
}

function keepsCash(state, buyer, giveMoney) {
  return state.players[buyer].money - giveMoney >= 50
}

function buyerSurplus(state, trade) {
  let cost = trade.giveMoney
  for (const id of trade.giveProps) cost += lossValue(state, id, trade.from, trade.to)
  return gainValue(state, trade.takeProps[0], trade.from) - cost
}

function pricedOffer(state, buyer, seller, wanted, giveProps) {
  const draft = {
    from: buyer,
    to: seller,
    giveMoney: 0,
    takeMoney: 0,
    giveProps,
    takeProps: [wanted],
    giveCards: 0,
    takeCards: 0,
  }
  const { score } = scoreTrade(state, draft)
  const giveMoney = score >= 0 ? 0 : Math.ceil(-score / 10) * 10
  return { ...draft, giveMoney }
}

function offerWorks(state, trade) {
  if (trade.giveMoney === 0 && trade.giveProps.length === 0) return false
  if (!keepsCash(state, trade.from, trade.giveMoney)) return false
  return buyerSurplus(state, trade) >= 0
}

function swapPiece(state, buyer, seller, wanted) {
  const wantedGroup = TILES[wanted].group
  for (const group of Object.keys(GROUPS)) {
    if (group === 'rail' || group === 'util' || group === wantedGroup) continue
    const ids = GROUPS[group]
    const owned = ids.filter((id) => state.own[id].owner === seller).length
    if (owned !== ids.length - 1) continue
    const missing = ids.find((id) => state.own[id].owner !== seller)
    if (state.own[missing].owner !== buyer) continue
    if (groupHasBuildings(state, missing)) continue
    const buyerOwned = ids.filter((id) => state.own[id].owner === buyer).length
    if (buyerOwned >= ids.length - 1) continue
    return missing
  }
  return null
}

function sparePieces(state, buyer) {
  const list = []
  for (let id = 0; id < 40; id += 1) {
    if (state.own[id].owner !== buyer) continue
    const tile = TILES[id]
    if (!tile?.price || groupHasBuildings(state, id)) continue
    if (tile.type === 'property') {
      const ids = GROUPS[tile.group]
      const count = ids.filter((item) => state.own[item].owner === buyer).length
      if (count >= ids.length - 1) continue
    }
    list.push(id)
  }
  return list
}

export function proposeTrade(state, buyer) {
  const player = state.players[buyer]
  if (!player || player.bankrupt || player.isHuman) return null
  const blocks = state.tradeBlocks || {}
  const turn = state.turnCount || 0
  let cashBest = null
  let cashRank = -Infinity
  let otherBest = null
  let otherRank = -Infinity
  for (const group of Object.keys(GROUPS)) {
    if (group === 'rail' || group === 'util') continue
    const ids = GROUPS[group]
    const owned = ids.filter((id) => state.own[id].owner === buyer).length
    if (owned !== ids.length - 1) continue
    const wanted = ids.find((id) => state.own[id].owner !== buyer)
    const seller = state.own[wanted].owner
    if (seller == null || state.players[seller].bankrupt) continue
    if (groupHasBuildings(state, wanted)) continue
    if ((blocks[`${buyer}:${wanted}`] || 0) > turn) continue
    const cash = pricedOffer(state, buyer, seller, wanted, [])
    if (offerWorks(state, cash)) {
      const rank = buyerSurplus(state, cash)
      if (rank > cashRank) {
        cashBest = cash
        cashRank = rank
      }
      continue
    }
    const extras = []
    const swap = swapPiece(state, buyer, seller, wanted)
    if (swap != null) extras.push(swap)
    else extras.push(...sparePieces(state, buyer))
    for (const extra of extras) {
      const trade = pricedOffer(state, buyer, seller, wanted, [extra])
      if (!offerWorks(state, trade)) continue
      const rank = buyerSurplus(state, trade)
      if (rank > otherRank) {
        otherBest = trade
        otherRank = rank
      }
    }
  }
  return cashBest || otherBest
}

export function describeOffer(trade, state) {
  const buyer = state.players[trade.from].name
  const wanted = trade.takeProps.map((id) => TILES[id].name).join('、')
  const bits = []
  if (trade.giveProps?.length) bits.push(trade.giveProps.map((id) => TILES[id].name).join('、'))
  if (trade.giveMoney) bits.push(`$${trade.giveMoney}`)
  const pay = bits.join('和') || '现有的条件'
  if (trade.to === 0) return `${buyer}想用 ${pay} 换你的${wanted}`
  return `${buyer}用 ${pay} 向${state.players[trade.to].name}换${wanted}`
}

export function willAcceptTrade(state, trade) {
  return reviewTrade(state, trade).ok
}

function auctionAction(state) {
  const playerIndex = state.auction.turn
  const tileId = state.auction.tileId
  const ceiling = maxBid(state, playerIndex, tileId)
  const floorBid = state.auction.bid === 0 ? Math.min(ceiling, 10) : state.auction.bid + (wouldComplete(state, playerIndex, tileId) ? 20 : 10)
  const amount = Math.min(ceiling, floorBid)
  if (amount > state.auction.bid && amount <= state.players[playerIndex].money) {
    return { type: 'AUCTION_BID', amount }
  }
  return { type: 'AUCTION_PASS' }
}

export function decide(state, options = {}) {
  const phase = state.phase
  if (phase === 'roll' || phase === 'manage' || phase === 'jail') {
    const lift = state.players[state.current].isHuman ? null : pickUnmortgage(state, state.current)
    if (lift != null) return { type: 'UNMORTGAGE', tileId: lift }
    if (!options.cheat && pickBuild(state, state.current) != null) return { type: 'BUILD_BATCH' }
    if (!state.tradeAsked && !state.players[state.current].isHuman) {
      const trade = proposeTrade(state, state.current)
      if (trade) return { type: 'OFFER', trade }
    }
  }
  if (phase === 'roll') return { type: 'ROLL' }
  if (phase === 'jail') return jailAction(state)
  if (phase === 'buy') return wantsToBuy(state, state.current, state.buyTile) ? { type: 'BUY' } : { type: 'DECLINE' }
  if (phase === 'auction') return auctionAction(state)
  if (phase === 'card') return { type: 'CONFIRM_CARD' }
  if (phase === 'tax') {
    const percent = taxPercent(state, state.current)
    return { type: 'TAX', mode: percent < 200 ? 'percent' : 'fixed' }
  }
  if (phase === 'debt') {
    const debtor = state.debt.debtor
    if (state.players[debtor].money >= state.debt.amount) return { type: 'RESOLVE_DEBT' }
    const sell = pickSell(state, debtor)
    if (sell != null) return { type: 'SELL', tileId: sell }
    const mortgage = pickMortgage(state, debtor)
    if (mortgage != null) return { type: 'MORTGAGE', tileId: mortgage }
    const hotel = stuckHotelId(state, debtor)
    if (hotel != null) return { type: 'FORCE_HOTEL', tileId: hotel }
    return { type: 'BANKRUPT' }
  }
  if (phase === 'manage') return { type: 'END_TURN' }
  return { type: 'END_TURN' }
}

export function describeWorth(state, playerIndex) {
  return netWorth(state, playerIndex)
}
