import { describeOffer, pickBuild, pickBuildRound, reviewTrade } from './ai.js'
import {
  CHEST,
  CHANCE,
  GROUPS,
  TILES,
  cardById,
  houseCost,
  mortgageValue,
  unmortgageCost,
} from './data.js'
import { PLAYER_META } from './players.js'
import {
  calcRent,
  canBuild,
  canMortgage,
  canRaiseFunds,
  canSell,
  evenSellIds,
  canSettleDebt,
  canUnmortgage,
  groupHasBuildings,
  rankings,
  stuckHotelId,
  taxPercent,
} from './rules.js'

let rng = Math.random
let cheatMode = false
let autoDeclineOffers = false

export function setRng(next) {
  rng = next || Math.random
}

export function setCheatMode(on) {
  cheatMode = !!on
}

export function setAutoDeclineOffers(on) {
  autoDeclineOffers = !!on
}

function rollD6() {
  return 1 + Math.floor(rng() * 6)
}

function shuffle(list) {
  const copy = [...list]
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1))
    const tmp = copy[i]
    copy[i] = copy[j]
    copy[j] = tmp
  }
  return copy
}

function log(state, message) {
  state.log = state.log.concat({ message, t: Date.now() }).slice(-120)
}

function blankOwn() {
  return Array.from({ length: 40 }, () => ({ owner: null, houses: 0, mortgaged: false }))
}

export function createGame() {
  const players = PLAYER_META.map((meta, index) => ({
    name: meta.name,
    isHuman: index === 0,
    color: meta.color,
    ink: meta.ink,
    money: 1500,
    position: 0,
    inJail: false,
    jailTurns: 0,
    jailCards: [],
    bankrupt: false,
  }))
  return {
    version: 1,
    players,
    own: blankOwn(),
    current: 0,
    phase: 'roll',
    dice: null,
    diceSum: 0,
    doublesCount: 0,
    pendingMove: null,
    pendingCard: null,
    auction: null,
    debt: null,
    debtQueue: [],
    afterDebt: null,
    buyTile: null,
    log: [{ message: '新的一局开始。你先手，每位玩家 $1500。', t: Date.now() }],
    housesLeft: 32,
    hotelsLeft: 12,
    chanceDeck: shuffle(CHANCE.map((card) => card.id)),
    chanceDiscard: [],
    chestDeck: shuffle(CHEST.map((card) => card.id)),
    chestDiscard: [],
    moveId: 1,
    reason: null,
    rank: null,
    rentCharge: null,
    offer: null,
    offerReturn: null,
    tradeAsked: false,
    tradeBlocks: {},
    turnCount: 0,
  }
}

function solventIndexes(state, except = -1) {
  return state.players
    .map((player, index) => index)
    .filter((index) => index !== except && !state.players[index].bankrupt)
}

function creditorName(state, creditor) {
  if (creditor === 'bank') return '银行'
  if (creditor === 'all') return '其他玩家'
  return state.players[creditor].name
}

function credit(state, creditor, amount, debtor) {
  if (amount <= 0) return
  if (typeof creditor === 'number') {
    if (!state.players[creditor].bankrupt) state.players[creditor].money += amount
    return
  }
  if (creditor === 'all') {
    const others = solventIndexes(state, debtor)
    if (others.length === 0) return
    const share = Math.floor(amount / others.length)
    let remainder = amount - share * others.length
    others.forEach((index) => {
      const bonus = remainder > 0 ? 1 : 0
      if (remainder > 0) remainder -= 1
      state.players[index].money += share + bonus
    })
  }
}

function nextIndex(state, from) {
  for (let step = 1; step <= 4; step += 1) {
    const index = (from + step) % 4
    if (!state.players[index].bankrupt) return index
  }
  return null
}

function finishIfAlone(state) {
  const alive = state.players.filter((player) => !player.bankrupt)
  if (alive.length > 1) return false
  state.phase = 'gameover'
  state.reason = 'last'
  state.rank = rankings(state)
  state.debt = null
  state.debtQueue = []
  state.auction = null
  state.pendingMove = null
  log(state, alive[0] ? `${alive[0].name} 是最后的赢家` : '所有玩家都破产了')
  return true
}

function endTurn(state) {
  if (state.phase === 'gameover') return
  state.rentCharge = null
  state.tradeAsked = false
  state.turnCount = (state.turnCount || 0) + 1
  if (finishIfAlone(state)) return
  const player = state.players[state.current]
  if (state.doublesCount > 0 && !player.inJail && !player.bankrupt) {
    state.phase = 'roll'
    log(state, `${player.name} 掷出双骰，可以再行动一次`)
    return
  }
  state.doublesCount = 0
  const next = nextIndex(state, state.current)
  if (next == null) {
    finishIfAlone(state)
    return
  }
  state.current = next
  const nextPlayer = state.players[next]
  state.phase = nextPlayer.inJail ? 'jail' : 'roll'
  log(state, `轮到 ${nextPlayer.name}`)
}

function holdHumanPayment(debtor) {
  return cheatMode && debtor === 0
}

function pay(state, debtor, amount, creditor, reason, thenPhase) {
  if (amount <= 0) return false
  const player = state.players[debtor]
  const held = holdHumanPayment(debtor)
  if (player.money >= amount && !held) {
    player.money -= amount
    credit(state, creditor, amount, debtor)
    log(state, `${player.name} 向${creditorName(state, creditor)}支付 $${amount}（${reason}）`)
    return false
  }
  state.debt = { debtor, amount, creditor, reason }
  state.afterDebt = thenPhase
  state.phase = 'debt'
  log(state, held
    ? `${player.name} 可以拒绝支付 $${amount}（${reason}）`
    : `${player.name} 付不起 $${amount}（${reason}），需要先筹钱`)
  return true
}

