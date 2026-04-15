"""
Data service using Yahoo Finance API directly (no yfinance dependency).
"""
import time
import math
import json
from datetime import datetime, timedelta
from typing import Any, Optional

import requests

_cache: dict[str, tuple[float, Any]] = {}
CACHE_TTL = 86400  # 24 hours

UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36"

# Yahoo Finance requires a cookie + crumb for API access
_SESSION: Optional[requests.Session] = None
_crumb: Optional[str] = None


def _init_session():
    """Create a fresh session with cookie + crumb."""
    global _SESSION, _crumb
    _SESSION = requests.Session()
    _SESSION.headers["User-Agent"] = UA
    try:
        _SESSION.get("https://fc.yahoo.com", timeout=5)
    except Exception:
        pass
    for attempt in range(5):
        try:
            r = _SESSION.get("https://query2.finance.yahoo.com/v1/test/getcrumb", timeout=5)
            if r.status_code == 200 and len(r.text.strip()) > 0:
                _crumb = r.text.strip()
                return
            if r.status_code == 429:
                time.sleep(2 * (attempt + 1))
                continue
        except Exception:
            time.sleep(1)
    _crumb = ""


def _ensure_auth():
    if _SESSION is None or _crumb is None:
        _init_session()


PERIOD_MAP = {
    "1y": ("1y", "1d"),
    "2y": ("2y", "1d"),
    "3y": ("3y", "1wk"),
    "5y": ("5y", "1wk"),
    "10y": ("10y", "1wk"),
    "max": ("max", "1mo"),
}


def _get_cached(key: str):
    if key in _cache:
        ts, data = _cache[key]
        if time.time() - ts < CACHE_TTL:
            return data
        del _cache[key]
    return None


def _set_cached(key: str, data: Any):
    _cache[key] = (time.time(), data)


def _safe(val):
    if val is None:
        return None
    if isinstance(val, float) and (math.isnan(val) or math.isinf(val)):
        return None
    return val


def _yahoo_get(url: str, params: dict) -> Optional[requests.Response]:
    """Make a request with cookie+crumb auth and retry logic."""
    global _crumb, _SESSION
    _ensure_auth()
    if _crumb:
        params = {**params, "crumb": _crumb}
    for attempt in range(4):
        try:
            r = _SESSION.get(url, params=params, timeout=15)
            if r.status_code == 200:
                return r
            if r.status_code in (401, 403):
                _crumb = None
                _SESSION = None
                _init_session()
                if _crumb:
                    params = {**params, "crumb": _crumb}
                continue
            if r.status_code == 429:
                time.sleep(2 * (attempt + 1))
                continue
        except Exception:
            time.sleep(1)
    return None


def _yahoo_chart(symbol: str, range_str: str, interval: str) -> Optional[dict]:
    """Fetch chart data from Yahoo Finance v8 API."""
    url = f"https://query2.finance.yahoo.com/v8/finance/chart/{symbol}"
    params = {"range": range_str, "interval": interval, "includeAdjustedClose": "true"}
    r = _yahoo_get(url, params)
    if not r:
        return None
    try:
        data = r.json()
        result = data.get("chart", {}).get("result")
        if result and len(result) > 0:
            return result[0]
    except Exception:
        pass
    return None


def _yahoo_quoteSummary(symbol: str, modules: list[str]) -> Optional[dict]:
    """Fetch quote summary modules from Yahoo Finance API."""
    url = f"https://query2.finance.yahoo.com/v10/finance/quoteSummary/{symbol}"
    params = {"modules": ",".join(modules)}
    r = _yahoo_get(url, params)
    if not r:
        return None
    try:
        data = r.json()
        result = data.get("quoteSummary", {}).get("result")
        if result and len(result) > 0:
            return result[0]
    except Exception:
        pass
    return None


def _extract_raw(obj, key, default=None):
    """Extract 'raw' value from Yahoo Finance nested format like {'raw': 123, 'fmt': '123'}."""
    if obj is None:
        return default
    val = obj.get(key)
    if val is None:
        return default
    if isinstance(val, dict):
        return val.get("raw", default)
    return val


