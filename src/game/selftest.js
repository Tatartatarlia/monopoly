import { CHANCE, CHEST, GROUPS, TILES } from './data.js'
import { decide } from './ai.js'
import { createGame, reduce, setAutoDeclineOffers, setCheatMode, setRng } from './engine.js'
import { loadGame, saveGame } from './storage.js'

function assert(condition, message) {
  if (!condition) throw new Error(message)
}

function queueRng(values) {
  const queue = [...values]
  return () => {
    if (queue.length === 0) return Math.random()
    return (queue.shift() - 1) / 6
  }
}

function checkBoard() {
  assert(TILES.length === 40, 'board size')
  assert(CHANCE.length === 16 && CHEST.length === 16, 'card decks')
  assert(TILES[0].type === 'go', 'go')
  assert(TILES[10].type === 'jail' && TILES[30].type === 'gotojail', 'jail')
  assert(TILES[24].name.includes('伊利诺伊') && TILES[39].price === 400, 'named tiles')
  assert(TILES[5].type === 'rail' && TILES[12].type === 'util' && TILES[4].type === 'tax', 'specials')
  for (const [group, ids] of Object.entries(GROUPS)) {
    for (const id of ids) assert(TILES[id].group === group, `${id} not in ${group}`)
  }
}

function checkPassGoAndBuy() {
  let state = createGame()
  state = structuredClone(state)
  state.players[0].position = 39
  setRng(queueRng([1, 1]))
  state = reduce(state, { type: 'ROLL' })
  state = reduce(state, { type: 'FINISH_MOVE' })
  assert(state.players[0].position === 1, 'land mediterranean')
  assert(state.players[0].money === 1700, 'salary')
  assert(state.phase === 'buy' && state.doublesCount === 1, 'buy on double')
  state = reduce(state, { type: 'BUY' })
  assert(state.own[1].owner === 0 && state.players[0].money === 1640, 'bought')
  state = reduce(state, { type: 'END_TURN' })
  assert(state.current === 0 && state.phase === 'roll', 'extra turn')
}

function checkRent() {
  let state = createGame()
  state = structuredClone(state)
  state.own[1] = { owner: 1, houses: 0, mortgaged: false }
  state.own[3] = { owner: 1, houses: 0, mortgaged: false }
  state.players[0].position = 0
  state.phase = 'moving'
  state.pendingMove = { steps: 1, jail: false, special: null }
  state.moveId = 2
  state = reduce(state, { type: 'FINISH_MOVE' })
  assert(state.players[0].money === 1496, `monopoly rent got ${state.players[0].money}`)
  assert(state.players[1].money === 1504, 'owner paid')
}

function checkEvenBuild() {
  let state = createGame()
  state = structuredClone(state)
  state.phase = 'manage'
  for (const id of [11, 13, 14]) state.own[id] = { owner: 0, houses: 0, mortgaged: false }
  state = reduce(state, { type: 'BUILD', tileId: 11 })
  assert(state.own[11].houses === 1 && state.own[13].houses === 0, 'first house')
  const stuck = reduce(state, { type: 'BUILD', tileId: 11 })
  assert(stuck === state, 'must build evenly')
  state = reduce(state, { type: 'BUILD', tileId: 13 })
  state = reduce(state, { type: 'BUILD', tileId: 14 })
  assert(state.own[11].houses === 1 && state.own[13].houses === 1 && state.own[14].houses === 1, 'even houses')
  assert(state.housesLeft === 29, 'bank houses')
}

function checkTriples() {
  let state = createGame()
  state = structuredClone(state)
  state.players[0].position = 8
  setRng(queueRng([1, 1]))
  state.own[12] = { owner: 0, houses: 0, mortgaged: false }
  state = reduce(state, { type: 'ROLL' })
  state = reduce(state, { type: 'FINISH_MOVE' })
  assert(state.players[0].position === 10 && state.phase === 'manage' && !state.players[0].inJail, 'visit jail')
  state = reduce(state, { type: 'END_TURN' })
  assert(state.phase === 'roll' && state.current === 0, 'still my extra turn')
  setRng(queueRng([1, 1]))
  state = reduce(state, { type: 'ROLL' })
  state = reduce(state, { type: 'FINISH_MOVE' })
  assert(state.players[0].position === 12 && state.doublesCount === 2, 'second double')
  state = reduce(state, { type: 'END_TURN' })
  setRng(queueRng([1, 1]))
  state = reduce(state, { type: 'ROLL' })
  assert(state.pendingMove?.jail === true && state.doublesCount === 0, 'third double sends jail')
  state = reduce(state, { type: 'FINISH_MOVE' })
  assert(state.players[0].inJail && state.players[0].position === 10 && state.current === 1, 'in jail and turn passed')
}

