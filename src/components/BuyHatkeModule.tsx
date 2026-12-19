import React, { useState, useEffect, useMemo } from "react";
import {
  Tag,
  Search,
  ExternalLink,
  Copy,
  Check,
  Percent,
  RefreshCw,
  ShoppingBag,
  AlertCircle,
  BookmarkPlus,
  Trash2,
  Bell,
} from "lucide-react";
import { MERCHANT_SCOUT_CARDS, extractCouponCodes } from "../lib/dealUtils";
import { sanitizeWishlistItem } from "../lib/dashboardUtils";
import { DataFreshnessBadge } from "./visual/DataFreshnessBadge";
import { deriveFreshnessStatus } from "../lib/freshnessUtils";
import { SimpleMarkdownBlock } from "./SimpleMarkdownBlock";
import { useFirebase } from "../lib/FirebaseContext";

export const BuyHatkeModule: React.FC = () => {
  const { user, wishlist, saveWishlistItem, removeWishlistItem } = useFirebase();
  const [query, setQuery] = useState("Apple MacBook Air M4 and Sony WH-1000XM5 discount promo codes");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [dealResults, setDealResults] = useState<any>(null);
  const [lastRetrievedAt, setLastRetrievedAt] = useState<number | null>(null);
  const [copiedCode, setCopiedCode] = useState<string | null>(null);

  const [watchStore, setWatchStore] = useState("Multi-Retailer");
  const [watchTargetPrice, setWatchTargetPrice] = useState("");
  const [watchSavedBanner, setWatchSavedBanner] = useState<string | null>(null);

  const categories = [
    "Laptops & MacBooks",
    "Smartphones & iPhones",
    "Sony & Bose Headphones",
    "Cloud Software & AI Tools",
    "Gaming Consoles & GPUs",
  ];

  const handleSearchDeals = async (searchQuery = query) => {
    if (!searchQuery.trim() || loading) return;
    setLoading(true);
    setError(null);

    try {
      const res = await fetch("/api/deal-search", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ query: searchQuery }),
      });
      if (!res.ok) {
        const errBody = await res.json().catch(() => ({}));
        throw new Error(errBody.error || `Deal search error (${res.status})`);
      }
      const data = await res.json();
      setDealResults(data);
      setLastRetrievedAt(Date.now());
    } catch (e: any) {
      console.error(e);
      setError(e?.message || "Failed to fetch live deal search results.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    handleSearchDeals();
  }, []);

  const extractedCodes = useMemo(
    () => extractCouponCodes(dealResults?.results || ""),
    [dealResults?.results]
  );

  const handleCopy = (code: string) => {
    navigator.clipboard.writeText(code);
    setCopiedCode(code);
    setTimeout(() => setCopiedCode(null), 2000);
  };

  const handleSaveToWishlist = () => {
    const cleanQuery = query.trim();
    if (!cleanQuery) return;
    const item = sanitizeWishlistItem({
      title: cleanQuery,
      store: watchStore,
      targetPrice: watchTargetPrice || "Best Verified Offer",
      searchQuery: cleanQuery,
    });
    void saveWishlistItem(item);
    setWatchTargetPrice("");
    setWatchSavedBanner(
      user
        ? `Saved "${item.title.slice(0, 48)}" to Google Firebase Cloud Watchlist.`
        : `Saved "${item.title.slice(0, 48)}" locally (sign in with Google for cloud sync).`
    );
    setTimeout(() => setWatchSavedBanner(null), 3500);
  };

  const handleRemoveWishlistItem = (id: string) => {
    void removeWishlistItem(id);
  };

  return (
    <div className="p-4 sm:p-6 max-w-7xl mx-auto space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-200 dark:border-slate-800">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="p-1.5 rounded-lg bg-orange-500/10 text-orange-600 dark:text-orange-400 border border-orange-500/20">
              <Tag className="w-5 h-5" />
            </span>
            <h1 className="text-xl font-bold text-slate-900 dark:text-slate-100">
              BuyHatke Deals, Price Watch &amp; Coupon Scout
            </h1>
          </div>
          <p className="text-xs text-slate-600 dark:text-slate-400 mt-1">
            Live discount discovery via Google Search Grounding with persistent local wishlist alerts. Verify final checkout pricing on the merchant storefront.
          </p>
        </div>

        {/* Category Chips */}
        <div className="flex flex-wrap items-center gap-1.5">
          {categories.map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => {
                setQuery(`${cat} deals bank offers`);
                handleSearchDeals(`${cat} deals bank offers`);
              }}
              className="px-2.5 py-1 rounded-md bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200 border border-slate-200 dark:border-slate-800 text-[11px] font-medium transition-colors"
            >
              {cat}
            </button>
          ))}
        </div>
      </div>

      {/* Search Input & Save Alert Bar */}
      <div className="bg-white dark:bg-slate-900/90 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 shadow-sm space-y-3">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            handleSearchDeals();
          }}
          className="flex flex-wrap items-center gap-3"
        >
          <div className="flex-1 min-w-[240px] relative">
            <Search className="w-4 h-4 absolute left-3 top-3 text-slate-400 dark:text-slate-500" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              aria-label="Search deals query"
              placeholder="Search product, brand, or store for active discount offers..."
              className="w-full pl-9 pr-4 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-slate-900 dark:text-slate-100 placeholder-slate-400 dark:placeholder-slate-500 text-xs focus:outline-none focus:border-orange-500"
            />
          </div>

          <button
            type="submit"
            disabled={loading || !query.trim()}
            className="px-5 py-2 rounded-xl bg-orange-600 hover:bg-orange-500 text-white font-semibold text-xs disabled:opacity-50 flex items-center gap-1.5 whitespace-nowrap transition-colors"
          >
            {loading ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <Percent className="w-3.5 h-3.5" />}
            <span>Scout Verified Deals</span>
          </button>
        </form>

        {/* Save to Persistent Watchlist Row */}
        <div className="pt-3 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center gap-2 text-xs">
          <select
            aria-label="Preferred merchant"
            value={watchStore}
            onChange={(e) => setWatchStore(e.target.value)}
            className="px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-200"
          >
            <option value="Multi-Retailer">Multi-Retailer</option>
            <option value="Amazon">Amazon</option>
            <option value="Flipkart">Flipkart</option>
            <option value="Best Buy">Best Buy</option>
            <option value="Apple Store">Apple Store</option>
          </select>

          <input
            type="text"
            value={watchTargetPrice}
            onChange={(e) => setWatchTargetPrice(e.target.value)}
            aria-label="Target alert price"
            placeholder="Target alert price (e.g. $899 or ₹75,000)"
            className="flex-1 min-w-[180px] px-3 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 placeholder-slate-400 text-xs"
          />

          <button
            type="button"
            onClick={handleSaveToWishlist}
            disabled={!query.trim()}
            className="px-3.5 py-1.5 rounded-lg bg-slate-900 dark:bg-slate-800 hover:bg-slate-800 dark:hover:bg-slate-700 text-white dark:text-orange-300 border border-slate-700 font-semibold flex items-center gap-1.5 whitespace-nowrap disabled:opacity-50"
          >
            <BookmarkPlus className="w-3.5 h-3.5" />
            <span>Save to Watchlist</span>
          </button>
        </div>

        {watchSavedBanner && (
          <div className="text-xs font-medium text-emerald-600 dark:text-emerald-400">
            {watchSavedBanner}
          </div>
        )}
      </div>

      {/* Saved Watchlist & Price Alerts */}
      {wishlist.length > 0 && (
        <div className="bg-white dark:bg-slate-900/90 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 space-y-3">
          <div className="flex items-center justify-between pb-2 border-b border-slate-200 dark:border-slate-800">
            <div className="flex items-center gap-2">
              <Bell className="w-4 h-4 text-orange-500" />
              <h2 className="font-bold text-sm text-slate-900 dark:text-slate-100">
                Saved Deal Watchlist ({wishlist.length})
              </h2>
            </div>
            <span className="text-[11px] text-slate-500 dark:text-slate-400">
              {user
                ? "Synced via Google Firebase Firestore • Click Check Live Offers to re-scout"
                : "Local Cache (Sign in with Google for Cloud Sync) • Click Check Live Offers"}
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
            {wishlist.map((item) => (
              <div
                key={item.id}
                className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 flex flex-col justify-between gap-2"
              >
                <div>
                  <div className="font-bold text-slate-900 dark:text-slate-100 truncate">
                    {item.title}
                  </div>
                  <div className="text-[11px] text-slate-600 dark:text-slate-400 mt-0.5 flex items-center justify-between gap-2">
                    <span>{item.store}</span>
                    <span className="font-mono font-semibold text-orange-600 dark:text-orange-300">
                      Target: {item.targetPrice}
                    </span>
                  </div>
                </div>

                <div className="flex items-center justify-between pt-2 border-t border-slate-200 dark:border-slate-800">
                  <button
                    type="button"
                    onClick={() => {
                      setQuery(item.searchQuery);
                      handleSearchDeals(item.searchQuery);
                    }}
                    className="text-[11px] font-semibold text-cyan-600 dark:text-cyan-400 hover:underline"
                  >
                    Check Live Offers
                  </button>
                  <button
                    type="button"
                    onClick={() => handleRemoveWishlistItem(item.id)}
                    aria-label={`Remove ${item.title} from watchlist`}
                    className="p-1 text-slate-400 hover:text-rose-500 rounded"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Merchant Deal Scout Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
        {MERCHANT_SCOUT_CARDS.map((item) => (
          <div
            key={item.id}
            className="p-3.5 rounded-xl bg-white dark:bg-slate-900/80 border border-slate-200 dark:border-slate-800 flex flex-col justify-between space-y-2.5"
          >
            <div>
              <span className="font-bold text-slate-900 dark:text-slate-200 block">{item.store}</span>
              <span className="text-[11px] text-orange-600 dark:text-orange-300 mt-0.5 block">{item.perk}</span>
            </div>
            <div className="flex items-center justify-between pt-2 border-t border-slate-200 dark:border-slate-800 gap-2">
              <button
                type="button"
                onClick={() => {
                  setQuery(item.searchQuery);
                  handleSearchDeals(item.searchQuery);
                }}
                disabled={loading}
                className="text-[11px] font-semibold text-orange-600 dark:text-orange-400 hover:underline transition disabled:opacity-50"
              >
                Scout Live Offers
              </button>
              <a
                href={item.merchantUrl}
                target="_blank"
                rel="noreferrer"
                className="text-[10px] text-cyan-600 dark:text-cyan-400 hover:underline flex items-center gap-1"
              >
                <span>Storefront</span>
                <ExternalLink className="w-2.5 h-2.5" />
              </a>
            </div>
          </div>
        ))}
      </div>

      {error && (
        <div className="p-3.5 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-700 dark:text-rose-300 text-xs flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
          <button
            type="button"
            onClick={() => handleSearchDeals()}
            className="px-2.5 py-1 rounded bg-rose-500/20 hover:bg-rose-500/30 font-semibold"
          >
            Retry
          </button>
        </div>
      )}

      {/* Main Grounded Results */}
      <div className="bg-white dark:bg-slate-900/90 rounded-2xl border border-slate-200 dark:border-slate-800 p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-200 dark:border-slate-800">
          <div className="flex items-center gap-2">
            <ShoppingBag className="w-4 h-4 text-orange-500" />
            <h3 className="font-bold text-sm text-slate-900 dark:text-slate-100">
              Live Grounded Deal Intel: {dealResults?.query || query}
            </h3>
          </div>
          <DataFreshnessBadge
            status={deriveFreshnessStatus({
              isLoading: loading,
              hasError: Boolean(error),
              isLive: Boolean(dealResults),
              lastRetrievedAt,
            })}
            source="Google Search Grounding Deals"
            lastRetrievedAt={lastRetrievedAt}
            error={error}
            onRefresh={() => handleSearchDeals()}
            isRefreshing={loading}
          />
        </div>

        {loading ? (
          <div className="flex items-center justify-center py-16 gap-3 text-xs text-orange-600 dark:text-orange-300">
            <RefreshCw className="w-5 h-5 animate-spin" />
            <span>Scanning store feeds &amp; coupon grounding sources...</span>
          </div>
        ) : dealResults ? (
          <div className="space-y-4">
            {extractedCodes.length > 0 && (
              <div className="flex flex-wrap items-center gap-2 p-3 rounded-xl bg-slate-50 dark:bg-slate-950/70 border border-orange-500/20 text-xs">
                <span className="font-semibold text-orange-600 dark:text-orange-300">
                  Codes Mentioned in Results:
                </span>
                {extractedCodes.map((code) => (
                  <button
                    key={code}
                    type="button"
                    onClick={() => handleCopy(code)}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 hover:border-orange-500/50 font-mono text-[11px] text-slate-800 dark:text-slate-200"
                  >
                    <span>{code}</span>
                    {copiedCode === code ? (
                      <Check className="w-3 h-3 text-emerald-500" />
                    ) : (
                      <Copy className="w-3 h-3 text-cyan-500" />
                    )}
                  </button>
                ))}
              </div>
            )}

            <div className="text-xs text-slate-800 dark:text-slate-200 leading-relaxed font-sans space-y-3">
              <SimpleMarkdownBlock text={dealResults.results} />
            </div>

            {dealResults.sources && dealResults.sources.length > 0 && (
              <div className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-1.5">
                <p className="text-[11px] font-bold text-orange-600 dark:text-orange-400">
                  Merchant &amp; Deal Sources:
                </p>
                <div className="flex flex-wrap gap-2">
                  {dealResults.sources.map((src: any, i: number) => (
                    <a
                      key={i}
                      href={src.uri}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 text-[11px] px-2.5 py-1 rounded bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700 transition-colors"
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
          <p className="text-xs text-slate-500 py-12 text-center">
            Search any product or brand above to inspect discounts.
          </p>
        )}
      </div>
    </div>
  );
};
