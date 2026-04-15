import { useState } from 'react'

const PERIODS = [
  { label: '1Y', value: '1y' },
  { label: '3Y', value: '3y' },
  { label: '5Y', value: '5y' },
  { label: '10Y', value: '10y' },
  { label: 'MAX', value: 'max' },
]

export default function SearchBar({ ticker, onSearch, period, onPeriodChange, loading }) {
  const [input, setInput] = useState(ticker)

  const handleSubmit = (e) => {
    e.preventDefault()
    const val = input.trim().toUpperCase()
    if (val) onSearch(val)
  }

  return (
    <div className="flex flex-wrap items-center gap-4 p-4 bg-gray-900 border-b border-gray-800">
      <form onSubmit={handleSubmit} className="flex items-center gap-2">
        <input
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value.toUpperCase())}
          placeholder="Enter ticker..."
          className="w-36 px-3 py-2 bg-gray-800 border border-gray-700 rounded-lg text-white
                     placeholder-gray-500 focus:outline-none focus:border-blue-500 text-sm"
        />
        <button
          type="submit"
          disabled={loading}
          className="px-4 py-2 bg-blue-600 hover:bg-blue-700 disabled:bg-gray-700 rounded-lg
                     text-sm font-medium transition-colors"
        >
          {loading ? 'Loading...' : 'Analyze'}
        </button>
      </form>

      <div className="flex items-center gap-1 ml-auto">
        {PERIODS.map(({ label, value }) => (
          <button
            key={value}
            onClick={() => onPeriodChange(value)}
            className={`px-3 py-1.5 rounded text-xs font-medium transition-colors ${
              period === value
                ? 'bg-blue-600 text-white'
                : 'bg-gray-800 text-gray-400 hover:text-white hover:bg-gray-700'
            }`}
          >
            {label}
          </button>
        ))}
      </div>
    </div>
  )
}
