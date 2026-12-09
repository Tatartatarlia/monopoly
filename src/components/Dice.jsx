const PIPS = {
  1: [4],
  2: [0, 8],
  3: [0, 4, 8],
  4: [0, 2, 6, 8],
  5: [0, 2, 4, 6, 8],
  6: [0, 2, 3, 5, 6, 8],
}

export default function Die({ value, rolling }) {
  const on = PIPS[value] || []
  return (
    <div className={`die ${rolling ? 'rolling' : ''}`} aria-label={`${value} 点`}>
      {Array.from({ length: 9 }, (_, index) => (
        <span key={index} className={on.includes(index) ? 'pip on' : 'pip'} />
      ))}
    </div>
  )
}