function clearDebtAndContinue(state) {
  if (state.debtQueue.length > 0) {
    state.debt = state.debtQueue.shift()
    state.phase = 'debt'
    const debtor = state.players[state.debt.debtor]
    log(state, `${debtor.name} 还要支付 ${state.debt.reason}`)
    return
  }
  const then = state.afterDebt
  state.debt = null
  state.afterDebt = null
  if (then === 'jail-paid') {
    const player = state.players[state.current]
    player.inJail = false
    player.jailTurns = 0
    state.doublesCount = 0
    state.phase = 'roll'
    log(state, `${player.name} 离开监狱，可以掷骰`)
    return
  }
  if (then === 'jail-forced-move') {
    const player = state.players[state.current]
    player.inJail = false
    player.jailTurns = 0
    state.doublesCount = 0
    state.phase = 'moving'
    state.moveId += 1
    return
  }
  if (then === 'end') {
    endTurn(state)
    return
  }
  state.phase = 'manage'
}

function maybeAutoPay(state, force) {
  if (state.phase !== 'debt' || !state.debt) return
  if (!force && holdHumanPayment(state.debt.debtor)) return
  const debt = state.debt
  const player = state.players[debt.debtor]
  if (player.money < debt.amount) return
  player.money -= debt.amount
  credit(state, debt.creditor, debt.amount, debt.debtor)
  log(state, `${player.name} 筹够了钱，支付 $${debt.amount}（${debt.reason}）`)
  clearDebtAndContinue(state)
}

function applyBuild(state, playerIndex, tileId) {
  if (!canBuild(state, playerIndex, tileId)) return false
  const tile = TILES[tileId]
  const cost = houseCost(tile)
  state.players[playerIndex].money -= cost
  const own = state.own[tileId]
  if (own.houses < 4) {
    own.houses += 1
    state.housesLeft -= 1
    log(state, `${state.players[playerIndex].name} 在${tile.name}建造房屋（$${cost}）`)
  } else {
    own.houses = 5
    state.housesLeft += 4
    state.hotelsLeft -= 1
    log(state, `${state.players[playerIndex].name} 在${tile.name}建成旅馆（$${cost}）`)
  }
  return true
}

function applySell(state, playerIndex, tileId) {
  if (!canSell(state, playerIndex, tileId)) return false
  const tile = TILES[tileId]
  const refund = Math.floor(houseCost(tile) / 2)
  const own = state.own[tileId]
  if (own.houses === 5) {
    own.houses = 4
    state.hotelsLeft += 1
    state.housesLeft -= 4
    log(state, `${state.players[playerIndex].name} 把${tile.name}的旅馆降为房屋，收回 $${refund}`)
  } else {
    own.houses -= 1
    state.housesLeft += 1
    log(state, `${state.players[playerIndex].name} 出售${tile.name}的一栋房屋，收回 $${refund}`)
  }
  state.players[playerIndex].money += refund
  return true
}

function applyMortgage(state, playerIndex, tileId) {
  if (!canMortgage(state, playerIndex, tileId)) return false
  const tile = TILES[tileId]
  const gain = mortgageValue(tile)
  state.own[tileId].mortgaged = true
  state.players[playerIndex].money += gain
  log(state, `${state.players[playerIndex].name} 抵押${tile.name}，获得 $${gain}`)
  return true
}

function drawCard(state, deck) {
  const deckKey = deck === 'chance' ? 'chanceDeck' : 'chestDeck'
  const discardKey = deck === 'chance' ? 'chanceDiscard' : 'chestDiscard'
  if (state[deckKey].length === 0) {
    state[deckKey] = shuffle(state[discardKey])
    state[discardKey] = []
  }
  if (state[deckKey].length === 0) return null
  return state[deckKey].pop()
}

function discardCard(state, deck, card) {
  if (!card || card.type === 'jailcard') return
  if (deck === 'chance') state.chanceDiscard.push(card.id)
  else state.chestDiscard.push(card.id)
}

function startMove(state, steps, special = null) {
  state.pendingMove = { steps, jail: false, special }
  state.phase = 'moving'
  state.moveId += 1
}

function sendToJailMove(state) {
  state.doublesCount = 0
  state.pendingMove = { steps: 0, jail: true, special: null }
  state.phase = 'moving'
  state.moveId += 1
}

function nearestSteps(position, ids) {
  let best = 40
  for (const id of ids) {
    const distance = (id - position + 40) % 40
    if (distance > 0 && distance < best) best = distance
  }
  return best
}