def fetch_stock_data(ticker: str, period: str = "5y") -> dict:
    cache_key = f"{ticker}:{period}"
    cached = _get_cached(cache_key)
    if cached is not None:
        return cached

    range_str, interval = PERIOD_MAP.get(period, ("5y", "1wk"))

    # --- Price history from chart API ---
    chart = _yahoo_chart(ticker, range_str, interval)
    if not chart:
        return {"error": f"No data found for {ticker}"}

    timestamps = chart.get("timestamp", [])
    indicators = chart.get("indicators", {})
    quote = indicators.get("quote", [{}])[0]
    adj_close_list = indicators.get("adjclose", [{}])
    adj_closes = adj_close_list[0].get("adjclose", []) if adj_close_list else []

    opens = quote.get("open", [])
    highs = quote.get("high", [])
    lows = quote.get("low", [])
    closes_raw = quote.get("close", [])
    volumes = quote.get("volume", [])

    if not timestamps:
        return {"error": f"No price data for {ticker}"}

    # Use adj close if available, otherwise regular close
    close_values = adj_closes if adj_closes else closes_raw

    # Build price series with moving averages
    price_data = []
    valid_closes = []
    for i, ts in enumerate(timestamps):
        d = datetime.utcfromtimestamp(ts).strftime("%Y-%m-%d")
        c = close_values[i] if i < len(close_values) else None
        v = volumes[i] if i < len(volumes) else None

        if c is not None:
            valid_closes.append(c)
        else:
            valid_closes.append(None)

        # Compute MAs
        ma50 = None
        ma200 = None
        recent_50 = [x for x in valid_closes[-50:] if x is not None]
        recent_200 = [x for x in valid_closes[-200:] if x is not None]
        if len(recent_50) >= 50:
            ma50 = round(sum(recent_50) / len(recent_50), 2)
        if len(recent_200) >= 200:
            ma200 = round(sum(recent_200) / len(recent_200), 2)

        price_data.append({
            "date": d,
            "close": round(c, 2) if c is not None else None,
            "volume": int(v) if v is not None else None,
            "ma50": ma50,
            "ma200": ma200,
        })

    # --- Quote summary for fundamentals + info ---
    modules = [
        "defaultKeyStatistics", "financialData", "summaryDetail",
        "incomeStatementHistory", "incomeStatementHistoryQuarterly",
        "cashflowStatementHistoryQuarterly", "earningsTrend",
        "recommendationTrend",
    ]
    summary_data = _yahoo_quoteSummary(ticker, modules)

    info = _build_info(summary_data, ticker)
    fundamentals = _build_fundamentals(summary_data)
    valuation_series = _build_valuation_series(summary_data, price_data, info)
    forward_estimates = _build_forward_estimates(summary_data, info)

    # --- Summary card ---
    summary = {
        "ticker": ticker.upper(),
        "name": info.get("shortName", ticker.upper()),
        "currentPrice": _safe(info.get("currentPrice")),
        "marketCap": _safe(info.get("marketCap")),
        "trailingPE": _safe(info.get("trailingPE")),
        "forwardPE": _safe(info.get("forwardPE")),
        "fiftyTwoWeekLow": _safe(info.get("fiftyTwoWeekLow")),
        "fiftyTwoWeekHigh": _safe(info.get("fiftyTwoWeekHigh")),
        "analystRating": info.get("recommendationKey", "N/A"),
        "targetLow": _safe(info.get("targetLowPrice")),
        "targetMedian": _safe(info.get("targetMedianPrice")),
        "targetHigh": _safe(info.get("targetHighPrice")),
        "numberOfAnalysts": _safe(info.get("numberOfAnalystOpinions")),
    }

    # --- Benchmarks ---
    sp500 = _build_benchmark("^GSPC", range_str, interval)
    treasury = _build_benchmark("^TNX", range_str, interval)

    result = {
        "priceData": price_data,
        "fundamentals": fundamentals,
        "valuationSeries": valuation_series,
        "forwardEstimates": forward_estimates,
        "summary": summary,
        "sp500": sp500,
        "treasury": treasury,
    }

    _set_cached(cache_key, result)
    return result


