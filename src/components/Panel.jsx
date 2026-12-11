import { useEffect, useState } from 'react'
import Avatar from './Avatar.jsx'
import { GROUPS, GROUP_META, TILES, houseCost, mortgageValue, unmortgageCost } from '../game/data.js'
import { pickBuildRound, reviewTrade } from '../game/ai.js'
import {
  calcRent,
  canBuild,
  canMortgage,
  canSell,
  canUnmortgage,
  evenSellIds,
  groupHasBuildings,
  monopolyReady,
  netWorth,
  tradableProps,
} from '../game/rules.js'

const RENT_LABELS = ['空地', '一屋', '二屋', '三屋', '四屋', '旅馆']
const COLOR_GROUPS = ['brown', 'lightblue', 'pink', 'orange', 'red', 'yellow', 'green', 'blue']

function houseText(count) {
  if (count >= 5) return '旅馆'
  if (count === 0) return '空地'
  return `${count} 栋`
}

function moneyInput(value, onChange, max) {
  return (
    <input
      className="money-input"
      type="number"
      min="0"
      max={max}
      value={value}
      onChange={(event) => onChange(Math.max(0, Math.floor(Number(event.target.value) || 0)))}
    />
  )
}

export default function Panel({ state, selected, dispatch, logRef, cheat, autoDecline, setAutoDecline }) {
  const [to, setTo] = useState(1)
  const [give, setGive] = useState([])
  const [take, setTake] = useState([])
  const [giveMoney, setGiveMoney] = useState(0)
  const [takeMoney, setTakeMoney] = useState(0)
  const [giveCard, setGiveCard] = useState(false)
  const [takeCard, setTakeCard] = useState(false)

  useEffect(() => {
    if (state.players[to]?.bankrupt) {
      const next = state.players.findIndex((player, index) => index !== 0 && !player.bankrupt)
      if (next > 0) setTo(next)
    }
  }, [state, to])

  const tile = selected == null ? null : TILES[selected]
  const own = tile ? state.own[tile.id] : null
  const me = state.players[0]
  const myTurn = state.current === 0 && ['roll', 'manage', 'jail'].includes(state.phase) && !me.bankrupt
  const raising = state.phase === 'debt' && state.debt?.debtor === 0
  const buying = state.phase === 'buy' && state.current === 0 && !me.bankrupt
  const canActOnTile = myTurn || raising || buying
  const buildRound = myTurn ? pickBuildRound(state, 0) : null
  const tradeOpen = (myTurn || raising) && state.players.some((player, index) => index !== 0 && !player.bankrupt)

  function toggle(list, setList, id) {
    setList(list.includes(id) ? list.filter((item) => item !== id) : list.concat(id))
  }

  function submitTrade() {
    dispatch({
      type: 'TRADE',
      trade: {
        to,
        giveMoney,
        takeMoney,
        giveProps: give,
        takeProps: take,
        giveCards: giveCard,
        takeCards: takeCard,
      },
    })
    setGive([])
    setTake([])
    setGiveMoney(0)
    setTakeMoney(0)
    setGiveCard(false)
    setTakeCard(false)
  }

  const myProps = tradableProps(state, 0)
  const theirProps = tradableProps(state, to)

  return (
    <aside className="side">
      <section className="players">
        {state.players.map((player, index) => {
          const owned = state.own.map((item, id) => (item.owner === index ? id : -1)).filter((id) => id >= 0)
          return (
            <article key={index} className={`player ${state.current === index ? 'active' : ''} ${player.bankrupt ? 'out' : ''} ${index === 0 ? 'human' : ''}`}>
              <header>
                <span className="token portrait" style={{ boxShadow: `0 0 0 2px ${player.color}` }}>
                  <Avatar index={index} size={42} />
                </span>
                <div>
                  <strong>{player.name}</strong>
                  <span>{player.bankrupt ? '已出局' : player.inJail ? `监狱 ${player.jailTurns}/3` : TILES[player.position].short}</span>
                </div>
                <b>${player.bankrupt ? 0 : player.money}</b>
              </header>
              <p className="worth">总资产 ${player.bankrupt ? 0 : netWorth(state, index)} · 地产 {owned.length}
                {player.jailCards.length ? ` · 出狱卡 ${player.jailCards.length}` : ''}
              </p>
              <div className="owned-dots">
                {owned.map((id) => (
                  <i key={id} title={TILES[id].name} style={{ background: state.own[id].mortgaged ? '#bbb' : player.color }} />
                ))}
              </div>
            </article>
          )
        })}
      </section>

      <section className="builds">
        <h2>建房</h2>
        <BuildBoard state={state} myTurn={myTurn} canAct={canActOnTile} cheat={cheat} dispatch={dispatch} />
      </section>

      <section className="detail">
        <h2>格子</h2>
        {!tile && <p className="muted">点击棋盘上的格子，查看租金、买卖和抵押。</p>}
        {tile && (
          <>
            <h3>{tile.name}</h3>
            {tile.price ? <p>标价 ${tile.price}{tile.group ? ` · 抵押可得 $${mortgageValue(tile)}` : ''}</p> : <p>{tile.name}</p>}
            {own?.owner != null && (
              <p>主人：{state.players[own.owner].name}{own.mortgaged ? '（已抵押）' : ''}{own.houses ? ` · ${own.houses === 5 ? '旅馆' : `${own.houses} 栋房屋`}` : ''}</p>
            )}
            {tile.rent && (
              <ul className="rent-list">
                {RENT_LABELS.map((label, index) => {
                  const monopoly = own?.owner != null && monopolyReady(state, own.owner, tile.group)
                  const amount = index === 0 && monopoly ? tile.rent[0] * 2 : tile.rent[index]
                  return <li key={label} className={own && own.houses === index ? 'on' : ''}>{label} ${amount}{index === 0 && monopoly ? ' · 垄断' : ''}</li>
                })}
              </ul>
            )}
            {tile.type === 'rail' && <p className="muted">拥有 1/2/3/4 条未抵押铁路时，租金 $25 / $50 / $100 / $200。</p>}
            {tile.type === 'util' && <p className="muted">拥有 1 家按骰点 4 倍收租，两家都未抵押则按 10 倍。</p>}
            {own && own.owner != null && own.owner !== state.current && !own.mortgaged && (tile.type === 'property' || tile.type === 'rail') && (
              <p>当前租金 ${calcRent(state, tile.id, null)}</p>
            )}
            <div className="row-actions">
              {myTurn && own?.owner === 0 && canBuild(state, 0, tile.id) && (
                <button type="button" onClick={() => dispatch({ type: 'BUILD', tileId: tile.id })}>建造 ${houseCost(tile)}</button>
              )}
              {canActOnTile && own && canSell(state, 0, tile.id) && (
                <button type="button" onClick={() => dispatch({ type: 'SELL', tileId: tile.id })}>
                  {sellLabel(state, tile.id)}
                </button>
              )}
              {canActOnTile && own && canMortgage(state, raising ? 0 : state.current, tile.id) && (
                <button type="button" onClick={() => dispatch({ type: 'MORTGAGE', tileId: tile.id })}>抵押 +${mortgageValue(tile)}</button>
              )}
              {myTurn && own && canUnmortgage(state, 0, tile.id) && (
                <button type="button" onClick={() => dispatch({ type: 'UNMORTGAGE', tileId: tile.id })}>赎回 ${unmortgageCost(tile)}</button>
              )}
              {cheat && own?.owner > 0 && own.houses > 0 && (
                <button type="button" onClick={() => dispatch({ type: 'DEMOLISH', tileId: tile.id })}>拆掉房屋</button>
              )}
            </div>
            {canActOnTile && own?.owner === 0 && own.houses > 0 && <p className="muted">这块地上还有房子，卖掉后才能抵押。</p>}
            {(myTurn || raising) && own?.owner === 0 && groupHasBuildings(state, tile.id) && <p className="muted">同色组还有建筑时不能交易。同色都是同一级时，出售会整组降一级，下次还能一起升级。</p>}
            {buildRound && (
              <button type="button" className="wide" onClick={() => dispatch({ type: 'BUILD_ROUND' })}>
                按推荐：{GROUP_META[buildRound.group].label}各建到{buildRound.level === 4 ? '旅馆' : ` ${buildRound.level + 1} 栋`}
              </button>
            )}
          </>
        )}
      </section>

      <section className="trade">
        <h2>交易</h2>
        <label className="check auto-decline">
          <input type="checkbox" checked={autoDecline} onChange={(event) => setAutoDecline(event.target.checked)} />
          自动拒绝电脑向你发起的交易
        </label>
        {!tradeOpen && <p className="muted">轮到你行动，或你需要筹钱时，可以提议交易。电脑只差一块地就能凑齐同色时，也会来找你。{autoDecline ? '自动拒绝已打开，这些提议不会弹窗。' : '弹窗里可以拒绝。'}同色组上有房子时要先卖掉，才能把地产拿出来换。</p>}
        {tradeOpen && (
          <>
            <label className="field">
              对象
              <select value={to} onChange={(event) => { setTo(Number(event.target.value)); setTake([]) }}>
                {state.players.map((player, index) => (
                  index !== 0 && !player.bankrupt ? <option key={player.name} value={index}>{player.name}（${player.money}）</option> : null
                ))}
              </select>
            </label>
            <div className="trade-cols">
              <div>
                <h3>我给出</h3>
                {moneyInput(giveMoney, setGiveMoney, me.money)}
                {myProps.map((id) => (
                  <label key={id} className="check"><input type="checkbox" checked={give.includes(id)} onChange={() => toggle(give, setGive, id)} />{TILES[id].short}{state.own[id].mortgaged ? '·押' : ''}</label>
                ))}
                {me.jailCards.length > 0 && (
                  <label className="check"><input type="checkbox" checked={giveCard} onChange={() => setGiveCard(!giveCard)} />出狱卡</label>
                )}
              </div>
              <div>
                <h3>我想要</h3>
                {moneyInput(takeMoney, setTakeMoney, state.players[to].money)}
                {theirProps.map((id) => (
                  <label key={id} className="check"><input type="checkbox" checked={take.includes(id)} onChange={() => toggle(take, setTake, id)} />{TILES[id].short}{state.own[id].mortgaged ? '·押' : ''}</label>
                ))}
                {state.players[to].jailCards.length > 0 && (
                  <label className="check"><input type="checkbox" checked={takeCard} onChange={() => setTakeCard(!takeCard)} />出狱卡</label>
                )}
              </div>
            </div>
            <button type="button" className="wide" onClick={submitTrade}>提出交易</button>
            <TradeHint
              state={state}
              to={to}
              giveMoney={giveMoney}
              takeMoney={takeMoney}
              give={give}
              take={take}
              giveCard={giveCard}
              takeCard={takeCard}
            />
          </>
        )}
      </section>

      <section>
        <h2>记录</h2>
        <ol className="log" ref={logRef}>
          {state.log.map((entry, index) => <li key={`${entry.t}-${index}`}>{entry.message}</li>)}
        </ol>
      </section>

      <details className="rules">
        <summary>规则摘要</summary>
        <ul>
          <li>顺时针前进。经过或停在起点领取 $200。</li>
          <li>双骰可以再动一次；连续三次双骰直接进监狱。</li>
          <li>无主地产可按标价购买。现金不够时，可以先卖房或抵押已有地产再买。不买就拍卖。</li>
          <li>凑齐同色且都未抵押时，空地租金翻倍。建房要均匀，四栋房屋再升旅馆。同色都在同一级时，出售会整组降一级。电脑凑齐后会盖房，并留下大约 $160。</li>
          <li>电脑只差一块同色地时会主动提议交易。向你提议时可以拒绝，也可以在交易栏设成自动拒绝。</li>
          <li>铁路按拥有数量收 $25/$50/$100/$200。公用事业按骰点 4 倍或 10 倍。</li>
          <li>抵押获得半价，赎回再付 10% 利息。抵押后不收租，也不能在该组建房。电脑现金够时会赎回，优先赎回能凑齐同色的那张。</li>
          <li>所得税可选 $200，或总资产的 10%。奢侈税 $100。</li>
          <li>监狱可付 $50、使用出狱卡，或尝试掷出双骰。第三次仍失败必须付 $50 后移动。</li>
          <li>付不起时可以卖房、抵押。就算还没动手，只要卖光房子并抵押全部地产后仍不够，会弹出破产确认，也可以打开开挂免掉这笔。电脑破产则资产交给债权人，游戏继续。</li>
          <li>只剩一人，或你主动结束时，按现金、地产和建筑结算排名。</li>
        </ul>
      </details>
    </aside>
  )
}

