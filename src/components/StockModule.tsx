import React, { useState, useEffect } from "react";
import {
  TrendingUp,
  Search,
  RefreshCw,
  ExternalLink,
  PieChart,
  Activity,
  Plus,
  Trash2,
  AlertCircle,
} from "lucide-react";
import { ChartRenderer } from "./visual/ChartRenderer.tsx";
import { ChartConfig } from "./visual/types.ts";
import { DataFreshnessBadge } from "./visual/DataFreshnessBadge.tsx";
import { deriveFreshnessStatus } from "../lib/freshnessUtils.ts";
import { SimpleMarkdownBlock } from "./SimpleMarkdownBlock";

interface WatchlistEntry {
  symbol: string;
  shares: number;
  costBasis: number;
}

interface LiveQuoteSnapshot {
  symbol: string;
  price: number;
  prevClose?: number;
  changePercent?: number;
  dayHigh?: number;
  dayLow?: number;
  currency?: string;
  exchangeName?: string;
}

const DEFAULT_WATCHLIST: WatchlistEntry[] = [
  { symbol: "NVDA", shares: 0, costBasis: 0 },
  { symbol: "AAPL", shares: 0, costBasis: 0 },
  { symbol: "GOOGL", shares: 0, costBasis: 0 },
];

function getCurrencySymbol(currency?: string): string {
  const code = (currency || "USD").toUpperCase();
  if (code === "INR") return "₹";
  if (code === "EUR") return "€";
  if (code === "GBP") return "£";
  if (code === "JPY" || code === "CNY") return "¥";
  if (code === "USD" || code === "CAD" || code === "AUD") return "$";
  return `${code} `;
}

