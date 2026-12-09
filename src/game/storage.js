import { PLAYER_META } from './players.js'

const KEY = 'monopoly.four-player.v1'

function applyRoster(state) {
  state.players.forEach((player, index) => {
    const meta = PLAYER_META[index]
    player.name = meta.name
    player.color = meta.color
    player.ink = meta.ink
    player.isHuman = index === 0
  })
  return state
}

export function loadGame() {
  try {
    const raw = localStorage.getItem(KEY)
    if (!raw) return null
    const state = JSON.parse(raw)
    if (!state || state.version !== 1) return null
    if (!Array.isArray(state.players) || state.players.length !== 4) return null
    if (!Array.isArray(state.own) || state.own.length !== 40) return null
    if (typeof state.phase !== 'string') return null
    return applyRoster(state)
  } catch {
    return null
  }
}

export function saveGame(state) {
  try {
    localStorage.setItem(KEY, JSON.stringify(state))
  } catch {
    // Ignore quota and private-mode failures; the in-memory game still runs.
  }
}

export function clearGame() {
  try {
    localStorage.removeItem(KEY)
  } catch {
    // Ignore.
  }
}