function TradeHint({ state, to, giveMoney, takeMoney, give, take, giveCard, takeCard }) {
  const empty = give.length + take.length + giveMoney + takeMoney + (giveCard ? 1 : 0) + (takeCard ? 1 : 0) === 0
  if (empty) {
    return <p className="muted">按标价用现金买对方的空地，对方会答应。若这张牌能让你凑齐同色，或会拆掉对方已经凑齐的同色，就要加价。同色组里有房子时不能交易。</p>
  }
  const verdict = reviewTrade(state, {
    from: 0,
    to,
    giveMoney,
    takeMoney,
    giveProps: give,
    takeProps: take,
    giveCards: giveCard ? 1 : 0,
    takeCards: takeCard ? 1 : 0,
  })
  return <p className={verdict.ok ? 'trade-ok' : 'trade-no'}>{verdict.reason}</p>
}

function lotStatus(state, id) {
  const own = state.own[id]
  const bits = [TILES[id].short]
  if (own.owner == null) bits.push('未拥有')
  else if (own.owner === 0) bits.push(houseText(own.houses))
  else bits.push(`现主人 ${state.players[own.owner].name}`, houseText(own.houses))
  if (own.mortgaged) bits.push('已抵押')
  return bits.join(' · ')
}

function sellLabel(state, tileId) {
  const ids = evenSellIds(state, 0, tileId)
  const refund = ids.reduce((sum, id) => sum + Math.floor(houseCost(TILES[id]) / 2), 0)
  return ids.length > 1 ? `整组降一级 +$${refund}` : `出售 +$${refund}`
}

