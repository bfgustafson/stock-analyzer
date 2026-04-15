function fmt(val, decimals = 2) {
  if (val == null) return '—'
  if (Math.abs(val) >= 1e12) return (val / 1e12).toFixed(1) + 'T'
  if (Math.abs(val) >= 1e9) return (val / 1e9).toFixed(1) + 'B'
  if (Math.abs(val) >= 1e6) return (val / 1e6).toFixed(1) + 'M'
  return val.toFixed(decimals)
}

const RATING_COLORS = {
  strongBuy: 'text-green-400',
  buy: 'text-green-400',
  hold: 'text-yellow-400',
  sell: 'text-red-400',
  strongSell: 'text-red-400',
  strong_buy: 'text-green-400',
  under_perform: 'text-red-400',
  underperform: 'text-red-400',
}

export default function SummaryCard({ summary }) {
  if (!summary) return null

  const rating = summary.analystRating || 'N/A'
  const ratingColor = RATING_COLORS[rating] || 'text-gray-400'

  return (
    <div className="bg-gray-900 border-t border-gray-800 px-6 py-4">
      <div className="flex items-baseline gap-3 mb-3">
        <h2 className="text-xl font-bold text-white">{summary.name}</h2>
        <span className="text-sm text-gray-500">{summary.ticker}</span>
        <span className="text-2xl font-bold text-blue-400 ml-auto">
          ${fmt(summary.currentPrice)}
        </span>
      </div>
      <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-6 gap-4 text-sm">
        <Stat label="Market Cap" value={'$' + fmt(summary.marketCap)} />
        <Stat label="Trailing P/E" value={fmt(summary.trailingPE)} />
        <Stat label="Forward P/E" value={fmt(summary.forwardPE)} />
        <Stat
          label="52W Range"
          value={`$${fmt(summary.fiftyTwoWeekLow, 0)} – $${fmt(summary.fiftyTwoWeekHigh, 0)}`}
        />
        <Stat
          label="Analyst Target"
          value={
            summary.targetMedian
              ? `$${fmt(summary.targetLow, 0)} / $${fmt(summary.targetMedian, 0)} / $${fmt(summary.targetHigh, 0)}`
              : '—'
          }
          sub={summary.numberOfAnalysts ? `${summary.numberOfAnalysts} analysts` : null}
        />
        <div>
          <div className="text-gray-500 text-xs mb-0.5">Consensus</div>
          <div className={`font-semibold uppercase ${ratingColor}`}>
            {rating.replace('_', ' ')}
          </div>
        </div>
      </div>
    </div>
  )
}

function Stat({ label, value, sub }) {
  return (
    <div>
      <div className="text-gray-500 text-xs mb-0.5">{label}</div>
      <div className="text-white font-medium">{value}</div>
      {sub && <div className="text-gray-600 text-xs">{sub}</div>}
    </div>
  )
}
