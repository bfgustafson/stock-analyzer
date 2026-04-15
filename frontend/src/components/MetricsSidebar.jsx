const METRIC_GROUPS = [
  {
    label: 'Price & Technicals',
    metrics: [
      { key: 'close', label: 'Adj Close Price', color: '#3b82f6' },
      { key: 'ma50', label: '50-Day MA', color: '#f59e0b' },
      { key: 'ma200', label: '200-Day MA', color: '#ef4444' },
      { key: 'volume', label: 'Volume', color: '#6b7280' },
    ],
  },
  {
    label: 'Valuation Ratios',
    metrics: [
      { key: 'trailingPE', label: 'Trailing P/E', color: '#8b5cf6' },
      { key: 'forwardPE', label: 'Forward P/E', color: '#a78bfa' },
      { key: 'ps', label: 'Price/Sales', color: '#ec4899' },
      { key: 'evEbitda', label: 'EV/EBITDA', color: '#f472b6' },
    ],
  },
  {
    label: 'Fundamentals (Quarterly)',
    metrics: [
      { key: 'revenue', label: 'Revenue TTM', color: '#10b981' },
      { key: 'netIncome', label: 'Net Income TTM', color: '#34d399' },
      { key: 'fcf', label: 'Free Cash Flow TTM', color: '#6ee7b7' },
      { key: 'grossMargin', label: 'Gross Margin %', color: '#14b8a6' },
      { key: 'opMargin', label: 'Operating Margin %', color: '#2dd4bf' },
      { key: 'revenueGrowth', label: 'Revenue Growth % YoY', color: '#059669' },
    ],
  },
  {
    label: 'Forward Estimates',
    metrics: [
      { key: 'fwdPE', label: 'Implied Forward P/E', color: '#a78bfa', dashed: true },
      { key: 'priceTargets', label: 'Price Targets (Lo/Med/Hi)', color: '#6366f1', dashed: true },
    ],
  },
  {
    label: 'Benchmarks',
    metrics: [
      { key: 'sp500', label: 'S&P 500 (normalized)', color: '#f97316' },
      { key: 'treasury', label: '10Y Treasury Yield', color: '#eab308' },
    ],
  },
]

export { METRIC_GROUPS }

export default function MetricsSidebar({ activeMetrics, onToggle, highlightedMetric, onHighlight }) {
  return (
    <aside className="w-64 shrink-0 bg-gray-900 border-r border-gray-800 overflow-y-auto p-4 space-y-5">
      <h2 className="text-sm font-semibold text-gray-400 uppercase tracking-wider">Metrics</h2>
      {METRIC_GROUPS.map((group) => (
        <div key={group.label}>
          <h3 className="text-xs font-semibold text-gray-500 uppercase tracking-wider mb-2">
            {group.label}
          </h3>
          <div className="space-y-1">
            {group.metrics.map((m) => {
              const active = activeMetrics.has(m.key)
              const highlighted = highlightedMetric === m.key
              return (
                <label
                  key={m.key}
                  className={`flex items-center gap-2 px-2 py-1.5 rounded cursor-pointer transition-colors text-sm
                    ${highlighted ? 'bg-gray-700' : 'hover:bg-gray-800'}`}
                  onClick={(e) => {
                    if (e.detail === 2) {
                      e.preventDefault()
                      onHighlight(highlighted ? null : m.key)
                    }
                  }}
                >
                  <input
                    type="checkbox"
                    checked={active}
                    onChange={() => onToggle(m.key)}
                    className="accent-blue-500 rounded"
                  />
                  <span
                    className="w-3 h-0.5 rounded"
                    style={{
                      backgroundColor: m.color,
                      borderTop: m.dashed ? `2px dashed ${m.color}` : undefined,
                      height: m.dashed ? 0 : undefined,
                    }}
                  />
                  <span className={`${active ? 'text-gray-200' : 'text-gray-500'}`}>
                    {m.label}
                  </span>
                </label>
              )
            })}
          </div>
        </div>
      ))}
      <p className="text-[10px] text-gray-600 mt-4">Double-click a metric to highlight it</p>
    </aside>
  )
}
