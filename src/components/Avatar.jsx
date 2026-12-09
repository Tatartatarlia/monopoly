import { PLAYER_META } from '../game/players.js'

export default function Avatar({ index, size = 40 }) {
  const player = PLAYER_META[index]
  return (
    <img
      className="avatar"
      src={player.avatar}
      alt=""
      width={size}
      height={size}
      decoding="async"
      draggable="false"
    />
  )
}