function checkBankruptAndSave() {
  let state = createGame()
  state = structuredClone(state)
  state.phase = 'debt'
  state.debt = { debtor: 0, amount: 100, creditor: 1, reason: '测试' }
  state.players[0].money = 0
  state = reduce(state, { type: 'BANKRUPT' })
  assert(state.players[0].bankrupt && state.phase === 'gameover' && state.reason === 'broke', 'human loss ends the game')
  let ai = createGame()
  ai = structuredClone(ai)
  ai.phase = 'debt'
  ai.debt = { debtor: 1, amount: 100, creditor: 'bank', reason: '测试' }
  ai.players[1].money = 0
  ai = reduce(ai, { type: 'BANKRUPT' })
  assert(ai.players[1].bankrupt && ai.phase !== 'gameover', 'ai bankrupt continues')
  const memory = new Map()
  globalThis.localStorage = {
    getItem: (key) => (memory.has(key) ? memory.get(key) : null),
    setItem: (key, value) => memory.set(key, String(value)),
    removeItem: (key) => memory.delete(key),
  }
  saveGame(state)
  const loaded = loadGame()
  assert(loaded.players[0].bankrupt && loaded.version === 1, 'saved')
}

function buildingsHold(state) {
  let houses = state.housesLeft
  let hotels = state.hotelsLeft
  for (const own of state.own) {
    if (own.houses === 5) hotels += 1
    else houses += own.houses
    assert(own.houses >= 0 && own.houses <= 5, 'house range')
    assert(own.owner == null || (own.owner >= 0 && own.owner <= 3), 'owner')
  }
  assert(houses === 32 && hotels === 12, `tokens ${houses}/${hotels}`)
  for (const player of state.players) {
    assert(player.money >= 0, 'negative money')
    assert(player.position >= 0 && player.position < 40, 'position')
  }
  if (state.phase !== 'gameover') {
    assert(!state.players[state.current].bankrupt, 'current bankrupt')
  }
  for (const player of state.players) {
    if (!player.bankrupt) continue
    assert(player.money === 0, 'broke cash')
    assert(state.own.every((own) => own.owner !== state.players.indexOf(player)), 'broke still owns')
  }
}

function checkCheat() {
  let state = createGame()
  state = structuredClone(state)
  state.current = 1
  state.phase = 'roll'
  state.players[1].money = 500
  state.own[1] = { owner: 1, houses: 0, mortgaged: false }
  state.own[3] = { owner: 1, houses: 0, mortgaged: false }
  assert(decide(state).type === 'BUILD_BATCH', 'ai still builds')
  assert(decide(state, { cheat: true }).type !== 'BUILD_BATCH', 'cheat stops building')
  state.own[1].houses = 3
  state.housesLeft = 29
  const money = state.players[1].money
  state = reduce(state, { type: 'DEMOLISH', tileId: 1 })
  assert(state.own[1].houses === 0 && state.housesLeft === 32 && state.players[1].money === money, 'removed without refund')
  state.own[6] = { owner: 0, houses: 2, mortgaged: false }
  state.housesLeft = 30
  assert(reduce(state, { type: 'DEMOLISH', tileId: 6 }) === state, 'cannot demolish your own houses')
}