function applyCard(state, card, deck) {
  const playerIndex = state.current
  const player = state.players[playerIndex]
  discardCard(state, deck, card)

  if (card.type === 'money') {
    if (card.amount >= 0) {
      player.money += card.amount
      log(state, `${player.name} 获得 $${card.amount}`)
      state.phase = 'manage'
      return
    }
    const stopped = pay(state, playerIndex, -card.amount, 'bank', card.text, 'manage')
    if (!stopped) state.phase = 'manage'
    return
  }

  if (card.type === 'jailcard') {
    player.jailCards.push({ deck, id: card.id })
    log(state, `${player.name} 获得一张免费出狱卡`)
    state.phase = 'manage'
    return
  }

  if (card.type === 'jail') {
    log(state, `${player.name} 被送进监狱`)
    sendToJailMove(state)
    return
  }

  if (card.type === 'move') {
    const steps = (card.target - player.position + 40) % 40
    if (steps === 0) {
      state.phase = 'manage'
      return
    }
    startMove(state, steps, card.special || null)
    return
  }

  if (card.type === 'nearest') {
    const ids = card.kind === 'rail' ? GROUPS.rail : GROUPS.util
    startMove(state, nearestSteps(player.position, ids), card.special || null)
    return
  }

  if (card.type === 'back') {
    startMove(state, -card.steps, null)
    return
  }

  if (card.type === 'repairs') {
    let cost = 0
    for (let id = 0; id < 40; id += 1) {
      if (state.own[id].owner !== playerIndex) continue
      const houses = state.own[id].houses
      cost += houses === 5 ? card.hotel : houses * card.house
    }
    log(state, `${player.name} 的维修费合计 $${cost}`)
    const stopped = pay(state, playerIndex, cost, 'bank', '维修费', 'manage')
    if (!stopped) state.phase = 'manage'
    return
  }

  if (card.type === 'payEach') {
    const others = solventIndexes(state, playerIndex)
    const total = card.amount * others.length
    if (player.money >= total && !holdHumanPayment(playerIndex)) {
      player.money -= total
      others.forEach((index) => {
        state.players[index].money += card.amount
      })
      log(state, `${player.name} 向其他玩家各支付 $${card.amount}`)
      state.phase = 'manage'
      return
    }
    const stopped = pay(state, playerIndex, total, 'all', card.text, 'manage')
    if (!stopped) state.phase = 'manage'
    return
  }

  if (card.type === 'collectEach') {
    const queue = []
    state.players.forEach((other, index) => {
      if (index === playerIndex || other.bankrupt) return
      if (other.money >= card.amount && !holdHumanPayment(index)) {
        other.money -= card.amount
        player.money += card.amount
      } else {
        queue.push({ debtor: index, amount: card.amount, creditor: playerIndex, reason: '生日贺礼 $10' })
      }
    })
    log(state, `大家给 ${player.name} 送上生日贺礼`)
    if (queue.length > 0) {
      state.debt = queue[0]
      state.debtQueue = queue.slice(1)
      state.afterDebt = 'manage'
      state.phase = 'debt'
      log(state, `${state.players[queue[0].debtor].name} 暂时付不出贺礼`)
      return
    }
    state.phase = 'manage'
    return
  }

  state.phase = 'manage'
}

function resolveLanding(state, special) {
  const playerIndex = state.current
  const player = state.players[playerIndex]
  const tile = TILES[player.position]
  log(state, `${player.name} 停在${tile.name}`)

  if (tile.type === 'gotojail') {
    sendToJailMove(state)
    return
  }
  if (tile.type === 'tax') {
    state.phase = 'tax'
    return
  }
  if (tile.type === 'luxury') {
    const stopped = pay(state, playerIndex, 100, 'bank', '奢侈税', 'manage')
    if (!stopped) state.phase = 'manage'
    return
  }
  if (tile.type === 'chance' || tile.type === 'chest') {
    const deck = tile.type === 'chance' ? 'chance' : 'chest'
    const cardId = drawCard(state, deck)
    if (!cardId) {
      state.phase = 'manage'
      return
    }
    state.pendingCard = { deck, id: cardId }
    state.phase = 'card'
    const card = cardById(cardId)
    log(state, `${player.name} 抽到${deck === 'chance' ? '机会' : '公益金'}：${card.text}`)
    return
  }
  if (tile.type === 'property' || tile.type === 'rail' || tile.type === 'util') {
    const own = state.own[tile.id]
    if (own.owner == null) {
      state.buyTile = tile.id
      state.phase = 'buy'
      log(state, `${tile.name} 无人购买，标价 $${tile.price}`)
      return
    }
    if (own.owner === playerIndex) {
      state.phase = 'manage'
      return
    }
    if (own.mortgaged) {
      log(state, `${tile.name} 已抵押，不用付租`)
      state.phase = 'manage'
      return
    }
    if (tile.type === 'util' && special === 'util10') {
      const dieOne = rollD6()
      const dieTwo = rollD6()
      state.dice = [dieOne, dieTwo]
      state.diceSum = dieOne + dieTwo
      log(state, `按机会再掷 ${dieOne} + ${dieTwo}，公用事业按 10 倍收租`)
    }
    const rent = calcRent(state, tile.id, special)
    const reason = `${tile.name}租金`
    if (playerIndex === 0 && rent > 0) {
      state.rentCharge = { tileId: tile.id, debtor: 0, creditor: own.owner, amount: rent, special: special || null, reason }
    }
    const stopped = pay(state, playerIndex, rent, own.owner, reason, 'manage')
    if (!stopped) state.phase = 'manage'
    return
  }
  if (tile.type === 'parking') log(state, '免费停车，什么也没有发生')
  if (tile.type === 'jail') log(state, `${player.name} 只是路过监狱`)
  state.phase = 'manage'
}

