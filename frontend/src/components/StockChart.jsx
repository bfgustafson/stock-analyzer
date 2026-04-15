import { useMemo, useState } from 'react'
import {
  ComposedChart, Line, Bar, Area, XAxis, YAxis, Tooltip, Legend,
  CartesianGrid, ResponsiveContainer, ReferenceLine, ReferenceArea,
} from 'recharts'
import { METRIC_GROUPS } from './MetricsSidebar'

const METRIC_META = {}
METRIC_GROUPS.forEach((g) => g.metrics.forEach((m) => { METRIC_META[m.key] = m }))

// Auto-extension metrics: dashed continuations that appear when their parent is active
METRIC_META['revenueFwd'] = { key: 'revenueFwd', label: 'Revenue (Est.)', color: '#10b981', dashed: true }
METRIC_META['netIncomeFwd'] = { key: 'netIncomeFwd', label: 'Net Income (Est.)', color: '#34d399', dashed: true }

const TODAY = new Date().toISOString().split('T')[0]

function formatLargeNum(val) {
  if (val == null) return '—'
  const abs = Math.abs(val)
  if (abs >= 1e12) return (val / 1e12).toFixed(1) + 'T'
  if (abs >= 1e9) return (val / 1e9).toFixed(1) + 'B'
  if (abs >= 1e6) return (val / 1e6).toFixed(1) + 'M'
  if (abs >= 1e3) return (val / 1e3).toFixed(1) + 'K'
  return val.toFixed(2)
}

function CustomTooltip({ active, payload, label, activeMetrics }) {
  if (!active || !payload?.length) return null
  return (
    <div className="bg-gray-900 border border-gray-700 rounded-lg p-3 shadow-xl text-xs max-w-xs">
      <p className="text-gray-400 mb-1 font-medium">{label}</p>
      {payload.map((p) => {
        const meta = METRIC_META[p.dataKey]
        if (!meta) return null
        return (
          <div key={p.dataKey} className="flex justify-between gap-4">
            <span style={{ color: meta.color }}>{meta.label}</span>
            <span className="text-white font-mono">{formatLargeNum(p.value)}</span>
          </div>
        )
      })}
    </div>
  )
}

