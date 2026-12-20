import test from "node:test";
import assert from "node:assert/strict";
import {
  detectFinancialTicker,
  filterRelevantRssItems,
  mergeUniqueSources,
  parseNominatimPlaces,
  parsePhotonPlaces,
  parseWikipediaGeoPlaces,
  parseWikipediaSearchGeoPlaces,
  shouldSkipWikipediaForNewsQuery,
  shouldUseSearchGrounding,
} from "./liveWebGrounding.ts";
import { extractSearchSubQueries, extractWeatherLocationQuery, stripHtml } from "./telemetryFetcher.ts";

test("shouldUseSearchGrounding enables Google & WWW grounding across all non-empty prompts unless disabled", () => {
  assert.equal(shouldUseSearchGrounding(""), false);
  assert.equal(shouldUseSearchGrounding("   "), false);
  assert.equal(shouldUseSearchGrounding("Hello there", false), false);

  assert.equal(shouldUseSearchGrounding("What is 17 multiplied by 19? Answer concisely in one sentence."), true);
  assert.equal(shouldUseSearchGrounding("125 * 48"), true);
  assert.equal(shouldUseSearchGrounding("Hello there"), true);
  assert.equal(shouldUseSearchGrounding("Say OK in two words"), true);
  assert.equal(shouldUseSearchGrounding("Count 1 to 3"), true);
  assert.equal(shouldUseSearchGrounding("Translate Hello to Spanish"), true);
  assert.equal(shouldUseSearchGrounding("Write a TypeScript function to sort an array"), true);
});

test("shouldUseSearchGrounding enables search for live facts and market queries", () => {
  assert.equal(shouldUseSearchGrounding("What is the latest NVDA stock price today?"), true);
  assert.equal(shouldUseSearchGrounding("Current weather in Paris right now"), true);
  assert.equal(shouldUseSearchGrounding("Who won the Formula 1 championship in 2026?"), true);
  assert.equal(shouldUseSearchGrounding("Say what the latest NVIDIA stock price is today"), true);
});

test("filterRelevantRssItems keeps topic-matched items and removes off-topic RSS noise", () => {
  const { headlines, sources } = filterRelevantRssItems(
    "Count quantum computing error correction",
    [
      "New quantum error correction benchmark published by researchers",
      "Marion County debates municipal parking fees",
    ],
    [
      { title: "Nature - Quantum error correction breakthrough", uri: "https://example.com/quantum" },
      { title: "Local Gazette - Marion County parking fees", uri: "https://example.com/parking" },
    ]
  );

  assert.equal(headlines.length, 1);
  assert.equal(sources.length, 1);
  assert.equal(sources[0].uri, "https://example.com/quantum");
});

test("extractWeatherLocationQuery parses queried cities cleanly without defaulting to Delhi", () => {
  assert.equal(extractWeatherLocationQuery("What is the current weather in Pune, India?"), "Pune");
  assert.equal(extractWeatherLocationQuery("Weather forecast for Zurich tomorrow"), "Zurich");
  assert.equal(extractWeatherLocationQuery("San Francisco weather today"), "San Francisco");
  assert.equal(extractWeatherLocationQuery("What's the weather right now?"), null);
});

test("stripHtml removes markup and decodes named and numeric HTML entities cleanly", () => {
  assert.equal(
    stripHtml("<a href='https://x.com'>Donald Trump&#039;s &amp; Spain&#x27;s win</a>"),
    "Donald Trump's & Spain's win"
  );
  assert.equal(stripHtml("<![CDATA[Tech &ndash; AI Update]]>"), "Tech – AI Update");
});

test("extractSearchSubQueries splits compound questions and strips instruction blocks", () => {
  const compound = extractSearchSubQueries("Who won the 2026 FIFA World Cup and who is the US President right now?");
  assert.deepEqual(compound, [
    "Who won the 2026 FIFA World Cup",
    "who is the US President",
  ]);

  const briefing = extractSearchSubQueries(
    "Generate a concise, factual Daily Executive Briefing for today (2026-11-20) grounded strictly in today's verified live headlines and updates on: Google AI & global markets.\nOrganize into 4 crisp sections:\n1. AI"
  );
  assert.equal(briefing[0], "Google AI & global markets.");

  const deepResearch = extractSearchSubQueries(
    "Conduct a comprehensive, citation-backed Deep Research report on: Current status of Artemis program\nInclude structured findings, primary evidence, quantitative context, and open questions."
  );
  assert.equal(deepResearch[0], "Current status of Artemis program");
});

