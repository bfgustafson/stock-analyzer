import { useState, useEffect, useCallback } from 'react'

export default function useStockData(initialTicker = 'AMZN') {
  const [ticker, setTicker] = useState(initialTicker)
  const [period, setPeriod] = useState('5y')
  const [data, setData] = useState(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState(null)

  const fetchData = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const res = await fetch(`/api/stock/${encodeURIComponent(ticker)}?period=${period}`)
      if (!res.ok) throw new Error(`HTTP ${res.status}`)
      const json = await res.json()
      if (json.error) throw new Error(json.error)
      setData(json)
    } catch (err) {
      setError(err.message)
      setData(null)
    } finally {
      setLoading(false)
    }
  }, [ticker, period])

  useEffect(() => {
    if (ticker) fetchData()
  }, [fetchData, ticker])

  return { ticker, setTicker, period, setPeriod, data, loading, error, refetch: fetchData }
}