function doRoll(state) {
  if (state.phase !== 'roll') return state
  const current = state.players[state.current]
  if (current.bankrupt || current.inJail) return state
  const next = structuredClone(state)
  const dieOne = rollD6()
  const dieTwo = rollD6()
  next.dice = [dieOne, dieTwo]
  next.diceSum = dieOne + dieTwo
  const isDouble = dieOne === dieTwo
  if (isDouble) next.doublesCount += 1
  else next.doublesCount = 0
  const player = next.players[next.current]
  log(next, `${player.name} 掷出 ${dieOne} + ${dieTwo}`)
  if (isDouble && next.doublesCount >= 3) {
    next.doublesCount = 0
    next.pendingMove = { steps: 0, jail: true, special: null }
    log(next, `${player.name} 连续三次双骰，直接进监狱`)
  } else {
    next.pendingMove = { steps: dieOne + dieTwo, jail: false, special: null }
  }
  next.phase = 'moving'
  next.moveId += 1
  return next
}

function doFinishMove(state) {
  if (state.phase !== 'moving' || !state.pendingMove) return state
  const next = structuredClone(state)
  const move = next.pendingMove
  const player = next.players[next.current]
  next.pendingMove = null
  if (move.jail) {
    player.position = 10
    player.inJail = true
    player.jailTurns = 0
    next.doublesCount = 0
    log(next, `${player.name} 被关进监狱`)
    endTurn(next)
    return next
  }
  const from = player.position
  if (move.steps > 0 && from + move.steps >= 40) {
    player.money += 200
    log(next, `${player.name} 经过起点，领取 $200`)
  }
  player.position = ((from + move.steps) % 40 + 40) % 40
  player.inJail = false
  resolveLanding(next, move.special || null)
  return next
}

function doBuy(state) {
  if (state.phase !== 'buy' || state.buyTile == null) return state
  const tile = TILES[state.buyTile]
  if (state.own[tile.id].owner != null) return state
  if (state.players[state.current].money < tile.price) return state
  const next = structuredClone(state)
  const player = next.players[next.current]
  player.money -= tile.price
  next.own[tile.id] = { owner: next.current, houses: 0, mortgaged: false }
  log(next, `${player.name} 以 $${tile.price} 买下${tile.name}`)
  next.buyTile = null
  next.phase = 'manage'
  return next
}

function startAuction(state, tileId) {
  const order = []
  for (let step = 1; step <= 4; step += 1) {
    const index = (state.current + step) % 4
    if (!state.players[index].bankrupt) order.push(index)
  }
  state.auction = {
    tileId,
    bid: 0,
    leader: null,
    order,
    passed: Object.fromEntries(order.map((index) => [index, false])),
    turn: order[0],
  }
  state.phase = 'auction'
  state.buyTile = null
  log(state, `开始拍卖${TILES[tileId].name}，从 ${state.players[order[0]].name} 开始出价`)
}

function finishAuction(state) {
  const auction = state.auction
  const tile = TILES[auction.tileId]
  if (auction.leader != null && auction.bid > 0 && state.players[auction.leader].money >= auction.bid) {
    state.players[auction.leader].money -= auction.bid
    state.own[auction.tileId] = { owner: auction.leader, houses: 0, mortgaged: false }
    log(state, `${state.players[auction.leader].name} 以 $${auction.bid} 拍得${tile.name}`)
  } else {
    log(state, `${tile.name} 流拍，仍然无主`)
  }
  state.auction = null
  state.phase = 'manage'
}

function advanceAuction(state) {
  const auction = state.auction
  const active = auction.order.filter((index) => !auction.passed[index])
  if (active.length === 0 || (auction.leader != null && active.length === 1 && active[0] === auction.leader)) {
    finishAuction(state)
    return
  }
  const start = Math.max(0, auction.order.indexOf(auction.turn))
  for (let step = 1; step <= auction.order.length; step += 1) {
    const index = auction.order[(start + step) % auction.order.length]
    if (auction.passed[index]) continue
    if (index === auction.leader) continue
    auction.turn = index
    return
  }
  finishAuction(state)
}

function doDecline(state) {
  if (state.phase !== 'buy' || state.buyTile == null) return state
  const next = structuredClone(state)
  const tile = TILES[next.buyTile]
  log(next, `${next.players[next.current].name} 放弃购买${tile.name}`)
  startAuction(next, tile.id)
  return next
}

function doAuctionBid(state, amount) {
  if (state.phase !== 'auction' || !state.auction) return state
  const bid = Math.floor(Number(amount) || 0)
  const next = structuredClone(state)
  const auction = next.auction
  const playerIndex = auction.turn
  if (auction.passed[playerIndex]) return state
  if (bid <= auction.bid || bid > next.players[playerIndex].money) return state
  auction.bid = bid
  auction.leader = playerIndex
  log(next, `${next.players[playerIndex].name} 出价 $${bid}`)
  advanceAuction(next)
  return next
}

function doAuctionPass(state) {
  if (state.phase !== 'auction' || !state.auction) return state
  const next = structuredClone(state)
  const playerIndex = next.auction.turn
  next.auction.passed[playerIndex] = true
  log(next, `${next.players[playerIndex].name} 放弃出价`)
  advanceAuction(next)
  return next
}

function doConfirmCard(state) {
  if (state.phase !== 'card' || !state.pendingCard) return state
  const next = structuredClone(state)
  const pending = next.pendingCard
  next.pendingCard = null
  const card = cardById(pending.id)
  if (!card) {
    next.phase = 'manage'
    return next
  }
  applyCard(next, card, pending.deck)
  return next
}

