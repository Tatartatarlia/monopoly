function prop(short, name, group, price, rent) {
  return { type: 'property', short, name, group, price, rent }
}

function rail(short, name) {
  return { type: 'rail', short, name, group: 'rail', price: 200 }
}

function util(short, name) {
  return { type: 'util', short, name, group: 'util', price: 150 }
}

const RAW = [
  { type: 'go', short: '起点', name: '起点' },
  prop('地中海', '地中海大道', 'brown', 60, [2, 10, 30, 90, 160, 250]),
  { type: 'chest', short: '公益', name: '公益金' },
  prop('波罗的海', '波罗的海大道', 'brown', 60, [4, 20, 60, 180, 320, 450]),
  { type: 'tax', short: '所得税', name: '所得税' },
  rail('雷丁', '雷丁铁路'),
  prop('东方大道', '东方大道', 'lightblue', 100, [6, 30, 90, 270, 400, 550]),
  { type: 'chance', short: '机会', name: '机会' },
  prop('佛蒙特', '佛蒙特大道', 'lightblue', 100, [6, 30, 90, 270, 400, 550]),
  prop('康涅狄格', '康涅狄格大道', 'lightblue', 120, [8, 40, 100, 300, 450, 600]),
  { type: 'jail', short: '监狱', name: '监狱 / 探监' },
  prop('圣查尔斯', '圣查尔斯广场', 'pink', 140, [10, 50, 150, 450, 625, 750]),
  util('电力', '电力公司'),
  prop('州大道', '州大道', 'pink', 140, [10, 50, 150, 450, 625, 750]),
  prop('弗吉尼亚', '弗吉尼亚大道', 'pink', 160, [12, 60, 180, 500, 700, 900]),
  rail('宾铁', '宾夕法尼亚铁路'),
  prop('圣詹姆斯', '圣詹姆斯广场', 'orange', 180, [14, 70, 200, 550, 750, 950]),
  { type: 'chest', short: '公益', name: '公益金' },
  prop('田纳西', '田纳西大道', 'orange', 180, [14, 70, 200, 550, 750, 950]),
  prop('纽约大道', '纽约大道', 'orange', 200, [16, 80, 220, 600, 800, 1000]),
  { type: 'parking', short: '停车', name: '免费停车' },
  prop('肯塔基', '肯塔基大道', 'red', 220, [18, 90, 250, 700, 875, 1050]),
  { type: 'chance', short: '机会', name: '机会' },
  prop('印第安纳', '印第安纳大道', 'red', 220, [18, 90, 250, 700, 875, 1050]),
  prop('伊利诺伊', '伊利诺伊大道', 'red', 240, [20, 100, 300, 750, 925, 1100]),
  rail('B&O', 'B&O 铁路'),
  prop('大西洋', '大西洋大道', 'yellow', 260, [22, 110, 330, 800, 975, 1150]),
  prop('文特诺', '文特诺大道', 'yellow', 260, [22, 110, 330, 800, 975, 1150]),
  util('自来水', '自来水公司'),
  prop('马文花园', '马文花园', 'yellow', 280, [24, 120, 360, 850, 1025, 1200]),
  { type: 'gotojail', short: '入狱', name: '进监狱' },
  prop('太平洋', '太平洋大道', 'green', 300, [26, 130, 390, 900, 1100, 1275]),
  prop('北卡州', '北卡罗来纳大道', 'green', 300, [26, 130, 390, 900, 1100, 1275]),
  { type: 'chest', short: '公益', name: '公益金' },
  prop('宾州大道', '宾夕法尼亚大道', 'green', 320, [28, 150, 450, 1000, 1200, 1400]),
  rail('短线', '短线铁路'),
  { type: 'chance', short: '机会', name: '机会' },
  prop('公园广场', '公园广场', 'blue', 350, [35, 175, 500, 1100, 1300, 1500]),
  { type: 'luxury', short: '奢侈税', name: '奢侈税' },
  prop('董事会', '董事会步道', 'blue', 400, [50, 200, 600, 1400, 1700, 2000]),
]

export const TILES = RAW.map((tile, id) => ({ ...tile, id }))

export const GROUPS = {
  brown: [1, 3],
  lightblue: [6, 8, 9],
  pink: [11, 13, 14],
  orange: [16, 18, 19],
  red: [21, 23, 24],
  yellow: [26, 27, 29],
  green: [31, 32, 34],
  blue: [37, 39],
  rail: [5, 15, 25, 35],
  util: [12, 28],
}

export const GROUP_META = {
  brown: { color: '#8d4b2b', label: '棕色' },
  lightblue: { color: '#7ec8e3', label: '浅蓝' },
  pink: { color: '#e56ba8', label: '粉色' },
  orange: { color: '#f18c28', label: '橙色' },
  red: { color: '#e23b3b', label: '红色' },
  yellow: { color: '#e2b400', label: '黄色' },
  green: { color: '#2ea15a', label: '绿色' },
  blue: { color: '#2267c7', label: '深蓝' },
  rail: { color: '#2b2b2b', label: '铁路' },
  util: { color: '#6d7d8b', label: '公用' },
}