def _build_info(summary_data: Optional[dict], ticker: str) -> dict:
    """Extract key info fields from quoteSummary modules."""
    if not summary_data:
        return {"shortName": ticker}

    info = {}
    fd = summary_data.get("financialData", {})
    sd = summary_data.get("summaryDetail", {})
    ks = summary_data.get("defaultKeyStatistics", {})

    info["shortName"] = summary_data.get("price", {}).get("shortName", ticker)
    info["currentPrice"] = _extract_raw(fd, "currentPrice")
    info["marketCap"] = _extract_raw(sd, "marketCap")
    info["trailingPE"] = _extract_raw(sd, "trailingPE")
    info["forwardPE"] = _extract_raw(ks, "forwardPE") or _extract_raw(sd, "forwardPE")
    info["fiftyTwoWeekLow"] = _extract_raw(sd, "fiftyTwoWeekLow")
    info["fiftyTwoWeekHigh"] = _extract_raw(sd, "fiftyTwoWeekHigh")
    info["targetLowPrice"] = _extract_raw(fd, "targetLowPrice")
    info["targetMedianPrice"] = _extract_raw(fd, "targetMedianPrice")
    info["targetHighPrice"] = _extract_raw(fd, "targetHighPrice")
    info["recommendationKey"] = fd.get("recommendationKey", "N/A")
    info["numberOfAnalystOpinions"] = _extract_raw(fd, "numberOfAnalystOpinions")
    info["forwardEps"] = _extract_raw(ks, "forwardEps")
    info["sharesOutstanding"] = _extract_raw(ks, "sharesOutstanding")
    info["pegRatio"] = _extract_raw(ks, "pegRatio")
    info["priceToSalesTrailing12Months"] = _extract_raw(sd, "priceToSalesTrailing12Months") or _extract_raw(ks, "priceToSalesTrailing12Months")
    info["enterpriseToEbitda"] = _extract_raw(ks, "enterpriseToEbitda")
    info["enterpriseValue"] = _extract_raw(ks, "enterpriseValue")

    # Derive TTM EBITDA from EV / (EV/EBITDA) if available
    ev = info.get("enterpriseValue")
    ev_ebitda_ratio = info.get("enterpriseToEbitda")
    if ev and ev_ebitda_ratio and ev_ebitda_ratio > 0:
        info["ebitdaTTM"] = ev / ev_ebitda_ratio
    else:
        info["ebitdaTTM"] = None

    return info


def _build_fundamentals(summary_data: Optional[dict]) -> list[dict]:
    """Build quarterly fundamentals from income + cashflow statements."""
    if not summary_data:
        return []

    quarterly_income = summary_data.get("incomeStatementHistoryQuarterly", {}).get("incomeStatementHistory", [])
    quarterly_cf = summary_data.get("cashflowStatementHistoryQuarterly", {}).get("cashflowStatements", [])

    # Index cashflow by date
    cf_by_date = {}
    for cf in quarterly_cf:
        d = cf.get("endDate", {}).get("fmt")
        if d:
            cf_by_date[d] = cf

    results = []
    for i, stmt in enumerate(reversed(quarterly_income)):  # oldest first
        d = stmt.get("endDate", {}).get("fmt")
        if not d:
            continue

        revenue = _extract_raw(stmt, "totalRevenue")
        net_income = _extract_raw(stmt, "netIncome")
        gross_profit = _extract_raw(stmt, "grossProfit")
        operating_income = _extract_raw(stmt, "operatingIncome")

        fcf = None
        cf = cf_by_date.get(d)
        if cf:
            op_cf = _extract_raw(cf, "totalCashFromOperatingActivities")
            capex = _extract_raw(cf, "capitalExpenditures")
            if op_cf is not None and capex is not None:
                fcf = op_cf + capex  # capex is negative

        gross_margin = None
        if revenue and gross_profit:
            gross_margin = round(gross_profit / revenue * 100, 2)

        op_margin = None
        if revenue and operating_income:
            op_margin = round(operating_income / revenue * 100, 2)

        rev_growth = None
        if i >= 4 and revenue:
            prev_stmt = list(reversed(quarterly_income))[i - 4]
            prev_rev = _extract_raw(prev_stmt, "totalRevenue")
            if prev_rev and prev_rev != 0:
                rev_growth = round((revenue - prev_rev) / abs(prev_rev) * 100, 2)

        results.append({
            "date": d,
            "revenue": _safe(revenue),
            "netIncome": _safe(net_income),
            "fcf": _safe(fcf),
            "grossMargin": _safe(gross_margin),
            "opMargin": _safe(op_margin),
            "revenueGrowth": _safe(rev_growth),
        })

    return results