function checkDemolishRewindsRent() {
  let state = createGame()
  state = structuredClone(state)
  state.current = 0
  state.players[0].position = 5
  state.players[0].money = 1500
  state.players[1].money = 1500
  for (const id of [6, 8, 9]) state.own[id] = { owner: 1, houses: 3, mortgaged: false }
  state.housesLeft = 23
  state.phase = 'moving'
  state.pendingMove = { steps: 1, jail: false, special: null }
  state.moveId = 4
  state = reduce(state, { type: 'FINISH_MOVE' })
  assert(state.players[0].money === 1500 - 270 && state.players[1].money === 1500 + 270, 'paid house rent')
  state = reduce(state, { type: 'DEMOLISH', tileId: 6 })
  assert(state.own[6].houses === 0, 'houses gone')
  assert(state.players[0].money === 1500 && state.players[1].money === 1500, `rent cancelled ${state.players[0].money}/${state.players[1].money}`)
  state = reduce(state, { type: 'END_TURN' })
  const after = state.players[0].money
  state.own[8].houses = 3
  state = reduce(state, { type: 'DEMOLISH', tileId: 8 })
  assert(state.players[0].money === after, 'later demolish does not refund')

  let debt = createGame()
  debt = structuredClone(debt)
  debt.current = 0
  debt.players[0].money = 20
  debt.players[1].money = 1500
  debt.own[1] = { owner: 1, houses: 2, mortgaged: false }
  debt.own[3] = { owner: 1, houses: 2, mortgaged: false }
  debt.housesLeft = 28
  debt.phase = 'moving'
  debt.pendingMove = { steps: 1, jail: false, special: null }
  debt.moveId = 5
  debt.players[0].position = 0
  debt = reduce(debt, { type: 'FINISH_MOVE' })
  assert(debt.phase === 'debt' && debt.debt.amount === 30, `debt is house rent ${debt.debt?.amount}`)
  debt = reduce(debt, { type: 'DEMOLISH', tileId: 1 })
  assert(debt.phase === 'manage' && debt.debt == null && debt.players[0].money === 20, `rent cancelled ${debt.players[0].money}`)
  assert(debt.players[1].money === 1500, 'owner was not paid')

  let stale = createGame()
  stale = structuredClone(stale)
  stale.phase = 'debt'
  stale.current = 0
  stale.players[0].money = 20
  stale.debt = { debtor: 0, amount: 450, creditor: 1, reason: '圣查尔斯广场租金' }
  stale.afterDebt = 'manage'
  stale.own[11] = { owner: 1, houses: 0, mortgaged: false }
  stale = reduce(stale, { type: 'WAIVE_RENT', tileId: 11 })
  assert(stale.phase === 'manage' && stale.debt == null && stale.players[0].money === 20, 'old debt is dropped')
}

function checkRefusePay() {
  setCheatMode(true)
  try {
    let state = createGame()
    state = structuredClone(state)
    state.current = 0
    state.players[0].money = 1500
    state.players[1].money = 1500
    state.own[1] = { owner: 1, houses: 0, mortgaged: false }
    state.phase = 'moving'
    state.pendingMove = { steps: 1, jail: false, special: null }
    state.moveId = 9
    state.players[0].position = 0
    state = reduce(state, { type: 'FINISH_MOVE' })
    assert(state.phase === 'debt' && state.debt.amount === 2, `held rent ${state.debt?.amount}`)
    assert(state.players[0].money === 1500 && state.players[1].money === 1500, 'rent not taken yet')
    const paid = reduce(state, { type: 'RESOLVE_DEBT' })
    assert(paid.players[0].money === 1498 && paid.players[1].money === 1502, 'can still choose to pay')
    state = reduce(state, { type: 'REFUSE_PAY' })
    assert(state.phase === 'manage' && state.players[0].money === 1500 && state.players[1].money === 1500, 'refused rent')

    state.phase = 'tax'
    state = reduce(state, { type: 'TAX', mode: 'refuse' })
    assert(state.phase === 'manage' && state.players[0].money === 1500, 'refused income tax')

    state.phase = 'moving'
    state.pendingMove = { steps: 1, jail: false, special: null }
    state.moveId = 10
    state.players[0].position = 37
    state = reduce(state, { type: 'FINISH_MOVE' })
    assert(state.phase === 'debt' && state.debt.reason === '奢侈税' && state.players[0].money === 1500, 'held luxury tax')
    state = reduce(state, { type: 'REFUSE_PAY' })
    assert(state.phase === 'manage' && state.players[0].money === 1500, 'refused luxury tax')

    state.phase = 'card'
    state.pendingCard = { deck: 'chance', id: 'c12' }
    state = reduce(state, { type: 'CONFIRM_CARD' })
    assert(state.phase === 'debt' && state.debt.amount === 15, `held card fee ${state.debt?.amount}`)
    state = reduce(state, { type: 'REFUSE_PAY' })
    assert(state.phase === 'manage' && state.players[0].money === 1500, 'refused card fee')
  } finally {
    setCheatMode(false)
  }
  let owed = createGame()
  owed = structuredClone(owed)
  owed.phase = 'debt'
  owed.current = 0
  owed.players[0].money = 50
  owed.debt = { debtor: 0, amount: 100, creditor: 'bank', reason: '测试' }
  owed.afterDebt = 'manage'
  assert(reduce(owed, { type: 'REFUSE_PAY' }) === owed, 'refuse needs cheat')
}

