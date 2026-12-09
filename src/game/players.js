const base = import.meta.env?.BASE_URL || '/'

export const PLAYER_META = [
  { name: '你', avatar: `${base}avatars/you.jpg`, color: '#d7263d', ink: '#fff' },
  { name: '达达利亚', avatar: `${base}avatars/tartaglia.jpg`, color: '#1f6feb', ink: '#fff' },
  { name: '阿蕾奇诺', avatar: `${base}avatars/arlecchino.jpg`, color: '#1b9e4b', ink: '#fff' },
  { name: '派蒙', avatar: `${base}avatars/paimon.jpg`, color: '#e6a100', ink: '#3a2a00' },
]