export const HOUSE_COST = {
  brown: 50,
  lightblue: 50,
  pink: 100,
  orange: 100,
  red: 150,
  yellow: 150,
  green: 200,
  blue: 200,
}

export const CHANCE = [
  { id: 'c1', type: 'move', target: 0, text: '前进到起点，领取 $200。' },
  { id: 'c2', type: 'move', target: 24, text: '前进到伊利诺伊大道。' },
  { id: 'c3', type: 'move', target: 11, text: '前进到圣查尔斯广场。若经过起点，领取 $200。' },
  { id: 'c4', type: 'nearest', kind: 'util', special: 'util10', text: '前进到最近的公用事业。若已有主人，再掷一次骰，支付 10 倍点数。' },
  { id: 'c5', type: 'nearest', kind: 'rail', special: 'rail2', text: '前进到最近的铁路。若已有主人，租金加倍。' },
  { id: 'c6', type: 'nearest', kind: 'rail', special: 'rail2', text: '前进到最近的铁路。若已有主人，租金加倍。' },
  { id: 'c7', type: 'money', amount: 50, text: '银行发放股息，你获得 $50。' },
  { id: 'c8', type: 'jailcard', text: '免费出狱卡。可保留到需要时使用。' },
  { id: 'c9', type: 'back', steps: 3, text: '后退三步。' },
  { id: 'c10', type: 'jail', text: '直接进监狱。不能经过起点，也不能领取 $200。' },
  { id: 'c11', type: 'repairs', house: 25, hotel: 100, text: '房屋维修：每栋房屋 $25，每座旅馆 $100。' },
  { id: 'c12', type: 'money', amount: -15, text: '缴纳贫民税 $15。' },
  { id: 'c13', type: 'move', target: 5, text: '前往雷丁铁路。若经过起点，领取 $200。' },
  { id: 'c14', type: 'move', target: 39, text: '前进到董事会步道。' },
  { id: 'c15', type: 'payEach', amount: 50, text: '你当选董事长，向每位其他玩家支付 $50。' },
  { id: 'c16', type: 'money', amount: 150, text: '建筑贷款到期，领取 $150。' },
]

export const CHEST = [
  { id: 'f1', type: 'move', target: 0, text: '前进到起点，领取 $200。' },
  { id: 'f2', type: 'money', amount: 200, text: '银行计算错误，你收取 $200。' },
  { id: 'f3', type: 'money', amount: -50, text: '支付医生费 $50。' },
  { id: 'f4', type: 'money', amount: 50, text: '出售股票，获得 $50。' },
  { id: 'f5', type: 'jailcard', text: '免费出狱卡。可保留到需要时使用。' },
  { id: 'f6', type: 'jail', text: '直接进监狱。不能经过起点，也不能领取 $200。' },
  { id: 'f7', type: 'money', amount: 100, text: '假期基金到期，领取 $100。' },
  { id: 'f8', type: 'money', amount: 20, text: '所得税退税，领取 $20。' },
  { id: 'f9', type: 'collectEach', amount: 10, text: '今天是你的生日，每位玩家给你 $10。' },
  { id: 'f10', type: 'money', amount: 100, text: '人寿保险到期，领取 $100。' },
  { id: 'f11', type: 'money', amount: -100, text: '支付住院费 $100。' },
  { id: 'f12', type: 'money', amount: -50, text: '支付学费 $50。' },
  { id: 'f13', type: 'money', amount: 25, text: '咨询费收入 $25。' },
  { id: 'f14', type: 'repairs', house: 40, hotel: 115, text: '街道维修：每栋房屋 $40，每座旅馆 $115。' },
  { id: 'f15', type: 'money', amount: 10, text: '选美比赛获得亚军，领取 $10。' },
  { id: 'f16', type: 'money', amount: 100, text: '继承遗产 $100。' },
]

const CARD_MAP = new Map([...CHANCE, ...CHEST].map((card) => [card.id, card]))

export function cardById(id) {
  return CARD_MAP.get(id) || null
}

export function tileColor(tile) {
  if (tile.group && GROUP_META[tile.group]) return GROUP_META[tile.group].color
  if (tile.type === 'chance') return '#ef8b2c'
  if (tile.type === 'chest') return '#3d8fd1'
  if (tile.type === 'tax' || tile.type === 'luxury') return '#8d6e63'
  if (tile.type === 'go') return '#d7263d'
  if (tile.type === 'gotojail') return '#5c3317'
  return '#c4b49a'
}

export function houseCost(tile) {
  return HOUSE_COST[tile.group] || 0
}

export function mortgageValue(tile) {
  return Math.floor((tile.price || 0) / 2)
}

export function unmortgageCost(tile) {
  return Math.ceil(mortgageValue(tile) * 1.1)
}