function doTax(state, mode) {
  if (state.phase !== 'tax') return state
  if (mode === 'refuse') {
    if (!cheatMode || state.current !== 0) return state
    const next = structuredClone(state)
    log(next, '你拒绝支付所得税')
    next.phase = 'manage'
    return next
  }
  const next = structuredClone(state)
  const amount = mode === 'percent' ? taxPercent(next, next.current) : 200
  log(next, `${next.players[next.current].name} 选择${mode === 'percent' ? `按总资产 10% 缴纳 $${amount}` : '缴纳固定 $200'}`)
  const stopped = pay(next, next.current, amount, 'bank', '所得税', 'manage')
  if (!stopped) next.phase = 'manage'
  return next
}

function doJailPay(state) {
  if (state.phase !== 'jail') return state
  const next = structuredClone(state)
  const player = next.players[next.current]
  if (player.money < 50) {
    next.debt = { debtor: next.current, amount: 50, creditor: 'bank', reason: '出狱罚款 $50' }
    next.afterDebt = 'jail-paid'
    next.phase = 'debt'
    log(next, `${player.name} 不够支付 $50 出狱罚款`)
    return next
  }
  player.money -= 50
  player.inJail = false
  player.jailTurns = 0
  next.doublesCount = 0
  next.phase = 'roll'
  log(next, `${player.name} 支付 $50 离开监狱`)
  return next
}

function doJailCard(state) {
  if (state.phase !== 'jail') return state
  const player = state.players[state.current]
  if (player.jailCards.length === 0) return state
  const next = structuredClone(state)
  const current = next.players[next.current]
  const card = current.jailCards.pop()
  if (card.deck === 'chance') next.chanceDiscard.push(card.id)
  else next.chestDiscard.push(card.id)
  current.inJail = false
  current.jailTurns = 0
  next.doublesCount = 0
  next.phase = 'roll'
  log(next, `${current.name} 使用免费出狱卡`)
  return next
}

function doJailRoll(state) {
  if (state.phase !== 'jail') return state
  const next = structuredClone(state)
  const player = next.players[next.current]
  const dieOne = rollD6()
  const dieTwo = rollD6()
  next.dice = [dieOne, dieTwo]
  next.diceSum = dieOne + dieTwo
  const isDouble = dieOne === dieTwo
  log(next, `${player.name} 在监狱掷出 ${dieOne} + ${dieTwo}`)
  if (isDouble) {
    player.inJail = false
    player.jailTurns = 0
    next.doublesCount = 0
    next.pendingMove = { steps: dieOne + dieTwo, jail: false, special: null }
    next.phase = 'moving'
    next.moveId += 1
    log(next, `${player.name} 掷出双骰，离开监狱`)
    return next
  }
  if (player.jailTurns >= 2) {
    log(next, `${player.name} 第三次仍不是双骰，必须支付 $50 再移动`)
    next.pendingMove = { steps: dieOne + dieTwo, jail: false, special: null }
    next.doublesCount = 0
    const stopped = pay(next, next.current, 50, 'bank', '出狱罚款 $50', 'jail-forced-move')
    if (!stopped) {
      player.inJail = false
      player.jailTurns = 0
      next.phase = 'moving'
      next.moveId += 1
    }
    return next
  }
  player.jailTurns += 1
  next.doublesCount = 0
  log(next, `${player.name} 没能离开监狱（第 ${player.jailTurns}/3 次）`)
  endTurn(next)
  return next
}

function managePhase(state) {
  return state.phase === 'roll' || state.phase === 'manage' || state.phase === 'jail'
}

function doBuild(state, tileId) {
  if (!managePhase(state)) return state
  const next = structuredClone(state)
  if (!applyBuild(next, next.current, tileId)) return state
  return next
}

function doBuildRound(state) {
  if (!managePhase(state)) return state
  const round = pickBuildRound(state, state.current)
  if (!round) return state
  const next = structuredClone(state)
  let built = 0
  for (const tileId of round.ids) {
    if (!applyBuild(next, next.current, tileId)) break
    built += 1
  }
  return built === round.ids.length ? next : state
}

function doBuildBatch(state) {
  if (!managePhase(state)) return state
  const next = structuredClone(state)
  let built = 0
  while (built < 16) {
    const tileId = pickBuild(next, next.current)
    if (tileId == null || !applyBuild(next, next.current, tileId)) break
    built += 1
  }
  return built > 0 ? next : state
}

function raisingPlayer(state) {
  if (state.phase === 'debt' && state.debt) return state.debt.debtor
  if (managePhase(state) || state.phase === 'buy') return state.current
  return null
}

function doSell(state, tileId) {
  const playerIndex = raisingPlayer(state)
  if (playerIndex == null) return state
  const ids = evenSellIds(state, playerIndex, tileId)
  if (ids.length === 0) return state
  const next = structuredClone(state)
  const who = raisingPlayer(next)
  let sold = 0
  for (const id of ids) {
    if (!applySell(next, who, id)) break
    sold += 1
  }
  if (sold !== ids.length) return state
  maybeAutoPay(next)
  return next
}

function doMortgage(state, tileId) {
  const playerIndex = raisingPlayer(state)
  if (playerIndex == null) return state
  const next = structuredClone(state)
  const who = raisingPlayer(next)
  if (!applyMortgage(next, who, tileId)) return state
  maybeAutoPay(next)
  return next
}

