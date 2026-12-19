import test from "node:test";
import assert from "node:assert/strict";
import {
  resolveAlternateMarketSymbols,
  parseCnbcQuoteJson,
  parseNasdaqQuoteJson,
  parseGoogleFinanceHtml,
} from "./telemetryFetcher.ts";
import {
  normalizeMetNoForecast,
  normalizeWttrForecast,
} from "./liveTransitProvider.ts";

test("resolveAlternateMarketSymbols maps Indian NSE/BSE, UK LSE, crypto, and US symbols properly", () => {
  const infy = resolveAlternateMarketSymbols("INFY.NS");
  assert.equal(infy.cnbc, "INFY-IN");
  assert.deepEqual(infy.googleCandidates, ["INFY:NSE", "INFY:BOM"]);
  assert.equal(infy.defaultCurrency, "INR");
  assert.equal(infy.nasdaqEligible, false);

  const bom = resolveAlternateMarketSymbols("TCS.BO");
  assert.equal(bom.cnbc, "TCS-IN");
  assert.equal(bom.googleCandidates[0], "TCS:BOM");

  const tsm = resolveAlternateMarketSymbols("TSM");
  assert.equal(tsm.cnbc, "TSM");
  assert.equal(tsm.nasdaqEligible, true);
  assert.ok(tsm.googleCandidates.includes("TSM:NYSE"));
});

test("parseCnbcQuoteJson parses Indian and US equity quotes accurately", () => {
  const quote = parseCnbcQuoteJson(
    {
      FormattedQuoteResult: {
        FormattedQuote: [
          {
            symbol: "INFY-IN",
            last: "1,482.50",
            previous_day_closing: "1,460.00",
            change: "+22.50",
            change_pct: "+1.54%",
            high: "1,491.00",
            low: "1,458.20",
            currencyCode: "INR",
            exchange: "National Stock Exchange of India",
            curmktstatus: "POST_MKT",
          },
        ],
      },
    },
    "INFY.NS"
  );

  assert.ok(quote);
  assert.equal(quote?.symbol, "INFY.NS");
  assert.equal(quote?.price, 1482.5);
  assert.equal(quote?.prevClose, 1460);
  assert.equal(quote?.changePercent, 1.54);
  assert.equal(quote?.currency, "INR");
  assert.equal(quote?.isLive, true);
});

test("parseNasdaqQuoteJson and parseGoogleFinanceHtml normalize real live provider payloads", () => {
  const nasdaq = parseNasdaqQuoteJson(
    {
      data: {
        symbol: "NVDA",
        exchange: "NASDAQ-GS",
        marketStatus: "Market Closed",
        primaryData: {
          lastSalePrice: "$138.45",
          netChange: "+2.45",
          percentageChange: "+1.80%",
        },
      },
    },
    "NVDA"
  );
  assert.ok(nasdaq);
  assert.equal(nasdaq?.price, 138.45);
  assert.equal(nasdaq?.prevClose, 136);
  assert.equal(nasdaq?.currency, "USD");

  const google = parseGoogleFinanceHtml(
    `<div data-last-price="187.25" data-previous-close="185.00" data-currency-code="USD" data-exchange="NYSE"></div>`,
    "TSM"
  );
  assert.ok(google);
  assert.equal(google?.price, 187.25);
  assert.equal(google?.prevClose, 185);
  assert.equal(google?.exchangeName, "NYSE");
});

test("normalizeMetNoForecast and normalizeWttrForecast transform fallback meteorological feeds", () => {
  const met = normalizeMetNoForecast({
    properties: {
      timeseries: [
        {
          time: "2026-12-13T10:00:00Z",
          data: {
            instant: {
              details: {
                air_temperature: 2.4,
                wind_speed: 5.0,
                relative_humidity: 78,
                wind_from_direction: 190,
                ultraviolet_index_clear_sky: 0.4,
              },
            },
            next_1_hours: { details: { precipitation_amount: 0.2 } },
          },
        },
        {
          time: "2026-12-13T16:00:00Z",
          data: { instant: { details: { air_temperature: 4.1 } } },
        },
      ],
    },
  });
  assert.ok(met);
  assert.equal(met?.current.temperature_2m, 2.4);
  assert.equal(met?.current.wind_speed_10m, 18);
  assert.equal(met?.daily.temperature_2m_max[0], 4.1);

  const wttr = normalizeWttrForecast({
    current_condition: [
      {
        localObsDateTime: "2026-12-13 08:00 AM",
        temp_C: "7",
        FeelsLikeC: "4",
        humidity: "81",
        windspeedKmph: "19",
        winddirDegree: "240",
        precipMM: "0.5",
        uvIndex: "2",
      },
    ],
    weather: [{ date: "2026-12-13", maxtempC: "9", mintempC: "3" }],
  });
  assert.ok(wttr);
  assert.equal(wttr?.current.temperature_2m, 7);
  assert.equal(wttr?.current.apparent_temperature, 4);
  assert.equal(wttr?.daily.temperature_2m_max[0], 9);
});
