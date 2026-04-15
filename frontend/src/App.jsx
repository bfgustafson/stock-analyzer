import { useState } from 'react'
import SearchBar from './components/SearchBar'
import MetricsSidebar from './components/MetricsSidebar'
import StockChart from './components/StockChart'
import SummaryCard from './components/SummaryCard'
import useStockData from './hooks/useStockData'

const DEFAULT_METRICS = new Set(['close', 'ma50', 'volume'])

export default function App() {
  const { ticker, setTicker, period, setPeriod, data, loading, error } = useStockData('AMZN')
  const [activeMetrics, setActiveMetrics] = useState(DEFAULT_METRICS)
  const [highlightedMetric, setHighlightedMetric] = useState(null)
  const [normalizeMode, setNormalizeMode] = useState(false)

  const toggleMetric = (key) => {
    setActiveMetrics((prev) => {
      const next = new Set(prev)
      if (next.has(key)) next.delete(key)
      else next.add(key)
      return next
    })
  }

  return (
    <div className="h-screen flex flex-col bg-gray-950 text-gray-100">
      <SearchBar
        ticker={ticker}
        onSearch={setTicker}
        period={period}
        onPeriodChange={setPeriod}
        loading={loading}
      />

      {error && (
        <div className="px-4 py-2 bg-red-900/50 border-b border-red-800 text-red-300 text-sm">
          Error: {error}
        </div>
      )}

      <div className="flex flex-1 min-h-0">
        <MetricsSidebar
          activeMetrics={activeMetrics}
          onToggle={toggleMetric}
          highlightedMetric={highlightedMetric}
          onHighlight={setHighlightedMetric}
        />

        <div className="flex-1 flex flex-col min-w-0">
          {/* Normalize toggle */}
          <div className="flex items-center gap-3 px-4 pt-3">
            <label className="flex items-center gap-2 text-xs text-gray-400 cursor-pointer">
              <input
                type="checkbox"
                checked={normalizeMode}
                onChange={(e) => setNormalizeMode(e.target.checked)}
                className="accent-blue-500"
              />
              Normalize to % (compare all metrics on same scale)
            </label>
            {loading && (
              <span className="text-xs text-blue-400 animate-pulse ml-auto">
                Fetching data...
              </span>
            )}
          </div>

          <StockChart
            data={data}
            activeMetrics={activeMetrics}
            highlightedMetric={highlightedMetric}
            normalizeMode={normalizeMode}
          />

          <SummaryCard summary={data?.summary} />
        </div>
      </div>
    </div>
  )
}