function checkBuildRound() {
  let state = createGame()
  state = structuredClone(state)
  state.phase = 'manage'
  state.current = 0
  state.players[0].money = 1000
  for (const id of [6, 8, 9]) state.own[id] = { owner: 0, houses: 0, mortgaged: false }
  state = reduce(state, { type: 'BUILD_ROUND' })
  assert(state.own[6].houses === 1 && state.own[8].houses === 1 && state.own[9].houses === 1, 'one house on each light blue')
  assert(state.players[0].money === 850, `spent one round ${state.players[0].money}`)
  state.players[0].money = 149
  const short = reduce(state, { type: 'BUILD_ROUND' })
  assert(short === state, 'cannot afford the next full round')
}

function checkBuyAfterMortgage() {
  let state = createGame()
  state = structuredClone(state)
  state.phase = 'buy'
  state.buyTile = 3
  state.current = 0
  state.players[0].money = 40
  state.own[1] = { owner: 0, houses: 1, mortgaged: false }
  state.housesLeft = 31
  assert(reduce(state, { type: 'BUY' }) === state, 'short cash cannot buy')
  state = reduce(state, { type: 'SELL', tileId: 1 })
  state = reduce(state, { type: 'MORTGAGE', tileId: 1 })
  assert(state.phase === 'buy' && state.players[0].money === 95, `raised cash ${state.players[0].money}`)
  state = reduce(state, { type: 'BUY' })
  assert(state.phase === 'manage' && state.own[3].owner === 0 && state.players[0].money === 35, 'bought after raising')
}

function checkHopelessDebt() {
  let state = createGame()
  state = structuredClone(state)
  state.phase = 'debt'
  state.debt = { debtor: 0, amount: 400, creditor: 1, reason: '租金' }
  state.players[0].money = 50
  state.own[1] = { owner: 0, houses: 1, mortgaged: false }
  state.own[3] = { owner: 0, houses: 0, mortgaged: false }
  state.housesLeft = 31
  state = reduce(state, { type: 'BANKRUPT' })
  assert(state.phase === 'gameover' && state.reason === 'broke', 'ends before the player clicks')
  assert(state.own[1].houses === 0 && state.own[1].mortgaged && state.own[1].owner === 1, 'liquidated then transferred')
  assert(state.housesLeft === 32, 'house returned to the bank')
  assert(state.players[1].money === 1500 + 50 + 25 + 60, `creditor cash ${state.players[1].money}`)

  let able = createGame()
  able = structuredClone(able)
  able.phase = 'debt'
  able.debt = { debtor: 0, amount: 100, creditor: 'bank', reason: '租金' }
  able.players[0].money = 80
  able.own[1] = { owner: 0, houses: 0, mortgaged: false }
  const stayed = reduce(able, { type: 'BANKRUPT' })
  assert(stayed === able, 'mortgage would cover the debt')
}