function BuildBoard({ state, myTurn, canAct, cheat, dispatch }) {
  const rows = COLOR_GROUPS.map((group) => {
    const ids = GROUPS[group]
    const owned = ids.filter((id) => state.own[id].owner === 0).length
    const held = ids.some((id) => state.own[id].owner != null)
    return {
      group,
      ids,
      owned,
      held,
      ready: monopolyReady(state, 0, group),
      cost: houseCost(TILES[ids[0]]),
      sellLead: ids.find((id) => canSell(state, 0, id)),
    }
  }).filter((row) => row.held)
  const anyBuild = rows.some((row) => row.ids.some((id) => canBuild(state, 0, id)))

  if (rows.length === 0) {
    return <p className="muted">还没有人买到街道。某种颜色只要有人买过一块，这里就会显示整组。</p>
  }
  return (
    <div className="build-list">
      {rows.map((row) => (
        <div key={row.group} className="build-group">
          <p className="build-title">
            <i className="swatch" style={{ background: GROUP_META[row.group].color }} />
            {GROUP_META[row.group].label}
            {row.ready ? ` · 每栋 $${row.cost}` : ` · 你拥有 ${row.owned}/${row.ids.length}`}
          </p>
          {canAct && row.sellLead != null && evenSellIds(state, 0, row.sellLead).length > 1 && (
            <button type="button" onClick={() => dispatch({ type: 'SELL', tileId: row.sellLead })}>
              {sellLabel(state, row.sellLead)}
            </button>
          )}
          {row.ids.map((id) => {
            const own = state.own[id]
            const tile = TILES[id]
            return (
              <div key={id} className="build-spot">
                <span>{lotStatus(state, id)}</span>
                <span className="build-actions">
                  {myTurn && canBuild(state, 0, id) && (
                    <button type="button" onClick={() => dispatch({ type: 'BUILD', tileId: id })}>
                      {own.houses === 4 ? '升旅馆' : '建房'} ${row.cost}
                    </button>
                  )}
                  {canAct && canSell(state, 0, id) && evenSellIds(state, 0, id).length === 1 && (
                    <button type="button" onClick={() => dispatch({ type: 'SELL', tileId: id })}>
                      {sellLabel(state, id)}
                    </button>
                  )}
                  {canAct && canMortgage(state, 0, id) && (
                    <button type="button" onClick={() => dispatch({ type: 'MORTGAGE', tileId: id })}>
                      抵押 +${mortgageValue(tile)}
                    </button>
                  )}
                  {cheat && own.owner > 0 && own.houses > 0 && (
                    <button type="button" onClick={() => dispatch({ type: 'DEMOLISH', tileId: id })}>拆掉</button>
                  )}
                </span>
              </div>
            )
          })}
        </div>
      ))}
      {myTurn && !anyBuild && rows.some((row) => row.ready) && (
        <p className="muted">同色已经凑齐。现金够支付造价，且这一组都没抵押时，就能盖下一栋。</p>
      )}
    </div>
  )
}
