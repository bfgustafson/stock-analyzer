from fastapi import FastAPI, Query
from fastapi.middleware.cors import CORSMiddleware

from data_service import fetch_stock_data

app = FastAPI(title="Stock Analyzer API")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/api/stock/{ticker}")
def get_stock(ticker: str, period: str = Query("5y")):
    valid_periods = {"1y", "2y", "3y", "5y", "10y", "max"}
    if period not in valid_periods:
        period = "5y"
    return fetch_stock_data(ticker.upper(), period)


@app.get("/api/health")
def health():
    return {"status": "ok"}