function checkMortgageAfterSell() {
  let state = createGame()
  state = structuredClone(state)
  state.phase = 'manage'
  state.current = 0
  state.own[1] = { owner: 0, houses: 1, mortgaged: false }
  state.own[3] = { owner: 0, houses: 1, mortgaged: false }
  state.housesLeft = 30
  state = reduce(state, { type: 'SELL', tileId: 1 })
  assert(state.own[1].houses === 0 && state.own[3].houses === 0, 'even set sells one level together')
  state = reduce(state, { type: 'MORTGAGE', tileId: 1 })
  assert(state.own[1].mortgaged && state.players[0].money === 1500 + 50 + 30, `mortgage after sell got ${state.players[0].money}`)
}

function checkEvenSellKeepsUpgrade() {
  let state = createGame()
  state = structuredClone(state)
  state.phase = 'manage'
  state.current = 0
  state.players[0].money = 200
  for (const id of [6, 8, 9]) state.own[id] = { owner: 0, houses: 1, mortgaged: false }
  state.housesLeft = 29
  state = reduce(state, { type: 'SELL', tileId: 6 })
  assert(state.own[6].houses === 0 && state.own[8].houses === 0 && state.own[9].houses === 0, 'sold the whole light blue level')
  assert(state.players[0].money === 275, `refunded one level ${state.players[0].money}`)
  state.players[0].money = 150
  state = reduce(state, { type: 'BUILD_ROUND' })
  assert(state.own[6].houses === 1 && state.own[8].houses === 1 && state.own[9].houses === 1, 'next upgrade is still one house each')

  state.own[6].houses = 2
  state.housesLeft = 28
  const uneven = reduce(state, { type: 'SELL', tileId: 6 })
  assert(uneven.own[6].houses === 1 && uneven.own[8].houses === 1 && uneven.own[9].houses === 1, 'extra house sells alone')
}

function checkAiBuildAndTrade() {
  let state = createGame()
  state = structuredClone(state)
  state.current = 1
  state.players[1].money = 500
  state.own[1] = { owner: 1, houses: 0, mortgaged: false }
  state.own[3] = { owner: 1, houses: 0, mortgaged: false }
  assert(decide(state).type === 'BUILD_BATCH', 'ai builds a set')
  state = reduce(state, decide(state))
  assert(state.own[1].houses === 2 && state.own[3].houses === 2, `built evenly ${state.own[1].houses}/${state.own[3].houses}`)
  assert(state.players[1].money >= 160, 'kept a cash reserve')
  state.players[1].money = 200
  state.own[1].houses = 0
  state.own[3].houses = 0
  assert(decide(state).type === 'ROLL', 'too poor to build')

  state = createGame()
  state = structuredClone(state)
  state.current = 1
  state.players[1].money = 800
  state.own[1] = { owner: 1, houses: 0, mortgaged: false }
  state.own[3] = { owner: 0, houses: 0, mortgaged: false }
  const offer = decide(state)
  assert(offer.type === 'OFFER' && offer.trade.takeProps[0] === 3, 'asks for the missing lot')
  assert(offer.trade.giveProps.length === 0 && offer.trade.giveMoney >= 60, 'pays cash')
  state = reduce(state, offer)
  assert(state.phase === 'offer' && state.offer.to === 0, 'human confirms')
  const price = state.offer.giveMoney
  state = reduce(state, { type: 'OFFER_ACCEPT' })
  assert(state.phase === 'roll' && state.own[3].owner === 1, 'accepted')
  assert(state.players[0].money === 1500 + price, 'human paid')

  state = createGame()
  state = structuredClone(state)
  state.current = 1
  state.players[1].money = 800
  state.own[1] = { owner: 1, houses: 0, mortgaged: false }
  state.own[3] = { owner: 0, houses: 0, mortgaged: false }
  state = reduce(state, decide(state))
  state = reduce(state, { type: 'OFFER_DECLINE' })
  assert(state.phase === 'roll' && state.own[3].owner === 0, 'declined')
  assert(decide(state).type === 'ROLL', 'does not ask again immediately')

  state = createGame()
  state = structuredClone(state)
  state.current = 1
  state.players[1].money = 800
  state.players[2].isHuman = false
  state.own[1] = { owner: 1, houses: 0, mortgaged: false }
  state.own[3] = { owner: 2, houses: 0, mortgaged: false }
  state = reduce(state, decide(state))
  assert(state.phase === 'roll' && state.own[3].owner === 1, 'ai trade settles in the log')
  assert(state.players[2].money > 1500, 'seller was paid')
}

