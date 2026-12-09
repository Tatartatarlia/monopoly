import Avatar from './Avatar.jsx'
import { TILES, tileColor } from '../game/data.js'

function gridOf(index) {
  if (index === 0) return { gridColumn: 11, gridRow: 11 }
  if (index < 10) return { gridColumn: 11 - index, gridRow: 11 }
  if (index === 10) return { gridColumn: 1, gridRow: 11 }
  if (index < 20) return { gridColumn: 1, gridRow: 21 - index }
  if (index === 20) return { gridColumn: 1, gridRow: 1 }
  if (index < 30) return { gridColumn: index - 19, gridRow: 1 }
  if (index === 30) return { gridColumn: 11, gridRow: 1 }
  return { gridColumn: 11, gridRow: index - 29 }
}

function edgeOf(index) {
  if (index <= 10) return 'bottom'
  if (index < 20) return 'left'
  if (index <= 30) return 'top'
  return 'right'
}

function Buildings({ houses }) {
  if (!houses) return null
  if (houses === 5) return <i className="hotel">旅</i>
  return Array.from({ length: houses }, (_, index) => <i key={index} className="house" />)
}

export default function Board({ state, ghost, selected, onSelect, children }) {
  const positions = Array.from({ length: 40 }, () => [])
  state.players.forEach((player, index) => {
    if (player.bankrupt) return
    const pos = ghost && ghost.player === index ? ghost.pos : player.position
    positions[pos].push(index)
  })
  const currentPos = ghost && ghost.player === state.current
    ? ghost.pos
    : state.players[state.current].position
  const focusId = state.phase === 'buy' ? state.buyTile : state.phase === 'auction' ? state.auction?.tileId : null

  return (
    <div className="board-wrap">
      <div className="board">
        {TILES.map((tile) => {
          const own = state.own[tile.id]
          const owner = own.owner == null ? null : state.players[own.owner]
          const hot = selected === tile.id || focusId === tile.id
          return (
            <button
              key={tile.id}
              type="button"
              className={`tile edge-${edgeOf(tile.id)} ${hot ? 'hot' : ''} ${currentPos === tile.id ? 'here' : ''} ${own.mortgaged ? 'mortgaged' : ''} ${tile.id % 10 === 0 ? 'corner' : ''}`}
              style={gridOf(tile.id)}
              title={tile.name}
              onClick={() => onSelect(tile.id)}
            >
              <span className="bar" style={{ background: tileColor(tile) }}>
                <Buildings houses={own.houses} />
              </span>
              <span className="t-name">{tile.short}</span>
              {tile.price ? <span className="t-price">${tile.price}</span> : null}
              {owner ? <span className="owner-flag" style={{ background: owner.color }} /> : null}
              {own.mortgaged ? <span className="mort-tag">抵押</span> : null}
              <span className="tokens">
                {positions[tile.id].map((index) => {
                  const player = state.players[index]
                  return (
                    <span
                      key={index}
                      className={`token ${index === state.current ? 'current' : ''}`}
                      style={{ boxShadow: `0 0 0 2px ${player.color}` }}
                      title={player.name}
                    >
                      <Avatar index={index} size={32} />
                    </span>
                  )
                })}
              </span>
            </button>
          )
        })}
        <div className="center">{children}</div>
      </div>
    </div>
  )
}