test("mergeUniqueSources deduplicates citation URLs cleanly", () => {
  const merged = mergeUniqueSources(
    [{ title: "FIFA", uri: "https://fifa.com/worldcup" }],
    [
      { title: "Duplicate", uri: "https://fifa.com/worldcup" },
      { title: "Reuters", uri: "https://reuters.com/sports" },
    ]
  );
  assert.equal(merged.length, 2);
  assert.equal(merged[0].title, "FIFA");
  assert.equal(merged[1].uri, "https://reuters.com/sports");
});

test("parseNominatimPlaces and parseWikipediaGeoPlaces extract valid Google Maps place links", () => {
  const osmPlaces = parseNominatimPlaces([
    {
      place_id: 101,
      name: "Tokyo Tower",
      display_name: "Tokyo Tower, Shiba-koen, Minato, Tokyo, Japan",
      lat: "35.6585805",
      lon: "139.7454329",
      class: "tourism",
      type: "attraction",
    },
    { display_name: "Invalid coords", lat: "NaN", lon: "0" },
  ]);
  assert.equal(osmPlaces.length, 1);
  assert.equal(osmPlaces[0].title, "Tokyo Tower");
  assert.equal(osmPlaces[0].uri, "https://www.google.com/maps/search/?api=1&query=35.65858,139.74543");
  assert.match(osmPlaces[0].reviewSnippets?.[0] || "", /tourism \/ attraction/);

  const wikiPlaces = parseWikipediaGeoPlaces({
    query: {
      geosearch: [{ pageid: 42, title: "Zojo-ji", lat: 35.6574, lon: 139.7482, dist: 310.4 }],
    },
  });
  assert.equal(wikiPlaces.length, 1);
  assert.equal(wikiPlaces[0].title, "Zojo-ji");
  assert.match(wikiPlaces[0].uri, /^https:\/\/www\.google\.com\/maps\/search\/\?api=1&query=Zojo-ji/);
  assert.match(wikiPlaces[0].reviewSnippets?.[0] || "", /310m away/);

  const photonPlaces = parsePhotonPlaces({
    features: [
      {
        properties: {
          osm_id: 9001,
          name: "Tokyo Tower",
          street: "Shiba-koen",
          city: "Tokyo",
          country: "Japan",
          osm_key: "tourism",
          osm_value: "attraction",
        },
        geometry: { coordinates: [139.7454329, 35.6585805] },
      },
    ],
  });
  assert.equal(photonPlaces.length, 1);
  assert.equal(photonPlaces[0].placeId, "photon-9001");
  assert.equal(photonPlaces[0].uri, "https://www.google.com/maps/search/?api=1&query=35.65858,139.74543");

  const wikiSearchPlaces = parseWikipediaSearchGeoPlaces({
    query: {
      pages: {
        "123": {
          pageid: 123,
          index: 1,
          title: "Tokyo Tower",
          coordinates: [{ lat: 35.6586, lon: 139.7454 }],
          extract: "Communications and observation tower in Minato, Tokyo.",
        },
      },
    },
  });
  assert.equal(wikiSearchPlaces.length, 1);
  assert.equal(wikiSearchPlaces[0].title, "Tokyo Tower");
  assert.match(wikiSearchPlaces[0].reviewSnippets?.[0] || "", /observation tower/i);
});

test("detectFinancialTicker avoids false positives on Google Search prompts while matching real stock queries", () => {
  assert.equal(detectFinancialTicker("Summarize Mars exploration via Google Search"), null);
  assert.equal(detectFinancialTicker("Check Google Maps traffic to Mumbai Central"), null);
  assert.equal(detectFinancialTicker("What is meta analysis in clinical research?"), null);
  assert.equal(detectFinancialTicker("Apple pie recipe steps"), null);

  assert.equal(detectFinancialTicker("Perform a financial analysis of stock ticker NVDA"), "NVDA");
  assert.equal(detectFinancialTicker("What is the Google stock price today?"), "GOOGL");
  assert.equal(detectFinancialTicker("Check $AAPL earnings outlook"), "AAPL");
  assert.equal(detectFinancialTicker("Bitcoin price live"), "BTC-USD");
});

test("shouldSkipWikipediaForNewsQuery skips encyclopedia extracts for breaking news and live deal/coupon queries", () => {
  assert.equal(shouldSkipWikipediaForNewsQuery("Summarize the top breaking news headlines today"), true);
  assert.equal(shouldSkipWikipediaForNewsQuery("Search for currently active promotions, retail pricing, and verified discount listings for iPhone 16"), true);
  assert.equal(shouldSkipWikipediaForNewsQuery("Who is Albert Einstein?"), false);
  assert.equal(shouldSkipWikipediaForNewsQuery("History of quantum mechanics"), false);
});