function doUnmortgage(state, tileId) {
  if (!managePhase(state)) return state
  if (!canUnmortgage(state, state.current, tileId)) return state
  const next = structuredClone(state)
  const tile = TILES[tileId]
  const cost = unmortgageCost(tile)
  next.players[next.current].money -= cost
  next.own[tileId].mortgaged = false
  log(next, `${next.players[next.current].name} 赎回${tile.name}，支付 $${cost}`)
  return next
}

function doForceHotel(state, tileId) {
  const playerIndex = raisingPlayer(state)
  if (playerIndex == null) return state
  if (stuckHotelId(state, playerIndex) !== tileId) return state
  const next = structuredClone(state)
  const who = raisingPlayer(next)
  const tile = TILES[tileId]
  const own = next.own[tileId]
  if (own.owner !== who || own.houses !== 5) return state
  const refund = Math.floor((houseCost(tile) * 5) / 2)
  own.houses = 0
  next.hotelsLeft += 1
  next.players[who].money += refund
  log(next, `银行房屋不足，${next.players[who].name} 把${tile.name}的旅馆整体折价 $${refund}`)
  maybeAutoPay(next)
  return next
}

function doResolveDebt(state) {
  if (state.phase !== 'debt' || !state.debt) return state
  if (state.players[state.debt.debtor].money < state.debt.amount) return state
  const next = structuredClone(state)
  maybeAutoPay(next, true)
  return next
}

function releaseProperties(state, playerIndex, creditor) {
  for (let id = 0; id < 40; id += 1) {
    if (state.own[id].owner !== playerIndex) continue
    if (typeof creditor === 'number' && !state.players[creditor].bankrupt) {
      state.own[id].owner = creditor
    } else {
      state.own[id] = { owner: null, houses: 0, mortgaged: false }
    }
  }
}

function liquidateForDebt(state, playerIndex) {
  const player = state.players[playerIndex]
  for (let id = 0; id < 40; id += 1) {
    const own = state.own[id]
    const tile = TILES[id]
    if (own.owner !== playerIndex || tile.type !== 'property' || own.houses <= 0) continue
    player.money += own.houses * Math.floor(houseCost(tile) / 2)
    if (own.houses === 5) state.hotelsLeft += 1
    else state.housesLeft += own.houses
    own.houses = 0
  }
  for (let id = 0; id < 40; id += 1) {
    const own = state.own[id]
    const tile = TILES[id]
    if (own.owner !== playerIndex || !tile?.price || own.mortgaged) continue
    player.money += mortgageValue(tile)
    own.mortgaged = true
  }
}

function doBankrupt(state) {
  if (state.phase !== 'debt' || !state.debt) return state
  if (state.players[state.debt.debtor].money >= state.debt.amount) return doResolveDebt(state)
  const debtor = state.debt.debtor
  if (debtor === 0) {
    if (canSettleDebt(state, 0, state.debt.amount)) return state
  } else if (canRaiseFunds(state, debtor)) return state
  const next = structuredClone(state)
  const debt = next.debt
  if (debt.debtor === 0) liquidateForDebt(next, 0)
  const player = next.players[debt.debtor]
  const cash = player.money
  player.money = 0
  if (cash > 0) credit(next, debt.creditor, cash, debt.debtor)
  releaseProperties(next, debt.debtor, debt.creditor)
  player.jailCards.forEach((card) => {
    if (card.deck === 'chance') next.chanceDiscard.push(card.id)
    else next.chestDiscard.push(card.id)
  })
  player.jailCards = []
  player.bankrupt = true
  player.inJail = false
  log(next, `${player.name} 破产出局，剩余资产交给${creditorName(next, debt.creditor)}`)
  const wasCurrent = next.current === debt.debtor
  next.debt = null
  next.offer = null
  next.offerReturn = null
  if (debt.debtor === 0) {
    next.phase = 'gameover'
    next.reason = 'broke'
    next.rank = rankings(next)
    next.debtQueue = []
    next.afterDebt = null
    next.auction = null
    next.pendingMove = null
    log(next, '房屋已全部出售，地产已全部抵押，你仍然付不起，本局结束')
    return next
  }
  if (finishIfAlone(next)) return next
  if (wasCurrent) {
    next.doublesCount = 0
    next.afterDebt = null
    next.debtQueue = []
    endTurn(next)
    return next
  }
  clearDebtAndContinue(next)
  return next
}

function applyExchange(state, trade) {
  const { from, to, giveMoney, takeMoney, giveProps, takeProps, giveCards, takeCards } = trade
  state.players[from].money += takeMoney - giveMoney
  state.players[to].money += giveMoney - takeMoney
  giveProps.forEach((id) => {
    state.own[id].owner = to
  })
  takeProps.forEach((id) => {
    state.own[id].owner = from
  })
  if (giveCards) state.players[to].jailCards.push(state.players[from].jailCards.pop())
  if (takeCards) state.players[from].jailCards.push(state.players[to].jailCards.pop())
}

