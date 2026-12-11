import { useCallback, useEffect, useRef, useState } from 'react'
import Board from './components/Board.jsx'
import Die from './components/Dice.jsx'
import Panel from './components/Panel.jsx'
import { actorIndex, decide, describeOffer } from './game/ai.js'
import { TILES, cardById, houseCost } from './game/data.js'
import { createGame, reduce, setAutoDeclineOffers, setCheatMode } from './game/engine.js'
import { canBuild, canSettleDebt, stuckHotelId, taxPercent } from './game/rules.js'
import { loadGame, saveGame } from './game/storage.js'
import './App.css'

function loadInitial() {
  const saved = loadGame()
  if (saved) return saved
  const game = createGame()
  saveGame(game)
  return game
}

export default function App() {
  const [state, setState] = useState(loadInitial)
  const [ghost, setGhost] = useState(null)
  const [selected, setSelected] = useState(null)
  const [pace, setPace] = useState(() => localStorage.getItem('monopoly.pace') || 'normal')
  const [paused, setPaused] = useState(false)
  const [cheat, setCheat] = useState(() => localStorage.getItem('monopoly.cheat') === '1')
  const [autoDecline, setAutoDecline] = useState(() => localStorage.getItem('monopoly.autoDecline') === '1')
  const [ask, setAsk] = useState(null)
  const [bidText, setBidText] = useState('')
  const paceRef = useRef(1)
  const logRef = useRef(null)
  paceRef.current = pace === 'fast' ? 0.28 : 1
  setCheatMode(cheat)
  setAutoDeclineOffers(autoDecline)

  const dispatch = useCallback((action) => {
    setState((prev) => {
      try {
        const next = reduce(prev, action)
        if (next !== prev) saveGame(next)
        return next
      } catch (error) {
        console.error(error)
        return prev
      }
    })
  }, [])

  useEffect(() => {
    localStorage.setItem('monopoly.pace', pace)
  }, [pace])

  useEffect(() => {
    localStorage.setItem('monopoly.cheat', cheat ? '1' : '0')
  }, [cheat])

  useEffect(() => {
    localStorage.setItem('monopoly.autoDecline', autoDecline ? '1' : '0')
  }, [autoDecline])

  useEffect(() => {
    if (!autoDecline || state.phase !== 'offer' || state.offer?.to !== 0) return undefined
    dispatch({ type: 'OFFER_DECLINE' })
    return undefined
  }, [autoDecline, state, dispatch])

  useEffect(() => {
    if (logRef.current) logRef.current.scrollTop = logRef.current.scrollHeight
  }, [state.log.length, state.phase])

  useEffect(() => {
    if (state.phase !== 'moving' || !state.pendingMove) return undefined
    let cancelled = false
    let interval = 0
    let finishTimer = 0
    const move = state.pendingMove
    const player = state.current
    const start = state.players[player].position
    const finish = () => {
      if (cancelled) return
      setGhost(null)
      dispatch({ type: 'FINISH_MOVE' })
    }
    if (move.jail || !move.steps) {
      if (move.jail) setGhost({ player, pos: 10 })
      finishTimer = setTimeout(finish, Math.max(160, Math.round(380 * paceRef.current)))
      return () => {
        cancelled = true
        clearTimeout(finishTimer)
      }
    }
    const steps = move.steps
    const total = Math.abs(steps)
    let walked = 0
    const gap = Math.max(32, Math.round(120 * paceRef.current))
    interval = setInterval(() => {
      walked += 1
      const pos = steps > 0 ? (start + walked) % 40 : (start - walked + 40) % 40
      setGhost({ player, pos })
      if (walked >= total) {
        clearInterval(interval)
        finishTimer = setTimeout(finish, gap)
      }
    }, gap)
    return () => {
      cancelled = true
      clearInterval(interval)
      clearTimeout(finishTimer)
    }
  }, [state.moveId, state.phase, dispatch])

  useEffect(() => {
    if (!cheat || state.phase !== 'debt' || state.debt?.debtor !== 0) return undefined
    if (!canSettleDebt(state, 0, state.debt.amount)) return undefined
    const tile = rentDebtTile(state)
    if (!tile || state.own[tile.id].houses > 0) return undefined
    dispatch({ type: 'WAIVE_RENT', tileId: tile.id })
    return undefined
  }, [state, cheat, dispatch])

  useEffect(() => {
    if (paused || state.phase === 'gameover' || state.phase === 'moving') return undefined
    const actor = actorIndex(state)
    if (state.players[actor]?.isHuman) return undefined
    const base = 640
    const timer = setTimeout(() => {
      dispatch(decide(state, { cheat }))
    }, Math.max(140, Math.round(base * paceRef.current)))
    return () => clearTimeout(timer)
  }, [state, paused, cheat, dispatch])

  useEffect(() => {
    const onKey = (event) => {
      if (event.code !== 'Space' || event.repeat) return
      const tag = event.target?.tagName
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return
      if (!ask && state.phase === 'roll' && state.current === 0 && !state.players[0].bankrupt) {
        event.preventDefault()
        dispatch({ type: 'ROLL' })
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [state.phase, state.current, state.players, ask, dispatch])

  function avoidBankruptcy() {
    setCheatMode(true)
    setCheat(true)
    dispatch({ type: 'REFUSE_PAY' })
  }

  function startNew() {
    const game = createGame()
    saveGame(game)
    setGhost(null)
    setSelected(null)
    setState(game)
    setAsk(null)
  }

  const player = state.players[state.current]
  const humanTurn = state.current === 0 && !player.bankrupt
  const latest = state.log[state.log.length - 1]?.message || ''
  const percent = state.phase === 'tax' ? taxPercent(state, state.current) : 0
  const pending = state.pendingCard ? cardById(state.pendingCard.id) : null
  const showCard = state.phase === 'card' && pending && player.isHuman
  const hopeless = state.phase === 'debt' && state.debt?.debtor === 0 && !canSettleDebt(state, 0, state.debt.amount)

  return (
    <div className="app">
      <header className="topbar">
        <div>
          <p className="eyebrow">四人局 · 你对阵三位电脑</p>
          <h1>大富翁</h1>
        </div>
        <div className="top-actions">
          <button type="button" className={cheat ? 'cheat-on' : ''} onClick={() => setCheat((value) => !value)}>{cheat ? '开挂：开' : '开挂：关'}</button>
          <button type="button" onClick={() => setPace(pace === 'fast' ? 'normal' : 'fast')}>{pace === 'fast' ? '节奏：快速' : '节奏：标准'}</button>
          <button type="button" onClick={() => setPaused((value) => !value)}>{paused ? '继续电脑' : '暂停电脑'}</button>
          <button type="button" onClick={() => setAsk('new')}>新游戏</button>
          <button type="button" className="danger" disabled={state.phase === 'gameover'} onClick={() => setAsk('end')}>结束本局</button>
        </div>
      </header>
      <p className="save-note">进度写在这台浏览器的 localStorage 里，刷新页面会从当前回合继续。{paused ? '电脑已暂停。' : ''}{cheat ? '开挂已打开：电脑不会盖房，可以拆掉它们的房子，你也可以拒绝任何一笔要付的钱。' : ''}</p>
      <div className="layout">
        <Board state={state} ghost={ghost} selected={selected} onSelect={setSelected}>
          <div className="brand">
            <span>RICH MAN</span>
            <strong>大富翁</strong>
          </div>
          <div className="dice-row">
            {state.dice ? <Die value={state.dice[0]} rolling={state.phase === 'moving'} /> : <div className="die empty" />}
            {state.dice ? <Die value={state.dice[1]} rolling={state.phase === 'moving'} /> : <div className="die empty" />}
          </div>
          <p className="who">{state.phase === 'gameover' ? '本局已结束' : humanTurn ? '轮到你了' : `${player.name} 行动中`}</p>
          <p className="latest">{latest}</p>
          <Stage
            state={state}
            humanTurn={humanTurn}
            percent={percent}
            bidText={bidText}
            setBidText={setBidText}
            cheat={cheat}
            dispatch={dispatch}
          />
          <p className="bank-stock">银行房屋 {state.housesLeft} · 旅馆 {state.hotelsLeft}</p>
        </Board>
        <Panel state={state} selected={selected} dispatch={dispatch} logRef={logRef} cheat={cheat} autoDecline={autoDecline} setAutoDecline={setAutoDecline} />
      </div>

      {state.phase === 'offer' && state.offer && (
        <div className="overlay">
          <article className="result">
            <p>交易提议</p>
            <h2>{describeOffer(state.offer, state)}</h2>
            <p>拒绝之后，对方不会马上用同样的条件再来。</p>
            <div className="row-actions center-row">
              <button type="button" className="btn-go" onClick={() => dispatch({ type: 'OFFER_ACCEPT' })}>接受</button>
              <button type="button" onClick={() => dispatch({ type: 'OFFER_DECLINE' })}>拒绝</button>
            </div>
          </article>
        </div>
      )}

      {showCard && (
        <div className="overlay">
          <article className={`play-card ${state.pendingCard.deck}`}>
            <p>{state.pendingCard.deck === 'chance' ? '机会' : '公益金'}</p>
            <h2>{pending.text}</h2>
            <button type="button" className="btn-go" onClick={() => dispatch({ type: 'CONFIRM_CARD' })}>确定</button>
          </article>
        </div>
      )}

      {hopeless && (
        <div className="overlay">
          <article className="result">
            <p>你失败了</p>
            <h2>无法再筹钱</h2>
            <p>就算卖掉全部房屋、抵押全部地产，也付不起 ${state.debt.amount}（{state.debt.reason}）。还没开始抵押也一样。</p>
            <p>可以打开开挂，拒绝这笔付款，避免破产。</p>
            <div className="row-actions center-row">
              <button type="button" className="btn-go" onClick={avoidBankruptcy}>{cheat ? '用开挂免掉这笔' : '打开开挂，避免破产'}</button>
              <button type="button" className="danger" onClick={() => dispatch({ type: 'BANKRUPT' })}>确认破产</button>
            </div>
          </article>
        </div>
      )}

      {state.phase === 'gameover' && (
        <div className="overlay">
          <article className="result">
            <p>{state.reason === 'ended' ? '你结束了这局' : state.reason === 'broke' ? '你失败了' : '只剩最后一位玩家'}</p>
            <h2>{state.reason === 'broke' ? '无法再筹钱' : '总资产排名'}</h2>
            {state.reason === 'broke' && <p>房屋已经全部出售，地产也全部抵押，仍然付不起欠款。本局到此结束。</p>}
            <ol>
              {(state.rank || []).map((row, index) => (
                <li key={row.index} className={row.index === 0 ? 'me' : ''}>
                  <span>第 {index + 1} 名</span>
                  <b style={{ color: row.color }}>{row.name}</b>
                  <em>{row.bankrupt ? '破产' : `$${row.worth}`}</em>
                </li>
              ))}
            </ol>
            <button type="button" className="btn-go" onClick={startNew}>再来一局</button>
          </article>
        </div>
      )}

      {ask && (
        <div className="overlay">
          <article className="result ask">
            <h2>{ask === 'new' ? '开始新游戏？' : '结束这一局？'}</h2>
            <p>{ask === 'new' ? '当前进度会被覆盖。' : '将按现在的现金、地产和建筑排出名次。'}</p>
            <div className="row-actions center-row">
              <button type="button" className="btn-go" onClick={() => (ask === 'new' ? startNew() : (setAsk(null), dispatch({ type: 'END_GAME' })))}>确定</button>
              <button type="button" onClick={() => setAsk(null)}>取消</button>
            </div>
          </article>
        </div>
      )}
    </div>
  )
}

function BuildShortcuts({ state, dispatch }) {
  const spots = []
  for (let id = 0; id < 40; id += 1) {
    if (canBuild(state, 0, id)) spots.push(id)
  }
  if (spots.length === 0) return null
  return (
    <div className="build-shortcuts">
      {spots.map((id) => (
        <button key={id} type="button" onClick={() => dispatch({ type: 'BUILD', tileId: id })}>
          {TILES[id].short}{state.own[id].houses === 4 ? '升旅馆' : '建房'} ${houseCost(TILES[id])}
        </button>
      ))}
    </div>
  )
}

function Stage({ state, humanTurn, percent, bidText, setBidText, cheat, dispatch }) {
  if (state.phase === 'offer') return <p className="hint">有人向你提议交易</p>
  if (state.phase === 'moving') return <p className="hint">棋子移动中</p>
  if (state.phase === 'gameover') return null

  if (state.phase === 'roll' && humanTurn) {
    return (
      <div className="stage">
        <BuildShortcuts state={state} dispatch={dispatch} />
        <button type="button" className="btn-go" onClick={() => dispatch({ type: 'ROLL' })}>掷骰子</button>
        <p className="hint">也可以按空格键</p>
      </div>
    )
  }

  if (state.phase === 'jail' && humanTurn) {
    const player = state.players[0]
    return (
      <div className="stage">
        <p className="hint">你在监狱里（已失败 {player.jailTurns} 次）</p>
        <BuildShortcuts state={state} dispatch={dispatch} />
        <button type="button" className="btn-go" onClick={() => dispatch({ type: 'JAIL_ROLL' })}>{player.jailTurns >= 2 ? '第三次，掷骰离狱' : '尝试掷出双骰'}</button>
        <div className="row-actions center-row">
          <button type="button" onClick={() => dispatch({ type: 'JAIL_PAY' })}>支付 $50</button>
          <button type="button" disabled={player.jailCards.length === 0} onClick={() => dispatch({ type: 'JAIL_CARD' })}>使用出狱卡</button>
        </div>
      </div>
    )
  }

  if (state.phase === 'buy' && humanTurn) {
    const tile = TILES[state.buyTile]
    const afford = state.players[0].money >= tile.price
    const short = tile.price - state.players[0].money
    return (
      <div className="stage">
        <p className="hint">{tile.name} · ${tile.price}</p>
        {!afford && <p className="hint">还差 ${short}。可以在右侧卖掉房屋或抵押已有地产，凑够再买。</p>}
        <button type="button" className="btn-go" disabled={!afford} onClick={() => dispatch({ type: 'BUY' })}>{afford ? `购买 $${tile.price}` : '现金不足'}</button>
        <button type="button" onClick={() => dispatch({ type: 'DECLINE' })}>不买，开始拍卖</button>
      </div>
    )
  }

  if (state.phase === 'manage' && humanTurn) {
    return (
      <div className="stage">
        <p className="hint">{state.doublesCount > 0 ? '你掷出了双骰，结束后还能再动一次' : '右侧可以建房、抵押或交易'}</p>
        <BuildShortcuts state={state} dispatch={dispatch} />
        <button type="button" className="btn-go" onClick={() => dispatch({ type: 'END_TURN' })}>结束回合</button>
      </div>
    )
  }

  if (state.phase === 'tax' && humanTurn) {
    return (
      <div className="stage">
        <p className="hint">所得税，二选一</p>
        <div className="row-actions center-row">
          <button type="button" className="btn-go" onClick={() => dispatch({ type: 'TAX', mode: 'fixed' })}>支付 $200</button>
          <button type="button" onClick={() => dispatch({ type: 'TAX', mode: 'percent' })}>支付 10%（${percent}）</button>
          {cheat && <button type="button" onClick={() => dispatch({ type: 'TAX', mode: 'refuse' })}>这笔税不付</button>}
        </div>
      </div>
    )
  }

  if (state.phase === 'auction' && state.auction) {
    const auction = state.auction
    const tile = TILES[auction.tileId]
    const bidder = state.players[auction.turn]
    const mine = auction.turn === 0
    const raise = (extra) => dispatch({ type: 'AUCTION_BID', amount: auction.bid + extra })
    const custom = Math.floor(Number(bidText) || 0)
    return (
      <div className="stage">
        <p className="hint">拍卖 {tile.name}</p>
        <p className="latest">{auction.leader == null ? '还没有人出价' : `${state.players[auction.leader].name} 出价 $${auction.bid}`}</p>
        <p className="hint">{mine ? '轮到你出价' : `等待 ${bidder.name}`}</p>
        {mine && (
          <>
            <div className="row-actions center-row">
              <button type="button" disabled={state.players[0].money < auction.bid + 10} onClick={() => raise(10)}>+ $10</button>
              <button type="button" disabled={state.players[0].money < auction.bid + 50} onClick={() => raise(50)}>+ $50</button>
              <button type="button" onClick={() => dispatch({ type: 'AUCTION_PASS' })}>放弃</button>
            </div>
            <div className="row-actions center-row">
              <input className="money-input" type="number" min={auction.bid + 1} value={bidText} onChange={(event) => setBidText(event.target.value)} placeholder="自定义出价" />
              <button type="button" disabled={custom <= auction.bid || custom > state.players[0].money} onClick={() => dispatch({ type: 'AUCTION_BID', amount: custom })}>出价</button>
            </div>
          </>
        )}
      </div>
    )
  }

  if (state.phase === 'debt' && state.debt) {
    const debtor = state.players[state.debt.debtor]
    if (state.debt.debtor !== 0) return <p className="hint">{debtor.name} 正在筹集 ${state.debt.amount}</p>
    const hotel = stuckHotelId(state, 0)
    return (
      <div className="stage">
        <p className="hint">{debtor.money >= state.debt.amount ? `要付 $${state.debt.amount}` : `你还差 $${state.debt.amount - debtor.money}`}，原因：{state.debt.reason}</p>
        {debtor.money >= state.debt.amount && <button type="button" className="btn-go" onClick={() => dispatch({ type: 'RESOLVE_DEBT' })}>支付 ${state.debt.amount}</button>}
        {cheat && <button type="button" className="btn-go" onClick={() => dispatch({ type: 'REFUSE_PAY' })}>这笔不付</button>}
        {hotel != null && <button type="button" onClick={() => dispatch({ type: 'FORCE_HOTEL', tileId: hotel })}>银行房屋不足，折价卖掉旅馆</button>}
        {cheat ? (
          <p className="hint">开挂已打开，这笔可以不付。</p>
        ) : !canSettleDebt(state, 0, state.debt.amount) ? (
          <p className="hint">就算卖光房子、抵押全部地产，也付不起这笔钱。</p>
        ) : (
          <p className="hint">在右侧卖掉房屋或抵押地产。点格子可以操作。</p>
        )}
      </div>
    )
  }

  if (!humanTurn && state.phase !== 'card') return <p className="hint">{pausedLabel(state)}</p>
  return null
}

function rentDebtTile(state) {
  const reason = state.debt?.reason || ''
  if (!reason.endsWith('租金')) return null
  return TILES.find((tile) => tile.name === reason.slice(0, -2)) || null
}

function pausedLabel(state) {
  if (state.phase === 'buy') return `${state.players[state.current].name} 正在考虑要不要买`
  if (state.phase === 'tax') return `${state.players[state.current].name} 正在算税`
  if (state.phase === 'jail') return `${state.players[state.current].name} 在监狱里`
  return '请看棋盘'
}