export default function StockChart({ data, activeMetrics, highlightedMetric, normalizeMode }) {
  const [hiddenLegend, setHiddenLegend] = useState(new Set())

  const chartData = useMemo(() => {
    if (!data) return []

    // Build a date-indexed map
    const dateMap = {}

    // Price data
    data.priceData?.forEach((p) => {
      dateMap[p.date] = { ...dateMap[p.date], date: p.date, ...p }
    })

    // Fundamentals (step-line: carry forward to next date)
    data.fundamentals?.forEach((f) => {
      dateMap[f.date] = { ...dateMap[f.date], date: f.date, ...f }
    })

    // Valuation series
    data.valuationSeries?.forEach((v) => {
      dateMap[v.date] = { ...dateMap[v.date], date: v.date, ...v }
    })

    // S&P 500
    if (activeMetrics.has('sp500')) {
      data.sp500?.forEach((s) => {
        if (dateMap[s.date]) {
          dateMap[s.date].sp500 = s.normalized
        }
      })
    }

    // Treasury
    if (activeMetrics.has('treasury')) {
      data.treasury?.forEach((t) => {
        if (dateMap[t.date]) {
          dateMap[t.date].treasury = t.value
        }
      })
    }

    // Forward estimates - dashed extensions of their parent metrics
    const fe = data.forwardEstimates
    if (fe) {
      // When Revenue TTM is active, auto-add forward revenue as a dashed continuation
      if (activeMetrics.has('revenue') && fe.revenueEstimates?.length) {
        const lastRevEntry = [...(data.fundamentals || [])].reverse().find(f => f.revenue != null)
        if (lastRevEntry) {
          dateMap[lastRevEntry.date] = { ...dateMap[lastRevEntry.date], revenueFwd: lastRevEntry.revenue }
        }
        fe.revenueEstimates.forEach((e) => {
          dateMap[e.date] = { ...dateMap[e.date], date: e.date, revenueFwd: e.value }
        })
      }
      // When Net Income is active, auto-add forward EPS estimates as dashed continuation
      if (activeMetrics.has('netIncome') && fe.epsEstimates?.length) {
        // Convert EPS to net income scale using shares outstanding
        const summary = data.summary || {}
        const shares = summary.marketCap && summary.currentPrice
          ? summary.marketCap / summary.currentPrice : null
        const lastNiEntry = [...(data.fundamentals || [])].reverse().find(f => f.netIncome != null)
        if (lastNiEntry) {
          dateMap[lastNiEntry.date] = { ...dateMap[lastNiEntry.date], netIncomeFwd: lastNiEntry.netIncome }
        }
        fe.epsEstimates.forEach((e) => {
          const val = shares ? e.value * shares * 4 : e.value  // annualize quarterly EPS * shares
          dateMap[e.date] = { ...dateMap[e.date], date: e.date, netIncomeFwd: val }
        })
      }
      // Standalone forward estimates (fwdRevenue/fwdEPS kept for backward compat)
      if (activeMetrics.has('fwdRevenue') && fe.revenueEstimates?.length) {
        const lastRevEntry = [...(data.fundamentals || [])].reverse().find(f => f.revenue != null)
        if (lastRevEntry) {
          dateMap[lastRevEntry.date] = { ...dateMap[lastRevEntry.date], fwdRevenue: lastRevEntry.revenue }
        }
        fe.revenueEstimates.forEach((e) => {
          dateMap[e.date] = { ...dateMap[e.date], date: e.date, fwdRevenue: e.value }
        })
      }
      if (activeMetrics.has('fwdEPS')) {
        fe.epsEstimates?.forEach((e) => {
          dateMap[e.date] = { ...dateMap[e.date], date: e.date, fwdEPS: e.value }
        })
      }
      if (activeMetrics.has('fwdPE') && fe.forwardPEImplied) {
        const futureDates = Object.keys(dateMap).filter(d => d > TODAY)
        dateMap[TODAY] = { ...dateMap[TODAY], date: TODAY, fwdPE: fe.forwardPEImplied }
        futureDates.forEach(d => {
          dateMap[d] = { ...dateMap[d], fwdPE: fe.forwardPEImplied }
        })
      }
      if (activeMetrics.has('priceTargets') && fe.priceTargets) {
        const pt = fe.priceTargets
        const futureDate = new Date()
        futureDate.setFullYear(futureDate.getFullYear() + 1)
        const fd = futureDate.toISOString().split('T')[0]
        dateMap[TODAY] = {
          ...dateMap[TODAY], date: TODAY,
          ptLow: pt.low, ptMedian: pt.median, ptHigh: pt.high,
        }
        dateMap[fd] = {
          ...dateMap[fd], date: fd,
          ptLow: pt.low, ptMedian: pt.median, ptHigh: pt.high,
        }
      }
    }

    const sorted = Object.values(dateMap).sort((a, b) => a.date.localeCompare(b.date))

    // Forward-fill fundamentals and valuation data
    const fundKeys = ['revenue', 'netIncome', 'fcf', 'grossMargin', 'opMargin', 'revenueGrowth']
    const valKeys = ['trailingPE', 'forwardPE', 'ps', 'evEbitda']
    let lastFund = {}
    let lastVal = {}
    sorted.forEach((row) => {
      fundKeys.forEach(k => {
        if (row[k] != null) lastFund[k] = row[k]
        else if (lastFund[k] != null) row[k] = lastFund[k]
      })
      valKeys.forEach(k => {
        if (row[k] != null) lastVal[k] = row[k]
        else if (lastVal[k] != null) row[k] = lastVal[k]
      })
    })

    // Normalize mode: convert all values to % change from first non-null
    if (normalizeMode) {
      const firstVals = {}
      const allKeys = [...fundKeys, ...valKeys, 'close', 'ma50', 'ma200', 'sp500', 'treasury']
      sorted.forEach(row => {
        allKeys.forEach(k => {
          if (row[k] != null && firstVals[k] == null) firstVals[k] = row[k]
        })
      })
      sorted.forEach(row => {
        allKeys.forEach(k => {
          if (row[k] != null && firstVals[k] && firstVals[k] !== 0) {
            row[k] = ((row[k] / firstVals[k]) - 1) * 100
          }
        })
      })
    }

    return sorted
  }, [data, activeMetrics, normalizeMode])

  // Compute volume domain - must be before any early return to satisfy Rules of Hooks
  const volumeDomain = useMemo(() => {
    if (!chartData.length) return [0, 1]
    let maxVol = 0
    chartData.forEach(d => { if (d.volume > maxVol) maxVol = d.volume })
    return [0, maxVol * 5] // 5x max makes bars ~20% height
  }, [chartData])

  if (!data || chartData.length === 0) {
    return (
      <div className="flex-1 flex items-center justify-center text-gray-500">
        No chart data available
      </div>
    )
  }

  // Determine which metrics go on right axis
  const rightAxisKeys = new Set([
    'trailingPE', 'forwardPE', 'ps', 'evEbitda',
    'grossMargin', 'opMargin', 'revenueGrowth',
    'sp500', 'treasury', 'fwdPE', 'fwdEPS',
  ])
  const largeValueKeys = new Set(['revenue', 'netIncome', 'fcf', 'fwdRevenue', 'revenueFwd', 'netIncomeFwd'])

  // Build active list: include auto-extension metrics when their parent is active
  const activeList = Array.from(activeMetrics).filter(k => METRIC_META[k] && !hiddenLegend.has(k))
  if (activeMetrics.has('revenue')) activeList.push('revenueFwd')
  if (activeMetrics.has('netIncome')) activeList.push('netIncomeFwd')
  const hasRight = activeList.some(k => rightAxisKeys.has(k))
  const hasLargeValue = activeList.some(k => largeValueKeys.has(k))
  const hasVolume = activeMetrics.has('volume') && !hiddenLegend.has('volume')

  const legendClick = (e) => {
    const key = e.dataKey
    setHiddenLegend(prev => {
      const next = new Set(prev)
      if (next.has(key)) next.delete(key)
      else next.add(key)
      return next
    })
  }

  const getYAxisId = (key) => {
    if (largeValueKeys.has(key)) return 'large'
    if (rightAxisKeys.has(key)) return 'right'
    return 'left'
  }

  return (
    <div className="flex-1 p-4">
      <ResponsiveContainer width="100%" height="100%">
        <ComposedChart data={chartData} margin={{ top: 10, right: 60, bottom: 10, left: 20 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="#374151" />
          <XAxis
            dataKey="date"
            tick={{ fill: '#9ca3af', fontSize: 11 }}
            tickFormatter={(d) => {
              const dt = new Date(d)
              return dt.toLocaleDateString('en-US', { month: 'short', year: '2-digit' })
            }}
            interval="preserveStartEnd"
            minTickGap={60}
          />

          {/* Left Y axis - price */}
          <YAxis
            yAxisId="left"
            tick={{ fill: '#9ca3af', fontSize: 11 }}
            tickFormatter={(v) => normalizeMode ? v.toFixed(0) + '%' : formatLargeNum(v)}
            domain={['auto', 'auto']}
          />

          {/* Right Y axis - ratios/percentages */}
          {hasRight && (
            <YAxis
              yAxisId="right"
              orientation="right"
              tick={{ fill: '#9ca3af', fontSize: 11 }}
              tickFormatter={(v) => normalizeMode ? v.toFixed(0) + '%' : v.toFixed(1)}
              domain={['auto', 'auto']}
            />
          )}

          {/* Large values axis (revenue, etc) */}
          {hasLargeValue && (
            <YAxis
              yAxisId="large"
              orientation="right"
              tick={{ fill: '#9ca3af', fontSize: 11 }}
              tickFormatter={formatLargeNum}
              domain={['auto', 'auto']}
              hide={hasRight}
            />
          )}

          {/* Hidden volume axis - scaled so bars fill bottom ~20% */}
          {hasVolume && (
            <YAxis yAxisId="volume" hide domain={volumeDomain} />
          )}

          <Tooltip content={<CustomTooltip activeMetrics={activeMetrics} />} />
          <Legend
            onClick={legendClick}
            wrapperStyle={{ fontSize: 11, cursor: 'pointer' }}
          />

          {/* Today's date reference line */}
          <ReferenceLine x={TODAY} yAxisId="left" stroke="#4b5563" strokeDasharray="4 4" label="" />

          {/* Price target band */}
          {activeMetrics.has('priceTargets') && data.forwardEstimates?.priceTargets?.low && (
            <ReferenceArea
              yAxisId="left"
              y1={data.forwardEstimates.priceTargets.low}
              y2={data.forwardEstimates.priceTargets.high}
              fill="#6366f1"
              fillOpacity={0.08}
              label=""
            />
          )}

          {/* Volume bars - underlay at bottom of chart */}
          {hasVolume && (
            <Bar
              dataKey="volume"
              yAxisId="volume"
              fill="#4b5563"
              fillOpacity={0.3}
              name="Volume"
              isAnimationActive={false}
            />
          )}

          {/* Dynamic lines based on active metrics */}
          {activeList.filter(k => k !== 'volume' && k !== 'priceTargets').map((key) => {
            const meta = METRIC_META[key]
            if (!meta) return null
            const isHighlighted = highlightedMetric === key
            const isDim = highlightedMetric && !isHighlighted

            return (
              <Line
                key={key}
                type={['revenue', 'netIncome', 'fcf', 'grossMargin', 'opMargin', 'revenueGrowth']
                  .includes(key) ? 'stepAfter' : 'monotone'}
                dataKey={key}
                yAxisId={getYAxisId(key)}
                stroke={meta.color}
                strokeWidth={isHighlighted ? 3 : isDim ? 1 : 2}
                strokeOpacity={isDim ? 0.3 : 1}
                strokeDasharray={meta.dashed ? '8 4' : undefined}
                dot={false}
                connectNulls
                name={meta.label}
                isAnimationActive={false}
              />
            )
          })}

          {/* Price target lines */}
          {activeMetrics.has('priceTargets') && data.forwardEstimates?.priceTargets && (
            <>
              <Line
                dataKey="ptLow"
                yAxisId="left"
                stroke="#6366f1"
                strokeWidth={1}
                strokeDasharray="4 4"
                dot={false}
                connectNulls
                name="PT Low"
                isAnimationActive={false}
              />
              <Line
                dataKey="ptMedian"
                yAxisId="left"
                stroke="#818cf8"
                strokeWidth={2}
                strokeDasharray="6 3"
                dot={false}
                connectNulls
                name="PT Median"
                isAnimationActive={false}
              />
              <Line
                dataKey="ptHigh"
                yAxisId="left"
                stroke="#6366f1"
                strokeWidth={1}
                strokeDasharray="4 4"
                dot={false}
                connectNulls
                name="PT High"
                isAnimationActive={false}
              />
            </>
          )}
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  )
}