function tradeProblem(state, trade) {
  const { from, to, giveMoney, takeMoney, giveProps, takeProps, giveCards, takeCards } = trade
  if (from == null || to == null || from === to) return '交易没有达成'
  if (state.players[from].bankrupt || state.players[to].bankrupt) return '交易没有达成：对方已经破产'
  if (giveProps.some((id) => takeProps.includes(id))) return '交易没有达成'
  if (giveMoney > state.players[from].money || takeMoney > state.players[to].money) return '交易没有达成：现金不够'
  if ((giveCards && state.players[from].jailCards.length < 1) || (takeCards && state.players[to].jailCards.length < 1)) {
    return '交易没有达成：没有可交换的出狱卡'
  }
  if (giveProps.some((id) => state.own[id]?.owner !== from || groupHasBuildings(state, id))) {
    return '交易没有达成：给出的地产不能交易'
  }
  if (takeProps.some((id) => state.own[id]?.owner !== to || groupHasBuildings(state, id))) {
    return '交易没有达成：想换的地产不能交易'
  }
  if (giveProps.length + takeProps.length + giveMoney + takeMoney + giveCards + takeCards === 0) return '交易没有达成'
  return null
}

function normalizeTrade(trade) {
  if (!trade) return null
  return {
    from: trade.from,
    to: trade.to,
    giveMoney: Math.max(0, Math.floor(Number(trade.giveMoney) || 0)),
    takeMoney: Math.max(0, Math.floor(Number(trade.takeMoney) || 0)),
    giveProps: [...new Set(trade.giveProps || [])],
    takeProps: [...new Set(trade.takeProps || [])],
    giveCards: trade.giveCards ? 1 : 0,
    takeCards: trade.takeCards ? 1 : 0,
  }
}

function blockOffer(state, from, tileIds) {
  if (!state.tradeBlocks) state.tradeBlocks = {}
  const until = (state.turnCount || 0) + 8
  tileIds.forEach((id) => {
    state.tradeBlocks[`${from}:${id}`] = until
  })
}

function closeOffer(state) {
  const back = state.offerReturn || 'roll'
  state.offer = null
  state.offerReturn = null
  state.phase = back
}

function doOffer(state, trade) {
  if (!managePhase(state)) return state
  const proposal = normalizeTrade(trade)
  if (!proposal || proposal.from !== state.current || state.players[proposal.from].isHuman) return state
  if (state.tradeAsked) return state
  const next = structuredClone(state)
  next.tradeAsked = true
  const problem = tradeProblem(next, proposal)
  if (problem || !reviewTrade(next, proposal).ok) {
    blockOffer(next, proposal.from, proposal.takeProps)
    log(next, `${next.players[proposal.from].name} 想换地，但这笔报价没有谈成`)
    return next
  }
  if (next.players[proposal.to].isHuman) {
    if (autoDeclineOffers) {
      blockOffer(next, proposal.from, proposal.takeProps)
      log(next, `自动拒绝：${describeOffer(proposal, next)}`)
      return next
    }
    next.offer = proposal
    next.offerReturn = state.phase
    next.phase = 'offer'
    log(next, describeOffer(proposal, next))
    return next
  }
  applyExchange(next, proposal)
  log(next, `${describeOffer(proposal, next)}，双方同意`)
  return next
}

function doOfferAccept(state) {
  if (state.phase !== 'offer' || !state.offer) return state
  const next = structuredClone(state)
  const proposal = next.offer
  const problem = tradeProblem(next, proposal)
  if (problem) {
    log(next, problem)
    closeOffer(next)
    return next
  }
  applyExchange(next, proposal)
  log(next, `你接受了${next.players[proposal.from].name}的交易`)
  closeOffer(next)
  return next
}

function doOfferDecline(state) {
  if (state.phase !== 'offer' || !state.offer) return state
  const next = structuredClone(state)
  blockOffer(next, next.offer.from, next.offer.takeProps)
  log(next, `你拒绝了${next.players[next.offer.from].name}的交易`)
  closeOffer(next)
  return next
}

function doTrade(state, trade) {
  const humanTurn = state.current === 0 && managePhase(state)
  const humanDebt = state.phase === 'debt' && state.debt?.debtor === 0
  if (!humanTurn && !humanDebt) return state
  const to = trade?.to
  if (to == null || to === 0 || state.players[to].bankrupt || state.players[0].bankrupt) return state
  const next = structuredClone(state)
  const giveMoney = Math.max(0, Math.floor(Number(trade.giveMoney) || 0))
  const takeMoney = Math.max(0, Math.floor(Number(trade.takeMoney) || 0))
  const giveProps = [...new Set(trade.giveProps || [])]
  const takeProps = [...new Set(trade.takeProps || [])]
  const giveCards = trade.giveCards ? 1 : 0
  const takeCards = trade.takeCards ? 1 : 0
  if (giveProps.some((id) => takeProps.includes(id))) return state
  if (giveMoney > next.players[0].money || takeMoney > next.players[to].money) {
    log(next, '交易没有达成：现金不够')
    return next
  }
  if ((giveCards && next.players[0].jailCards.length < 1) || (takeCards && next.players[to].jailCards.length < 1)) {
    log(next, '交易没有达成：没有可交换的出狱卡')
    return next
  }
  if (giveProps.some((id) => next.own[id].owner !== 0 || groupHasBuildings(next, id))) {
    log(next, '交易没有达成：你的地产上还有建筑，或并不属于你')
    return next
  }
  if (takeProps.some((id) => next.own[id].owner !== to || groupHasBuildings(next, id))) {
    log(next, '交易没有达成：对方地产上还有建筑')
    return next
  }
  if (giveProps.length + takeProps.length + giveMoney + takeMoney + giveCards + takeCards === 0) return state
  const proposal = { from: 0, to, giveMoney, takeMoney, giveProps, takeProps, giveCards, takeCards }
  const verdict = reviewTrade(next, proposal)
  if (!verdict.ok) {
    log(next, verdict.reason)
    return next
  }
  applyExchange(next, proposal)
  log(next, `${next.players[to].name} 接受了交易`)
  maybeAutoPay(next)
  return next
}

