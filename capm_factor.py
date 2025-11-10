"""Utility functions to compute CAPM factor exposures for equities."""

from __future__ import annotations

from dataclasses import dataclass
from typing import Dict, Iterable, Optional

import pandas as pd
import yfinance as yf


@dataclass
class CAPMResult:
    """Summary of CAPM statistics for a single asset."""

    beta: float
    alpha: float
    expected_return: float
    asset_return: float
    market_return: float
    risk_free_return: float

    def as_dict(self) -> Dict[str, float]:
        """Return a dictionary representation useful for DataFrame construction."""

        return {
            "beta": self.beta,
            "alpha": self.alpha,
            "expected_return": self.expected_return,
            "asset_return": self.asset_return,
            "market_return": self.market_return,
            "risk_free_return": self.risk_free_return,
        }


def _download_prices(ticker: str, start: Optional[str], end: Optional[str]) -> pd.Series:
    """Download adjusted close prices for ``ticker`` using ``yfinance``."""

    data = yf.download(ticker, start=start, end=end, auto_adjust=False, progress=False)
    if data.empty:
        raise ValueError(f"No data returned for ticker {ticker}.")
    if "Adj Close" not in data.columns:
        raise ValueError(f"Ticker {ticker} does not contain an 'Adj Close' field.")
    return data["Adj Close"].dropna()


def _compute_returns(prices: pd.Series) -> pd.Series:
    """Compute simple daily returns from a price series."""

    return prices.pct_change().dropna()


def _risk_free_daily_rates(risk_free_prices: pd.Series) -> pd.Series:
    """Convert the 13-week T-bill rate to a daily risk-free rate.

    ``^IRX`` reports an annualised yield in percentage terms. We transform it to a
    daily decimal rate by dividing by 100 and 252 (trading days per year).
    """

    return risk_free_prices / 100.0 / 252.0


def compute_capm(
    ticker: str,
    *,
    market_ticker: str = "^GSPC",
    risk_free_ticker: str = "^IRX",
    start: Optional[str] = None,
    end: Optional[str] = None,
) -> CAPMResult:
    """Compute CAPM statistics for ``ticker`` against the chosen market benchmark.

    Parameters
    ----------
    ticker:
        Asset ticker whose CAPM metrics will be computed.
    market_ticker:
        Benchmark index used as the market portfolio. Defaults to ``^GSPC`` (S&P 500).
    risk_free_ticker:
        Proxy for the risk-free rate. Defaults to ``^IRX`` (13-week T-bill yield).
    start, end:
        Optional ISO date strings (``YYYY-MM-DD``) that bound the historical window.

    Returns
    -------
    CAPMResult
        Data class containing the beta, alpha and expected return along with
        average asset, market and risk-free returns over the period.
    """

    asset_prices = _download_prices(ticker, start, end)
    market_prices = _download_prices(market_ticker, start, end)
    risk_free_prices = _download_prices(risk_free_ticker, start, end)

    asset_returns = _compute_returns(asset_prices)
    market_returns = _compute_returns(market_prices)
    risk_free_rates = _risk_free_daily_rates(risk_free_prices)

    # Align by index intersection to ensure fair comparisons.
    combined = pd.concat(
        [asset_returns, market_returns, risk_free_rates], axis=1, join="inner"
    ).dropna()
    combined.columns = ["asset", "market", "risk_free"]

    excess_asset = combined["asset"] - combined["risk_free"]
    excess_market = combined["market"] - combined["risk_free"]

    beta = excess_asset.cov(excess_market) / excess_market.var()
    alpha = excess_asset.mean() - beta * excess_market.mean()

    avg_rf = combined["risk_free"].mean()
    avg_market = combined["market"].mean()
    avg_asset = combined["asset"].mean()

    expected_return = avg_rf + beta * (avg_market - avg_rf)

    return CAPMResult(
        beta=beta,
        alpha=alpha,
        expected_return=expected_return,
        asset_return=avg_asset,
        market_return=avg_market,
        risk_free_return=avg_rf,
    )


def batch_capm(
    tickers: Iterable[str],
    *,
    market_ticker: str = "^GSPC",
    risk_free_ticker: str = "^IRX",
    start: Optional[str] = None,
    end: Optional[str] = None,
) -> pd.DataFrame:
    """Compute CAPM statistics for multiple tickers.

    Returns a :class:`pandas.DataFrame` indexed by ticker with beta, alpha and
    expected return columns. Assets that fail to download will be skipped.
    """

    results = {}
    for ticker in tickers:
        try:
            results[ticker] = compute_capm(
                ticker,
                market_ticker=market_ticker,
                risk_free_ticker=risk_free_ticker,
                start=start,
                end=end,
            ).as_dict()
        except ValueError:
            # Skip tickers with insufficient data.
            continue

    if not results:
        return pd.DataFrame(columns=["beta", "alpha", "expected_return", "asset_return", "market_return", "risk_free_return"])

    return pd.DataFrame.from_dict(results, orient="index")


if __name__ == "__main__":
    SAMPLE_TICKERS = ["AAPL", "MSFT", "GOOGL"]
    capm_df = batch_capm(SAMPLE_TICKERS, start="2020-01-01")
    print(capm_df)