function formatPriceWithCurrency(value: number, currency?: string): string {
  const sym = getCurrencySymbol(currency);
  return `${sym}${value.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export const StockModule: React.FC = () => {
  const [ticker, setTicker] = useState("NVDA");
  const [searchInput, setSearchInput] = useState("NVDA");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [analysisData, setAnalysisData] = useState<any>(null);
  const [lastRetrievedAt, setLastRetrievedAt] = useState<number | null>(null);

  const [watchlist, setWatchlist] = useState<WatchlistEntry[]>(() => {
    try {
      const saved = localStorage.getItem("sarvagya_stock_watchlist_v1");
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch {}
    return DEFAULT_WATCHLIST;
  });

  const [quotesBySymbol, setQuotesBySymbol] = useState<Record<string, LiveQuoteSnapshot>>({});
  const [refreshingWatchlist, setRefreshingWatchlist] = useState(false);
  const [sharesInput, setSharesInput] = useState<string>("");
  const [costBasisInput, setCostBasisInput] = useState<string>("");

  useEffect(() => {
    try {
      localStorage.setItem("sarvagya_stock_watchlist_v1", JSON.stringify(watchlist));
    } catch {}
  }, [watchlist]);

  useEffect(() => {
    const existing = watchlist.find((w) => w.symbol === ticker);
    setSharesInput(existing && existing.shares > 0 ? String(existing.shares) : "");
    setCostBasisInput(existing && existing.costBasis > 0 ? String(existing.costBasis) : "");
  }, [ticker, watchlist]);

  const popularTickers = ["NVDA", "AAPL", "GOOGL", "MSFT", "TSLA", "AMZN", "META"];

  const refreshWatchlistQuotes = async (syms = watchlist.map((w) => w.symbol)) => {
    const cleanSyms = Array.from(new Set(syms.map((s) => s.trim().toUpperCase()).filter(Boolean)));
    if (cleanSyms.length === 0) return;
    setRefreshingWatchlist(true);
    try {
      const updates = await Promise.all(
        cleanSyms.map(async (sym) => {
          try {
            const res = await fetch(`/api/market/stocks?ticker=${encodeURIComponent(sym)}&quoteOnly=true`);
            if (!res.ok) return null;
            const d = await res.json();
            return typeof d?.price === "number" ? ({ ...d, symbol: sym } as LiveQuoteSnapshot) : null;
          } catch {
            return null;
          }
        })
      );
      setQuotesBySymbol((prev) => {
        const next = { ...prev };
        for (const item of updates) {
          if (item) {
            next[item.symbol] = item;
          }
        }
        return next;
      });
    } finally {
      setRefreshingWatchlist(false);
    }
  };

  const analyzeAbortRef = React.useRef<AbortController | null>(null);

  const handleAnalyzeStock = async (symbol = ticker) => {
    const cleanSym = symbol.trim().toUpperCase();
    if (!cleanSym) return;
    if (analyzeAbortRef.current) {
      analyzeAbortRef.current.abort();
    }
    const controller = new AbortController();
    analyzeAbortRef.current = controller;

    setTicker(cleanSym);
    setSearchInput(cleanSym);
    setLoading(true);
    setError(null);

    // Fetch live fast quote immediately so currency & intraday telemetry update without waiting on full grounding
    fetch(`/api/market/stocks?ticker=${encodeURIComponent(cleanSym)}&quoteOnly=true`, {
      signal: controller.signal,
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((d) => {
        if (controller.signal.aborted || typeof d?.price !== "number") return;
        setQuotesBySymbol((prev) => ({
          ...prev,
          [cleanSym]: { ...d, symbol: cleanSym } as LiveQuoteSnapshot,
        }));
      })
      .catch(() => {});

    try {
      const res = await fetch("/api/stock-analysis", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: controller.signal,
        body: JSON.stringify({ ticker: cleanSym }),
      });
      if (!res.ok) {
        const errBody = await res.json().catch(() => ({}));
        throw new Error(errBody.error || `Market request error (${res.status})`);
      }
      const data = await res.json();
      if (controller.signal.aborted) return;
      setAnalysisData(data);
      setLastRetrievedAt(Date.now());
      if (data.quote && typeof data.quote.price === "number") {
        setQuotesBySymbol((prev) => ({
          ...prev,
          [cleanSym]: {
            symbol: cleanSym,
            price: data.quote.price,
            prevClose: data.quote.prevClose,
            changePercent: data.quote.changePercent,
            dayHigh: data.quote.dayHigh,
            dayLow: data.quote.dayLow,
            currency: data.quote.currency,
            exchangeName: data.quote.exchangeName,
          },
        }));
      }
    } catch (e: any) {
      if (e?.name === "AbortError" || controller.signal.aborted) return;
      console.error(e);
      setError(e?.message || "Failed to fetch live stock telemetry.");
    } finally {
      if (analyzeAbortRef.current === controller) {
        setLoading(false);
      }
    }
  };

  useEffect(() => {
    refreshWatchlistQuotes(watchlist.map((w) => w.symbol));
    handleAnalyzeStock("NVDA");
    return () => {
      if (analyzeAbortRef.current) {
        analyzeAbortRef.current.abort();
      }
    };
  }, []);

  const activeQuote: LiveQuoteSnapshot | null =
    analysisData?.ticker === ticker && typeof analysisData?.quote?.price === "number"
      ? {
          symbol: ticker,
          price: analysisData.quote.price,
          prevClose: analysisData.quote.prevClose,
          changePercent: analysisData.quote.changePercent,
          dayHigh: analysisData.quote.dayHigh,
          dayLow: analysisData.quote.dayLow,
          currency: analysisData.quote.currency,
          exchangeName: analysisData.quote.exchangeName,
        }
      : quotesBySymbol[ticker] ?? null;

  const activeEntry = watchlist.find((w) => w.symbol === ticker);
  const liveHistory = Array.isArray(analysisData?.history) ? analysisData.history : [];
  const hasLiveChart = liveHistory.length >= 2;

  const stockChartConfig: ChartConfig | null = React.useMemo(() => {
    if (!hasLiveChart) return null;
    const chartTicker = analysisData?.ticker || ticker;
    return {
      type: "candlestick",
      title: `${chartTicker} Live Market Action (OHLC)`,
      description: "Real Yahoo Finance Daily OHLC Bars",
      unit: getCurrencySymbol(activeQuote?.currency),
      data: liveHistory,
    };
  }, [ticker, analysisData?.ticker, hasLiveChart, liveHistory, activeQuote?.currency]);

  const handleSavePosition = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanSym = ticker.trim().toUpperCase();
    if (!cleanSym) return;
    const shares = Math.max(0, Number.parseFloat(sharesInput) || 0);
    const fallbackBasis = activeQuote?.price ?? 0;
    const parsedBasis = Number.parseFloat(costBasisInput);
    const costBasis = Number.isFinite(parsedBasis) && parsedBasis > 0 ? parsedBasis : fallbackBasis;

    setWatchlist((prev) => {
      const idx = prev.findIndex((item) => item.symbol === cleanSym);
      if (idx >= 0) {
        const next = [...prev];
        next[idx] = { symbol: cleanSym, shares, costBasis };
        return next;
      }
      return [{ symbol: cleanSym, shares, costBasis }, ...prev];
    });
    if (!quotesBySymbol[cleanSym]) {
      refreshWatchlistQuotes([cleanSym]);
    }
  };

  const handleRemoveWatchlist = (sym: string) => {
    setWatchlist((prev) => prev.filter((w) => w.symbol !== sym));
  };

  const trackedByCurrency = watchlist.reduce(
    (acc, item) => {
      const q = quotesBySymbol[item.symbol];
      if (!q || item.shares <= 0) return acc;
      const ccy = (q.currency || "USD").toUpperCase();
      const marketVal = item.shares * q.price;
      const costVal = item.shares * (item.costBasis > 0 ? item.costBasis : q.price);
      if (!acc[ccy]) acc[ccy] = { marketValue: 0, costValue: 0, count: 0 };
      acc[ccy].marketValue += marketVal;
      acc[ccy].costValue += costVal;
      acc[ccy].count += 1;
      return acc;
    },
    {} as Record<string, { marketValue: number; costValue: number; count: number }>
  );

  const currencyKeys = Object.keys(trackedByCurrency);
  const primaryCurrency = currencyKeys.length === 1 ? currencyKeys[0] : currencyKeys[0] || "USD";
  const primaryTotals = trackedByCurrency[primaryCurrency] || { marketValue: 0, costValue: 0, count: 0 };
  const isMixedCurrencies = currencyKeys.length > 1;
  const unrealizedPnl = primaryTotals.marketValue - primaryTotals.costValue;
  const unrealizedPct =
    primaryTotals.costValue > 0 ? (unrealizedPnl / primaryTotals.costValue) * 100 : 0;

  return (
    <div className="p-3 sm:p-6 w-full max-w-7xl mx-auto space-y-6 min-w-0">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-200 dark:border-slate-800">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="p-1.5 rounded-lg bg-emerald-50 dark:bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-500/20">
              <TrendingUp className="w-5 h-5" />
            </span>
            <h1 className="text-xl font-bold text-slate-900 dark:text-slate-100">
              Live Stock Market &amp; Watchlist Quant
            </h1>
            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded text-[10px] font-bold bg-amber-50 dark:bg-amber-500/10 text-amber-800 dark:text-amber-300 border border-amber-300 dark:border-amber-500/30">
              Made in India • Aryan Sharma
            </span>
          </div>
          <p className="text-xs text-slate-600 dark:text-slate-400 mt-1">
            Real-time Yahoo Finance market quotes, OHLCV charts, Search-grounded catalysts, and live watchlist valuation.
          </p>
        </div>

        {/* Live Watchlist Summary Card */}
        <div className="flex items-center gap-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 px-4 py-2 rounded-xl text-xs tabular-nums shadow-sm dark:shadow-none">
          <div>
            <span className="text-slate-500 dark:text-slate-400 block text-[10px]">
              {isMixedCurrencies ? "Tracked Value (By Currency):" : "Tracked Equity Value:"}
            </span>
            {isMixedCurrencies ? (
              <span className="font-bold text-emerald-700 dark:text-emerald-300 font-mono text-xs">
                {currencyKeys.map((ccy) => formatPriceWithCurrency(trackedByCurrency[ccy].marketValue, ccy)).join(" · ")}
              </span>
            ) : (
              <span className="font-bold text-emerald-700 dark:text-emerald-300 font-mono text-sm">
                {formatPriceWithCurrency(primaryTotals.marketValue, primaryCurrency)}
              </span>
            )}
          </div>
          {!isMixedCurrencies && (
            <div className="pl-3 border-l border-slate-200 dark:border-slate-800">
              <span className="text-slate-500 dark:text-slate-400 block text-[10px]">Unrealized P&amp;L:</span>
              <span
                className={`font-bold font-mono text-xs ${
                  unrealizedPnl > 0 ? "text-emerald-700 dark:text-emerald-300" : unrealizedPnl < 0 ? "text-rose-700 dark:text-rose-300" : "text-slate-700 dark:text-slate-300"
                }`}
              >
                {unrealizedPnl >= 0 ? "+" : "-"}
                {formatPriceWithCurrency(Math.abs(unrealizedPnl), primaryCurrency)}
                {primaryTotals.costValue > 0 ? ` (${unrealizedPct >= 0 ? "+" : ""}${unrealizedPct.toFixed(2)}%)` : ""}
              </span>
            </div>
          )}
        </div>
      </div>

      {/* Live Market Telemetry Notice */}
      <div
        data-testid="stock-disclaimer"
        className="px-3.5 py-2.5 rounded-xl bg-amber-50 dark:bg-amber-500/10 border border-amber-300 dark:border-amber-500/30 text-[11px] text-amber-900 dark:text-amber-200 flex items-start gap-2 leading-relaxed"
      >
        <AlertCircle className="w-3.5 h-3.5 text-amber-600 dark:text-amber-300 shrink-0 mt-0.5" />
        <span>
          <strong>Live Market Telemetry Notice:</strong> Market prices and OHLC bars are fetched live from Yahoo Finance (quotes may reflect exchange delay). Watchlist positions compute live valuations locally for informational research—not financial advice or brokerage execution.
        </span>
      </div>

      {/* Ticker Search & Popular Chips */}
      <div className="flex flex-wrap items-center justify-between gap-3 bg-white dark:bg-slate-900/90 border border-slate-200 dark:border-slate-800 p-4 rounded-2xl shadow-sm dark:shadow-none">
        <div className="flex flex-wrap items-center gap-2">
          {popularTickers.map((t) => (
            <button
              key={t}
              onClick={() => handleAnalyzeStock(t)}
              className={`px-3 py-1 rounded-lg text-xs font-bold transition-colors border ${
                ticker === t
                  ? "bg-emerald-50 dark:bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 border-emerald-300 dark:border-emerald-500/40"
                  : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white border-slate-200 dark:border-slate-700"
              }`}
            >
              {t}
            </button>
          ))}
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            handleAnalyzeStock(searchInput);
          }}
          className="flex items-center gap-2"
        >
          <div className="relative">
            <Search className="w-4 h-4 absolute left-3 top-2.5 text-slate-400 dark:text-slate-500" />
            <input
              type="text"
              name="ticker"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value.toUpperCase())}
              placeholder="Enter ticker (e.g. MSFT)..."
              className="pl-9 pr-3 py-1.5 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 text-xs uppercase font-bold focus:outline-none focus:border-emerald-500"
            />
          </div>
          <button
            type="submit"
            disabled={loading}
            className="px-4 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-semibold text-xs flex items-center gap-1.5"
          >
            {loading ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <Activity className="w-3.5 h-3.5" />}
            <span>Analyze</span>
          </button>
        </form>
      </div>

      {/* Grid: Live Watchlist & Quote Telemetry + Search-Grounded Intelligence */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="space-y-4">
          {/* Active Quote Telemetry & Real Holdings Tracker */}
          <div className="bg-white dark:bg-slate-900/90 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 space-y-4 shadow-sm dark:shadow-none">
            <div className="flex items-center justify-between pb-2 border-b border-slate-200 dark:border-slate-800">
              <span className="font-bold text-xs text-emerald-700 dark:text-emerald-400 uppercase tracking-wider">
                Live Quote Telemetry: {ticker}
              </span>
              <span className="font-mono tabular-nums text-xs font-bold text-slate-900 dark:text-slate-100">
                {activeQuote && activeQuote.price > 0
                  ? `${activeQuote.currency || "USD"} ${formatPriceWithCurrency(activeQuote.price, activeQuote.currency)}`
                  : "Quote unavailable"}
              </span>
            </div>

            <div className="space-y-2.5 text-xs tabular-nums">
              <div className="flex justify-between">
                <span className="text-slate-500 dark:text-slate-400">Intraday Change:</span>
                <span
                  className={`font-mono font-bold ${
                    (activeQuote?.changePercent ?? 0) > 0
                      ? "text-emerald-700 dark:text-emerald-300"
                      : (activeQuote?.changePercent ?? 0) < 0
                      ? "text-rose-700 dark:text-rose-300"
                      : "text-slate-700 dark:text-slate-300"
                  }`}
                >
                  {typeof activeQuote?.changePercent === "number"
                    ? `${activeQuote.changePercent >= 0 ? "+" : ""}${activeQuote.changePercent.toFixed(2)}%`
                    : "N/A"}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500 dark:text-slate-400">Day Range:</span>
                <span className="font-mono text-slate-800 dark:text-slate-200">
                  {typeof activeQuote?.dayLow === "number" && typeof activeQuote?.dayHigh === "number"
                    ? `${formatPriceWithCurrency(activeQuote.dayLow, activeQuote.currency)} – ${formatPriceWithCurrency(activeQuote.dayHigh, activeQuote.currency)}`
                    : "N/A"}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500 dark:text-slate-400">Prev Close:</span>
                <span className="font-mono text-slate-800 dark:text-slate-200">
                  {typeof activeQuote?.prevClose === "number" ? formatPriceWithCurrency(activeQuote.prevClose, activeQuote.currency) : "N/A"}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500 dark:text-slate-400">Your Tracked Shares:</span>
                <span className="font-mono font-bold text-emerald-700 dark:text-emerald-300">
                  {activeEntry ? `${activeEntry.shares} sh` : "Not in watchlist"}
                </span>
              </div>
            </div>

            {/* Real Watchlist / Position Form */}
            <form onSubmit={handleSavePosition} className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-2.5">
              <div className="grid grid-cols-2 gap-2 text-xs">
                <label className="space-y-1">
                  <span className="text-[10px] text-slate-500 dark:text-slate-400 block">Shares Held (Optional)</span>
                  <input
                    type="number"
                    min="0"
                    step="any"
                    value={sharesInput}
                    onChange={(e) => setSharesInput(e.target.value)}
                    placeholder="0"
                    className="w-full px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 font-mono text-xs focus:outline-none focus:border-emerald-500"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-[10px] text-slate-500 dark:text-slate-400 block">
                    Cost Basis ({getCurrencySymbol(activeQuote?.currency).trim() || activeQuote?.currency || "USD"})
                  </span>
                  <input
                    type="number"
                    min="0"
                    step="any"
                    value={costBasisInput}
                    onChange={(e) => setCostBasisInput(e.target.value)}
                    placeholder={activeQuote?.price ? activeQuote.price.toFixed(2) : "0.00"}
                    className="w-full px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 font-mono text-xs focus:outline-none focus:border-emerald-500"
                  />
                </label>
              </div>
              <button
                type="submit"
                className="w-full py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs flex items-center justify-center gap-1.5 transition"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{activeEntry ? `Update ${ticker} in Watchlist` : `Add ${ticker} to Live Watchlist`}</span>
              </button>
            </form>
          </div>

          {/* Live Watchlist Summary */}
          <div className="bg-white dark:bg-slate-900/90 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 space-y-3 shadow-sm dark:shadow-none">
            <div className="flex items-center justify-between gap-2">
              <h4 className="font-bold text-xs text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                <PieChart className="w-4 h-4 text-cyan-600 dark:text-cyan-400" />
                Live Market Watchlist ({watchlist.length})
              </h4>
              <button
                type="button"
                onClick={() => refreshWatchlistQuotes()}
                disabled={refreshingWatchlist}
                className="px-2 py-1 rounded bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-[10px] font-semibold text-cyan-700 dark:text-cyan-300 border border-slate-200 dark:border-slate-700 flex items-center gap-1 disabled:opacity-50"
              >
                <RefreshCw className={`w-3 h-3 ${refreshingWatchlist ? "animate-spin" : ""}`} />
                Refresh
              </button>
            </div>
            <div className="space-y-2 text-xs tabular-nums">
              {watchlist.length === 0 ? (
                <p className="text-[11px] text-slate-500 dark:text-slate-400 py-3 text-center">
                  Watchlist empty. Search a ticker and add it above.
                </p>
              ) : (
                watchlist.map((item) => {
                  const q = quotesBySymbol[item.symbol];
                  const val = q && item.shares > 0 ? item.shares * q.price : null;
                  return (
                    <div
                      key={item.symbol}
                      className="flex items-center justify-between gap-2 p-2.5 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700/60"
                    >
                      <button
                        type="button"
                        onClick={() => handleAnalyzeStock(item.symbol)}
                        className="text-left min-w-0 flex-1"
                      >
                        <span className="font-bold text-slate-900 dark:text-slate-100 block">{item.symbol}</span>
                        <span className="text-slate-500 dark:text-slate-400 block text-[10px]">
                          {q ? formatPriceWithCurrency(q.price, q.currency) : "Loading quote..."}
                          {typeof q?.changePercent === "number"
                            ? ` (${q.changePercent >= 0 ? "+" : ""}${q.changePercent.toFixed(2)}%)`
                            : ""}
                          {item.shares > 0 ? ` • ${item.shares} sh` : ""}
                        </span>
                      </button>
                      <div className="flex items-center gap-2 shrink-0">
                        {val !== null && (
                          <span className="font-bold text-emerald-700 dark:text-emerald-300 font-mono">
                            {formatPriceWithCurrency(val, q?.currency)}
                          </span>
                        )}
                        <button
                          type="button"
                          onClick={() => handleRemoveWatchlist(item.symbol)}
                          aria-label={`Remove ${item.symbol} from watchlist`}
                          className="p-1 rounded hover:bg-rose-500/20 text-slate-400 hover:text-rose-600 dark:hover:text-rose-300 transition"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>

        {/* Live Search-Grounded Financial Intelligence */}
        <div className="lg:col-span-2 bg-white dark:bg-slate-900/90 rounded-2xl border border-slate-200 dark:border-slate-800 p-6 space-y-4 shadow-sm dark:shadow-none">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-200 dark:border-slate-800">
            <h3 className="font-bold text-sm text-slate-900 dark:text-slate-100 flex items-center gap-2">
              <Activity className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
              Real-Time Search Grounded Analysis: {analysisData?.ticker || ticker}
            </h3>
            <DataFreshnessBadge
              status={deriveFreshnessStatus({
                isLoading: loading,
                hasError: Boolean(error),
                isLive: Boolean(analysisData),
                lastRetrievedAt,
              })}
              source="Yahoo Finance OHLCV & Quotes"
              lastRetrievedAt={lastRetrievedAt}
              error={error}
              onRefresh={() => handleAnalyzeStock()}
              isRefreshing={loading}
            />
          </div>

          {error && (
            <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/30 text-rose-700 dark:text-rose-300 text-xs flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{error}</span>
              </div>
              <button
                type="button"
                onClick={() => handleAnalyzeStock()}
                className="px-2.5 py-1 rounded bg-rose-100 dark:bg-rose-500/20 hover:bg-rose-200 dark:hover:bg-rose-500/30 font-semibold"
              >
                Retry
              </button>
            </div>
          )}

          {loading ? (
            <div className="flex items-center justify-center py-16 gap-3 text-xs text-emerald-700 dark:text-emerald-300">
              <RefreshCw className="w-5 h-5 animate-spin" />
              <span>Querying financial data &amp; grounding market catalysts...</span>
            </div>
          ) : analysisData ? (
            <div className="space-y-4">
              {stockChartConfig ? (
                <ChartRenderer config={stockChartConfig} />
              ) : (
                <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600 dark:text-slate-400">
                  <span>
                    {activeQuote && activeQuote.price > 0
                      ? `Live quote for ${analysisData.ticker || ticker}: ${formatPriceWithCurrency(activeQuote.price, activeQuote.currency)} (${activeQuote.exchangeName || "Live Exchange"}). Multi-day OHLC candlestick bars unavailable from secondary quote feed.`
                      : `Historical OHLC candlestick feed unavailable for ${analysisData.ticker || ticker} right now.`}
                  </span>
                  <button
                    type="button"
                    onClick={() => handleAnalyzeStock(analysisData.ticker || ticker)}
                    className="px-2.5 py-1 rounded bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-emerald-700 dark:text-emerald-300 border border-slate-300 dark:border-slate-700 font-semibold"
                  >
                    Retry Chart
                  </button>
                </div>
              )}

              <div className="text-xs text-slate-700 dark:text-slate-200 leading-relaxed font-sans space-y-3">
                <SimpleMarkdownBlock text={analysisData.analysis} />
              </div>

              {analysisData.sources && analysisData.sources.length > 0 && (
                <div className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-1.5">
                  <p className="text-[11px] font-bold text-emerald-700 dark:text-emerald-400">Cited Market Intelligence Sources:</p>
                  <div className="flex flex-wrap gap-2">
                    {analysisData.sources.map((src: any, i: number) => (
                      <a
                        key={i}
                        href={src.uri}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 text-[11px] px-2.5 py-1 rounded bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 hover:text-emerald-700 dark:hover:text-emerald-300 border border-slate-200 dark:border-slate-700 transition-colors"
                      >
                        <span className="truncate max-w-[240px]">{src.title}</span>
                        <ExternalLink className="w-2.5 h-2.5" />
                      </a>
                    ))}
                  </div>
                </div>
              )}
            </div>
          ) : (
            <p className="text-xs text-slate-500 py-12 text-center">Select or enter a ticker to inspect real-time financial intelligence.</p>
          )}
        </div>
      </div>
    </div>
  );
};