def _build_valuation_series(summary_data: Optional[dict], price_data: list, info: dict) -> list[dict]:
    """Build valuation ratios at EVERY price date, not just quarterly.

    Computes P/E, Forward P/E, P/S, and EV/EBITDA at each price point
    by forward-filling the most recent quarterly financials.
    """
    if not summary_data:
        return []

    shares = info.get("sharesOutstanding")
    if not shares:
        return []

    # Combine annual + quarterly income statements to maximize history depth.
    # Annual gives ~4 years back; quarterly gives the most recent ~4 quarters.
    annual_income = summary_data.get("incomeStatementHistory", {}).get("incomeStatementHistory", [])
    quarterly_income = summary_data.get("incomeStatementHistoryQuarterly", {}).get("incomeStatementHistory", [])

    if not annual_income and not quarterly_income:
        return []

    # Build snapshots: [(date, eps, rev_per_share, ebitda)]
    # Annual statements already represent a full year - use directly
    q_snapshots = []
    seen_dates = set()

    # Annual first (older, goes further back)
    for stmt in reversed(annual_income):  # oldest first
        d = stmt.get("endDate", {}).get("fmt")
        if not d:
            continue
        net_income = _extract_raw(stmt, "netIncome")
        revenue = _extract_raw(stmt, "totalRevenue")
        ebitda = _extract_raw(stmt, "ebitda")

        ann_eps = (net_income / shares) if net_income is not None else None
        ann_rev = revenue
        ann_ebitda = ebitda

        q_snapshots.append((d, ann_eps, ann_rev, ann_ebitda))
        seen_dates.add(d)

    # Then quarterly (more recent, annualized by *4)
    for stmt in reversed(quarterly_income):  # oldest first
        d = stmt.get("endDate", {}).get("fmt")
        if not d or d in seen_dates:
            continue
        net_income = _extract_raw(stmt, "netIncome")
        revenue = _extract_raw(stmt, "totalRevenue")
        ebitda = _extract_raw(stmt, "ebitda")

        ann_eps = (net_income * 4 / shares) if net_income is not None else None
        ann_rev = (revenue * 4) if revenue is not None else None
        ann_ebitda = (ebitda * 4) if ebitda is not None else None

        q_snapshots.append((d, ann_eps, ann_rev, ann_ebitda))

    # Sort by date
    q_snapshots.sort(key=lambda x: x[0])

    if not q_snapshots:
        return []

    # Forward EPS from analyst estimates (constant for the whole series)
    forward_eps = info.get("forwardEps")

    # Fallback EBITDA from info (derived from current EV / EV-to-EBITDA ratio)
    ebitda_fallback = info.get("ebitdaTTM")

    # Walk through every price date and compute ratios using most recent quarterly data
    q_idx = 0
    cur_eps = None
    cur_rev = None
    cur_ebitda = None
    results = []

    for p in price_data:
        price = p.get("close")
        if price is None:
            continue
        d = p["date"]

        # Advance to the most recent quarterly snapshot that's <= this date
        while q_idx < len(q_snapshots) and q_snapshots[q_idx][0] <= d:
            _, cur_eps, cur_rev, cur_ebitda = q_snapshots[q_idx]
            q_idx += 1

        trailing_pe = None
        if cur_eps is not None and cur_eps > 0:
            trailing_pe = round(price / cur_eps, 2)

        fwd_pe = None
        if forward_eps is not None and forward_eps > 0:
            fwd_pe = round(price / forward_eps, 2)

        ps = None
        if cur_rev is not None and cur_rev > 0:
            ps = round(price * shares / cur_rev, 2)

        # EV/EBITDA: use quarterly EBITDA if available, otherwise fallback
        ebitda_to_use = cur_ebitda if cur_ebitda and cur_ebitda > 0 else ebitda_fallback
        ev_ebitda = None
        if ebitda_to_use and ebitda_to_use > 0:
            market_cap = price * shares
            ev_ebitda = round(market_cap / ebitda_to_use, 2)

        # Only emit if we have at least one ratio
        if any(v is not None for v in (trailing_pe, fwd_pe, ps, ev_ebitda)):
            results.append({
                "date": d,
                "trailingPE": _safe(trailing_pe),
                "forwardPE": _safe(fwd_pe),
                "ps": _safe(ps),
                "evEbitda": _safe(ev_ebitda),
            })

    return results