function checkAiUnmortgage() {
  let state = createGame()
  state = structuredClone(state)
  state.current = 1
  state.phase = 'roll'
  state.players[1].money = 400
  state.own[1] = { owner: 1, houses: 0, mortgaged: false }
  state.own[3] = { owner: 1, houses: 0, mortgaged: true }
  const choice = decide(state)
  assert(choice.type === 'UNMORTGAGE' && choice.tileId === 3, 'redeems the lot that finishes the set')
  state = reduce(state, choice)
  assert(!state.own[3].mortgaged && state.players[1].money === 400 - 33, `paid interest ${state.players[1].money}`)

  state.players[1].money = 100
  state.own[3].mortgaged = true
  assert(decide(state).type === 'ROLL', 'keeps the mortgage when cash is tight')

  let lone = createGame()
  lone = structuredClone(lone)
  lone.current = 1
  lone.phase = 'roll'
  lone.players[1].money = 600
  lone.own[5] = { owner: 1, houses: 0, mortgaged: true }
  assert(decide(lone).type === 'UNMORTGAGE' && decide(lone).tileId === 5, 'redeems a railroad once cash is comfortable')
}

function checkAutoDeclineOffer() {
  setAutoDeclineOffers(true)
  try {
    let state = createGame()
    state = structuredClone(state)
    state.current = 1
    state.players[1].money = 800
    state.own[1] = { owner: 1, houses: 0, mortgaged: false }
    state.own[3] = { owner: 0, houses: 0, mortgaged: false }
    state = reduce(state, decide(state))
    assert(state.phase === 'roll' && state.offer == null && state.own[3].owner === 0, 'auto declined')
    assert(state.players[0].money === 1500, 'no cash moved')
    const last = state.log[state.log.length - 1].message
    assert(last.startsWith('自动拒绝'), last)
    assert(decide(state).type === 'ROLL', 'does not ask again immediately')
  } finally {
    setAutoDeclineOffers(false)
  }
}

function simulate() {
  setRng(Math.random)
  let state = createGame()
  state = structuredClone(state)
  state.players.forEach((player) => {
    player.isHuman = false
  })
  let last = ''
  let repeats = 0
  let steps = 0
  for (; steps < 1800 && state.phase !== 'gameover'; steps += 1) {
    const signature = [
      state.phase,
      state.current,
      state.moveId,
      state.doublesCount,
      state.auction?.turn,
      state.auction?.bid,
      state.debt?.debtor,
      state.debt?.amount,
      state.players.map((player) => `${player.money}:${player.position}:${player.jailTurns}:${player.bankrupt ? 1 : 0}`).join('|'),
      state.own.map((own) => `${own.owner}.${own.houses}.${own.mortgaged ? 1 : 0}`).join(','),
    ].join('#')
    repeats = signature === last ? repeats + 1 : 0
    last = signature
    if (repeats > 6) {
      throw new Error(`stuck at ${state.phase} action ${JSON.stringify(decide(state))}`)
    }
    const next = state.phase === 'moving'
      ? reduce(state, { type: 'FINISH_MOVE' })
      : reduce(state, decide(state))
    if (next === state) throw new Error(`noop ${state.phase} ${JSON.stringify(decide(state))}`)
    buildingsHold(next)
    state = next
  }
  console.log(`simulated ${steps} steps, phase=${state.phase}, alive=${state.players.filter((player) => !player.bankrupt).length}`)
}

checkBoard()
checkPassGoAndBuy()
checkRent()
checkEvenBuild()
checkTriples()
checkBankruptAndSave()
checkCheat()
checkDemolishRewindsRent()
checkRefusePay()
checkBuildRound()
checkBuyAfterMortgage()
checkHopelessDebt()
checkMortgageAfterSell()
checkEvenSellKeepsUpgrade()
checkAiBuildAndTrade()
checkAiUnmortgage()
checkAutoDeclineOffer()
simulate()
simulate()
console.log('selftest ok')