function doEndTurn(state) {
  if (state.phase !== 'manage') return state
  const next = structuredClone(state)
  endTurn(next)
  return next
}

function cancelLandingRent(state, tileId) {
  const tile = TILES[tileId]
  if (!tile) return
  const reason = `${tile.name}租金`
  const charge = state.rentCharge
  const matchesCharge = charge && charge.tileId === tileId && charge.debtor === 0
  const matchesDebt = state.phase === 'debt' && state.debt?.debtor === 0 && state.debt.reason === reason
  if (!matchesCharge && !matchesDebt) return
  if (matchesDebt) {
    const amount = state.debt.amount
    state.debt = null
    if (matchesCharge) state.rentCharge = null
    log(state, `你拆掉了房屋，${tile.name}的 $${amount} 租金不用付了`)
    clearDebtAndContinue(state)
    return
  }
  const amount = charge.amount
  state.rentCharge = null
  if (amount > 0) {
    state.players[0].money += amount
    const owner = state.players[charge.creditor]
    if (owner && !owner.bankrupt) owner.money -= amount
    log(state, `${tile.name}的租金 $${amount} 已退回，不用付了`)
  }
}

function doDemolish(state, tileId) {
  const tile = TILES[tileId]
  const own = state.own[tileId]
  if (!tile || tile.type !== 'property' || !own || own.owner == null || own.owner === 0 || own.houses <= 0) return state
  const next = structuredClone(state)
  const target = next.own[tileId]
  const count = target.houses
  if (count === 5) next.hotelsLeft += 1
  else next.housesLeft += count
  target.houses = 0
  const kind = count === 5 ? '旅馆' : `${count}栋房屋`
  log(next, `你拆掉了${next.players[target.owner].name}在${tile.name}的${kind}`)
  cancelLandingRent(next, tileId)
  return next
}

function doRefusePay(state) {
  if (!cheatMode || state.phase !== 'debt' || state.debt?.debtor !== 0) return state
  const next = structuredClone(state)
  const amount = next.debt.amount
  const reason = next.debt.reason
  next.rentCharge = null
  log(next, `你拒绝支付 $${amount}（${reason}）`)
  clearDebtAndContinue(next)
  return next
}

function doWaiveRent(state, tileId) {
  const tile = TILES[tileId]
  if (!tile) return state
  const reason = `${tile.name}租金`
  const matchesCharge = state.rentCharge && state.rentCharge.tileId === tileId && state.rentCharge.debtor === 0
  const matchesDebt = state.phase === 'debt' && state.debt?.debtor === 0 && state.debt.reason === reason
  if (!matchesCharge && !matchesDebt) return state
  const next = structuredClone(state)
  cancelLandingRent(next, tileId)
  return next
}

function doEndGame(state) {
  if (state.phase === 'gameover') return state
  const next = structuredClone(state)
  next.phase = 'gameover'
  next.reason = 'ended'
  next.rank = rankings(next)
  next.pendingMove = null
  log(next, '你主动结束了这局，按总资产排名')
  return next
}

export function reduce(state, action) {
  if (!action) return state
  if (action.type === 'NEW_GAME') return createGame()
  if (!state || state.phase === 'gameover') return state
  switch (action.type) {
    case 'ROLL':
      return doRoll(state)
    case 'FINISH_MOVE':
      return doFinishMove(state)
    case 'BUY':
      return doBuy(state)
    case 'DECLINE':
      return doDecline(state)
    case 'AUCTION_BID':
      return doAuctionBid(state, action.amount)
    case 'AUCTION_PASS':
      return doAuctionPass(state)
    case 'CONFIRM_CARD':
      return doConfirmCard(state)
    case 'TAX':
      return doTax(state, action.mode)
    case 'JAIL_PAY':
      return doJailPay(state)
    case 'JAIL_CARD':
      return doJailCard(state)
    case 'JAIL_ROLL':
      return doJailRoll(state)
    case 'BUILD':
      return doBuild(state, action.tileId)
    case 'BUILD_BATCH':
      return doBuildBatch(state)
    case 'BUILD_ROUND':
      return doBuildRound(state)
    case 'DEMOLISH':
      return doDemolish(state, action.tileId)
    case 'WAIVE_RENT':
      return doWaiveRent(state, action.tileId)
    case 'REFUSE_PAY':
      return doRefusePay(state)
    case 'SELL':
      return doSell(state, action.tileId)
    case 'MORTGAGE':
      return doMortgage(state, action.tileId)
    case 'UNMORTGAGE':
      return doUnmortgage(state, action.tileId)
    case 'FORCE_HOTEL':
      return doForceHotel(state, action.tileId)
    case 'RESOLVE_DEBT':
      return doResolveDebt(state)
    case 'BANKRUPT':
      return doBankrupt(state)
    case 'TRADE':
      return doTrade(state, action.trade)
    case 'OFFER':
      return doOffer(state, action.trade)
    case 'OFFER_ACCEPT':
      return doOfferAccept(state)
    case 'OFFER_DECLINE':
      return doOfferDecline(state)
    case 'END_TURN':
      return doEndTurn(state)
    case 'END_GAME':
      return doEndGame(state)
    default:
      return state
  }
}