def _build_forward_estimates(summary_data: Optional[dict], info: dict) -> dict:
    """Build forward analyst estimates from earningsTrend."""
    estimates = {
        "revenueEstimates": [],
        "epsEstimates": [],
        "priceTargets": {
            "low": _safe(info.get("targetLowPrice")),
            "median": _safe(info.get("targetMedianPrice")),
            "high": _safe(info.get("targetHighPrice")),
        },
        "forwardPEImplied": None,
    }

    current_price = info.get("currentPrice")
    forward_eps = info.get("forwardEps")
    if current_price and forward_eps and forward_eps > 0:
        estimates["forwardPEImplied"] = round(current_price / forward_eps, 2)

    if not summary_data:
        return estimates

    earnings_trend = summary_data.get("earningsTrend", {}).get("trend", [])
    for trend in earnings_trend:
        period = trend.get("period", "")
        end_date = trend.get("endDate")
        if not end_date:
            end_date = _estimate_future_date(period)

        # EPS estimates
        eps_est = trend.get("earningsEstimate", {})
        eps_avg = _extract_raw(eps_est, "avg")
        if eps_avg is not None:
            estimates["epsEstimates"].append({
                "period": period,
                "date": end_date,
                "value": _safe(eps_avg),
            })

        # Revenue estimates
        rev_est = trend.get("revenueEstimate", {})
        rev_avg = _extract_raw(rev_est, "avg")
        if rev_avg is not None:
            estimates["revenueEstimates"].append({
                "period": period,
                "date": end_date,
                "value": _safe(rev_avg),
            })

    return estimates


def _estimate_future_date(period_label: str) -> str:
    today = datetime.now()
    label = period_label.strip().lower()
    if "q" in label:
        num = label.replace("q", "").replace("+", "")
        try:
            quarters = int(num)
        except ValueError:
            quarters = 0
        future = today + timedelta(days=quarters * 90)
    elif "y" in label:
        num = label.replace("y", "").replace("+", "")
        try:
            years = int(num)
        except ValueError:
            years = 0
        future = today + timedelta(days=years * 365)
    else:
        future = today + timedelta(days=180)
    return future.strftime("%Y-%m-%d")


def _build_benchmark(symbol: str, range_str: str, interval: str) -> list[dict]:
    cache_key = f"bench:{symbol}:{range_str}"
    cached = _get_cached(cache_key)
    if cached is not None:
        return cached

    chart = _yahoo_chart(symbol, range_str, interval)
    if not chart:
        return []

    timestamps = chart.get("timestamp", [])
    indicators = chart.get("indicators", {})
    adj_close_list = indicators.get("adjclose", [{}])
    adj_closes = adj_close_list[0].get("adjclose", []) if adj_close_list else []
    quote = indicators.get("quote", [{}])[0]
    closes = adj_closes if adj_closes else quote.get("close", [])

    if not timestamps or not closes:
        return []

    first_val = None
    for c in closes:
        if c is not None:
            first_val = c
            break
    if not first_val:
        return []

    data = []
    for i, ts in enumerate(timestamps):
        c = closes[i] if i < len(closes) else None
        if c is None:
            continue
        data.append({
            "date": datetime.utcfromtimestamp(ts).strftime("%Y-%m-%d"),
            "value": round(c, 2),
            "normalized": round((c / first_val - 1) * 100, 2),
        })

    _set_cached(cache_key, data)
    return data
