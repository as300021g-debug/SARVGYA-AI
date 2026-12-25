export type GlobalSourceCategoryId =
  | "maps_nav"
  | "space_earth"
  | "finance_fintech"
  | "email_comm"
  | "messaging_social"
  | "search_engines"
  | "ai_assistants"
  | "weather_climate"
  | "news_media"
  | "music_audio"
  | "video_streaming"
  | "ecommerce"
  | "transport_rides"
  | "cloud_dev"
  | "health_medical"
  | "education"
  | "digital_business_marketing";

export type GlobalSourceConnectionStatus = "LIVE_API" | "ACCOUNT_REQUIRED" | "SEARCH_OR_LINK";

export interface GlobalSourceCategory {
  id: GlobalSourceCategoryId;
  label: string;
  description: string;
}

export interface GlobalSourceEntry {
  id: string;
  name: string;
  categoryId: GlobalSourceCategoryId;
  description: string;
  url: string;
  connectionStatus: GlobalSourceConnectionStatus;
  tags?: string[];
}

export const GLOBAL_SOURCE_CATEGORIES: GlobalSourceCategory[] = [
  {
    id: "maps_nav",
    label: "Maps & Navigation",
    description: "Mapping platforms, routing APIs, and global satellite navigation (GNSS) constellations.",
  },
  {
    id: "space_earth",
    label: "Space & Earth Observation",
    description: "Space agencies, commercial launch providers, weather satellites, and Earth imagery.",
  },
  {
    id: "finance_fintech",
    label: "Finance, Stocks & Fintech",
    description: "Market data platforms, global stock exchanges, crypto trackers, and payment networks.",
  },
  {
    id: "email_comm",
    label: "Email Providers",
    description: "Consumer, encrypted, and business email services worldwide.",
  },
  {
    id: "messaging_social",
    label: "Messaging & Social Media",
    description: "Private messaging apps and global social networks.",
  },
  {
    id: "search_engines",
    label: "Search Engines",
    description: "Major global and regional web search engines.",
  },
  {
    id: "ai_assistants",
    label: "AI Models & Assistants",
    description: "Frontier foundation models, open-weight ecosystems, and voice assistants.",
  },
  {
    id: "weather_climate",
    label: "Weather & Climate",
    description: "Meteorological agencies, forecast APIs, and live wind/radar trackers.",
  },
  {
    id: "news_media",
    label: "News & Media",
    description: "Global and Indian news publications and wire services.",
  },
  {
    id: "music_audio",
    label: "Music & Audio",
    description: "Music streaming, audio hosting, and regional platforms.",
  },
  {
    id: "video_streaming",
    label: "Video & Streaming",
    description: "Video hosting, live media, and subscription streaming platforms.",
  },
  {
    id: "ecommerce",
    label: "E-commerce & Shopping",
    description: "Global and Indian online marketplaces and fashion retailers.",
  },
  {
    id: "transport_rides",
    label: "Transport & Ride Services",
    description: "Ride-hailing, bike taxis, and intercity carpooling networks.",
  },
  {
    id: "cloud_dev",
    label: "Cloud & Developer Tools",
    description: "Cloud infrastructure providers, version control, containers, and orchestration.",
  },
  {
    id: "health_medical",
    label: "Health & Medical Data",
    description: "International and Indian public health agencies and biomedical literature.",
  },
  {
    id: "education",
    label: "Education & Learning",
    description: "Online universities, MOOCs, tutoring, and exam prep platforms.",
  },
  {
    id: "digital_business_marketing",
    label: "Digital, Business & Marketing",
    description: "Core digital-service domains, business verticals, and digital marketing channels.",
  },
];

export const GLOBAL_SOURCE_ENTRIES: GlobalSourceEntry[] = [
  // 1. Maps & Navigation
  { id: "google-maps", name: "Google Maps", categoryId: "maps_nav", description: "Global mapping, turn-by-turn navigation, and live traffic.", url: "https://maps.google.com", connectionStatus: "ACCOUNT_REQUIRED", tags: ["maps", "traffic", "places"] },
  { id: "apple-maps", name: "Apple Maps", categoryId: "maps_nav", description: "Apple ecosystem mapping and navigation platform.", url: "https://maps.apple.com", connectionStatus: "SEARCH_OR_LINK", tags: ["ios", "navigation"] },
  { id: "bing-maps", name: "Bing Maps", categoryId: "maps_nav", description: "Microsoft mapping and geospatial platform.", url: "https://www.bing.com/maps", connectionStatus: "SEARCH_OR_LINK", tags: ["microsoft", "maps"] },
  { id: "openstreetmap", name: "OpenStreetMap (OSM)", categoryId: "maps_nav", description: "Community-driven open map data powering OSRM routing in this app.", url: "https://www.openstreetmap.org", connectionStatus: "LIVE_API", tags: ["osm", "osrm", "open"] },
  { id: "here-maps", name: "HERE Maps", categoryId: "maps_nav", description: "Automotive-grade location data, routing, and navigation.", url: "https://wego.here.com", connectionStatus: "SEARCH_OR_LINK", tags: ["automotive", "routing"] },
  { id: "tomtom", name: "TomTom", categoryId: "maps_nav", description: "Navigation, live traffic feeds, and mapping APIs.", url: "https://www.tomtom.com", connectionStatus: "SEARCH_OR_LINK", tags: ["traffic", "gps"] },
  { id: "mapbox", name: "Mapbox", categoryId: "maps_nav", description: "Customizable vector map rendering and location APIs.", url: "https://www.mapbox.com", connectionStatus: "SEARCH_OR_LINK", tags: ["api", "vector"] },
  { id: "gnss-gps", name: "GPS (USA)", categoryId: "maps_nav", description: "US global satellite navigation constellation.", url: "https://www.gps.gov", connectionStatus: "SEARCH_OR_LINK", tags: ["gnss", "satellite"] },
  { id: "gnss-navic", name: "NavIC (ISRO)", categoryId: "maps_nav", description: "India's regional satellite navigation system operated by ISRO.", url: "https://www.isro.gov.in/SatelliteNavigation.html", connectionStatus: "SEARCH_OR_LINK", tags: ["gnss", "india", "isro"] },
  { id: "gnss-galileo", name: "Galileo (EU)", categoryId: "maps_nav", description: "European Union high-precision global satellite navigation system.", url: "https://www.euspa.europa.eu/european-space/eu-space-programme/what-galileo", connectionStatus: "SEARCH_OR_LINK", tags: ["gnss", "eu"] },
  { id: "gnss-glonass", name: "GLONASS (Russia)", categoryId: "maps_nav", description: "Russian global satellite navigation constellation.", url: "https://glonass-iac.ru/en/", connectionStatus: "SEARCH_OR_LINK", tags: ["gnss", "russia"] },
  { id: "gnss-beidou", name: "BeiDou (China)", categoryId: "maps_nav", description: "Chinese global satellite navigation system.", url: "https://en.beidou.gov.cn", connectionStatus: "SEARCH_OR_LINK", tags: ["gnss", "china"] },

  // 2. Space, Astronomy & Earth Observation
  { id: "nasa", name: "NASA", categoryId: "space_earth", description: "US space agency; EONET natural events feed connected live in app.", url: "https://www.nasa.gov", connectionStatus: "LIVE_API", tags: ["astronomy", "eonet", "satellites"] },
  { id: "esa", name: "ESA (European Space Agency)", categoryId: "space_earth", description: "European space science; Top News RSS ingested live in KnowledgeCollector.", url: "https://www.esa.int", connectionStatus: "LIVE_API", tags: ["space", "europe", "rss"] },
  { id: "isro", name: "ISRO", categoryId: "space_earth", description: "Indian space missions, Cartosat/remote sensing (Cartosat-3 tracked via live TLE).", url: "https://www.isro.gov.in", connectionStatus: "LIVE_API", tags: ["india", "cartosat", "satellites"] },
  { id: "jaxa", name: "JAXA", categoryId: "space_earth", description: "Japan Aerospace Exploration Agency missions and research.", url: "https://global.jaxa.jp", connectionStatus: "SEARCH_OR_LINK", tags: ["japan", "space"] },
  { id: "cnsa", name: "CNSA (China)", categoryId: "space_earth", description: "China National Space Administration lunar and orbital missions.", url: "https://www.cnsa.gov.cn/english/", connectionStatus: "SEARCH_OR_LINK", tags: ["china", "space"] },
  { id: "roscosmos", name: "Roscosmos", categoryId: "space_earth", description: "Russian state space corporation and launch operations.", url: "https://en.roscosmos.ru", connectionStatus: "SEARCH_OR_LINK", tags: ["russia", "space"] },
  { id: "google-earth", name: "Google Earth", categoryId: "space_earth", description: "3D globe and satellite imagery visualization.", url: "https://earth.google.com", connectionStatus: "SEARCH_OR_LINK", tags: ["imagery", "globe"] },
  { id: "copernicus", name: "Copernicus Programme", categoryId: "space_earth", description: "EU Earth observation programme (Sentinel-2A tracked via live TLE).", url: "https://www.copernicus.eu", connectionStatus: "LIVE_API", tags: ["sentinel", "eu", "earth"] },
  { id: "noaa", name: "NOAA", categoryId: "space_earth", description: "Weather satellites, climate records, and live SWPC Kp geomagnetic index.", url: "https://www.noaa.gov", connectionStatus: "LIVE_API", tags: ["swpc", "climate", "satellites"] },
  { id: "spacex", name: "SpaceX", categoryId: "space_earth", description: "Commercial launches & news tracked live via Spaceflight News v4 & Launch Library 2.", url: "https://www.spacex.com", connectionStatus: "LIVE_API", tags: ["launch", "commercial"] },
  { id: "blue-origin", name: "Blue Origin", categoryId: "space_earth", description: "Commercial spaceflight tracked live via Spaceflight News v4 & Launch Library 2.", url: "https://www.blueorigin.com", connectionStatus: "LIVE_API", tags: ["launch", "commercial"] },
  { id: "rocket-lab", name: "Rocket Lab", categoryId: "space_earth", description: "Small/medium-lift launches tracked live via Spaceflight News v4 & Launch Library 2.", url: "https://www.rocketlabusa.com", connectionStatus: "LIVE_API", tags: ["launch", "commercial"] },
  { id: "planet-labs", name: "Planet Labs", categoryId: "space_earth", description: "High-frequency global Earth imaging satellite constellation.", url: "https://www.planet.com", connectionStatus: "SEARCH_OR_LINK", tags: ["imagery", "earth"] },
  { id: "maxar", name: "Maxar", categoryId: "space_earth", description: "High-resolution commercial satellite imagery and geospatial analytics.", url: "https://www.maxar.com", connectionStatus: "SEARCH_OR_LINK", tags: ["imagery", "geospatial"] },

  // 3. Finance, Stocks, Market Data & Fintech
  { id: "yahoo-finance", name: "Yahoo Finance", categoryId: "finance_fintech", description: "Live stock quotes and market data queried directly by this app.", url: "https://finance.yahoo.com", connectionStatus: "LIVE_API", tags: ["stocks", "quotes", "markets"] },
  { id: "google-finance", name: "Google Finance", categoryId: "finance_fintech", description: "Real-time market overview, indices, and equity charts.", url: "https://www.google.com/finance", connectionStatus: "SEARCH_OR_LINK", tags: ["stocks", "charts"] },
  { id: "bloomberg", name: "Bloomberg", categoryId: "finance_fintech", description: "Global financial news, market analytics, and terminal data.", url: "https://www.bloomberg.com", connectionStatus: "SEARCH_OR_LINK", tags: ["markets", "news"] },
  { id: "reuters-finance", name: "Reuters Markets", categoryId: "finance_fintech", description: "Global financial wire reporting and macro market updates.", url: "https://www.reuters.com/markets/", connectionStatus: "SEARCH_OR_LINK", tags: ["finance", "news"] },
  { id: "tradingview", name: "TradingView", categoryId: "finance_fintech", description: "Interactive multi-asset charting and technical analysis.", url: "https://www.tradingview.com", connectionStatus: "SEARCH_OR_LINK", tags: ["charts", "technical"] },
  { id: "morningstar", name: "Morningstar", categoryId: "finance_fintech", description: "Investment research, fund ratings, and equity fundamentals.", url: "https://www.morningstar.com", connectionStatus: "SEARCH_OR_LINK", tags: ["research", "funds"] },
  { id: "nse-india", name: "NSE India", categoryId: "finance_fintech", description: "National Stock Exchange of India (NIFTY 50, equities, derivatives).", url: "https://www.nseindia.com", connectionStatus: "SEARCH_OR_LINK", tags: ["india", "nifty", "exchange"] },
  { id: "bse-india", name: "BSE India", categoryId: "finance_fintech", description: "Bombay Stock Exchange (SENSEX and Indian corporate filings).", url: "https://www.bseindia.com", connectionStatus: "SEARCH_OR_LINK", tags: ["india", "sensex", "exchange"] },
  { id: "nyse", name: "NYSE", categoryId: "finance_fintech", description: "New York Stock Exchange equities and listing information.", url: "https://www.nyse.com", connectionStatus: "SEARCH_OR_LINK", tags: ["usa", "exchange"] },
  { id: "nasdaq", name: "NASDAQ", categoryId: "finance_fintech", description: "US technology-focused stock exchange and index data.", url: "https://www.nasdaq.com", connectionStatus: "SEARCH_OR_LINK", tags: ["usa", "exchange"] },
  { id: "lse", name: "LSE (London Stock Exchange)", categoryId: "finance_fintech", description: "UK primary equity exchange and FTSE markets.", url: "https://www.londonstockexchange.com", connectionStatus: "SEARCH_OR_LINK", tags: ["uk", "exchange"] },
  { id: "hkex", name: "HKEX", categoryId: "finance_fintech", description: "Hong Kong Exchanges and Clearing market hub.", url: "https://www.hkex.com.hk", connectionStatus: "SEARCH_OR_LINK", tags: ["hong-kong", "exchange"] },
  { id: "coinmarketcap", name: "CoinMarketCap", categoryId: "finance_fintech", description: "Cryptocurrency market capitalization, prices, and rankings.", url: "https://coinmarketcap.com", connectionStatus: "SEARCH_OR_LINK", tags: ["crypto", "prices"] },
  { id: "coingecko", name: "CoinGecko", categoryId: "finance_fintech", description: "Live cryptocurrency analytics queried directly in Interactive Labs.", url: "https://www.coingecko.com", connectionStatus: "LIVE_API", tags: ["crypto", "bitcoin", "api"] },
  { id: "msci", name: "MSCI", categoryId: "finance_fintech", description: "Global equity indices, factor analytics, and ESG research.", url: "https://www.msci.com", connectionStatus: "SEARCH_OR_LINK", tags: ["indices", "analytics"] },
  { id: "sp-global", name: "S&P Global", categoryId: "finance_fintech", description: "Credit ratings, S&P 500 indices, and financial intelligence.", url: "https://www.spglobal.com", connectionStatus: "SEARCH_OR_LINK", tags: ["indices", "ratings"] },
  { id: "phonepe", name: "PhonePe", categoryId: "finance_fintech", description: "Indian UPI payments and digital financial services platform.", url: "https://www.phonepe.com", connectionStatus: "SEARCH_OR_LINK", tags: ["upi", "fintech", "india"] },
  { id: "google-pay", name: "Google Pay", categoryId: "finance_fintech", description: "Digital wallet and UPI payment platform by Google.", url: "https://pay.google.com", connectionStatus: "SEARCH_OR_LINK", tags: ["payments", "upi"] },
  { id: "paytm", name: "Paytm", categoryId: "finance_fintech", description: "Indian digital payments, merchant tools, and fintech app.", url: "https://paytm.com", connectionStatus: "SEARCH_OR_LINK", tags: ["upi", "fintech", "india"] },
  { id: "razorpay", name: "Razorpay", categoryId: "finance_fintech", description: "Payment gateway and business banking infrastructure for India.", url: "https://razorpay.com", connectionStatus: "SEARCH_OR_LINK", tags: ["payments", "gateway", "india"] },
  { id: "stripe", name: "Stripe", categoryId: "finance_fintech", description: "Global online payment processing and billing APIs.", url: "https://stripe.com", connectionStatus: "SEARCH_OR_LINK", tags: ["payments", "api"] },
  { id: "paypal", name: "PayPal", categoryId: "finance_fintech", description: "International digital wallet and online checkout platform.", url: "https://www.paypal.com", connectionStatus: "SEARCH_OR_LINK", tags: ["payments", "wallet"] },
  { id: "cash-app", name: "Cash App", categoryId: "finance_fintech", description: "Peer-to-peer payments and personal finance service.", url: "https://cash.app", connectionStatus: "SEARCH_OR_LINK", tags: ["payments", "fintech"] },

  // 4. Email Providers
  { id: "gmail", name: "Gmail", categoryId: "email_comm", description: "Google email service; browser OAuth integration activates on sign-in.", url: "https://mail.google.com", connectionStatus: "ACCOUNT_REQUIRED", tags: ["email", "google", "oauth"] },
  { id: "outlook", name: "Outlook / Hotmail", categoryId: "email_comm", description: "Microsoft email, calendar, and productivity web client.", url: "https://outlook.live.com", connectionStatus: "SEARCH_OR_LINK", tags: ["email", "microsoft"] },
  { id: "yahoo-mail", name: "Yahoo Mail", categoryId: "email_comm", description: "Consumer webmail service by Yahoo.", url: "https://mail.yahoo.com", connectionStatus: "SEARCH_OR_LINK", tags: ["email", "yahoo"] },
  { id: "protonmail", name: "Proton Mail", categoryId: "email_comm", description: "End-to-end encrypted privacy-focused email service.", url: "https://proton.me/mail", connectionStatus: "SEARCH_OR_LINK", tags: ["email", "encrypted"] },
  { id: "icloud-mail", name: "iCloud Mail", categoryId: "email_comm", description: "Apple email service integrated with iCloud accounts.", url: "https://www.icloud.com/mail", connectionStatus: "SEARCH_OR_LINK", tags: ["email", "apple"] },
  { id: "zoho-mail", name: "Zoho Mail", categoryId: "email_comm", description: "Ad-free business email and custom domain hosting.", url: "https://www.zoho.com/mail/", connectionStatus: "SEARCH_OR_LINK", tags: ["email", "business"] },
  { id: "aol-mail", name: "AOL Mail", categoryId: "email_comm", description: "Classic consumer webmail platform.", url: "https://mail.aol.com", connectionStatus: "SEARCH_OR_LINK", tags: ["email"] },
  { id: "rediffmail", name: "Rediffmail", categoryId: "email_comm", description: "Indian webmail and enterprise email provider.", url: "https://mail.rediff.com", connectionStatus: "SEARCH_OR_LINK", tags: ["email", "india"] },

  // 5. Messaging & Social Media
  { id: "whatsapp", name: "WhatsApp", categoryId: "messaging_social", description: "End-to-end encrypted messaging and calling platform.", url: "https://www.whatsapp.com", connectionStatus: "SEARCH_OR_LINK", tags: ["messaging", "meta"] },
  { id: "telegram", name: "Telegram", categoryId: "messaging_social", description: "Cloud-based messaging, channels, and bot API platform.", url: "https://telegram.org", connectionStatus: "SEARCH_OR_LINK", tags: ["messaging", "channels"] },
  { id: "signal", name: "Signal", categoryId: "messaging_social", description: "Open-source private messaging and encrypted voice/video.", url: "https://signal.org", connectionStatus: "SEARCH_OR_LINK", tags: ["messaging", "privacy"] },
  { id: "messenger", name: "Messenger", categoryId: "messaging_social", description: "Meta real-time chat and video calling app.", url: "https://www.messenger.com", connectionStatus: "SEARCH_OR_LINK", tags: ["messaging", "meta"] },
  { id: "snapchat", name: "Snapchat", categoryId: "messaging_social", description: "Multimedia messaging and visual social platform.", url: "https://www.snapchat.com", connectionStatus: "SEARCH_OR_LINK", tags: ["social", "messaging"] },
  { id: "facebook", name: "Facebook", categoryId: "messaging_social", description: "Global social networking, groups, and community platform.", url: "https://www.facebook.com", connectionStatus: "SEARCH_OR_LINK", tags: ["social", "meta"] },
  { id: "instagram", name: "Instagram", categoryId: "messaging_social", description: "Photo, Reel, and creator social platform.", url: "https://www.instagram.com", connectionStatus: "SEARCH_OR_LINK", tags: ["social", "meta"] },
  { id: "x-twitter", name: "X (Twitter)", categoryId: "messaging_social", description: "Real-time microblogging, news discourse, and public updates.", url: "https://x.com", connectionStatus: "SEARCH_OR_LINK", tags: ["social", "news"] },
  { id: "linkedin", name: "LinkedIn", categoryId: "messaging_social", description: "Professional networking, careers, and B2B publishing.", url: "https://www.linkedin.com", connectionStatus: "SEARCH_OR_LINK", tags: ["social", "jobs"] },
  { id: "tiktok", name: "TikTok", categoryId: "messaging_social", description: "Short-form video discovery and creator platform.", url: "https://www.tiktok.com", connectionStatus: "SEARCH_OR_LINK", tags: ["social", "video"] },
  { id: "pinterest", name: "Pinterest", categoryId: "messaging_social", description: "Visual discovery engine and idea boards.", url: "https://www.pinterest.com", connectionStatus: "SEARCH_OR_LINK", tags: ["social", "visual"] },
  { id: "reddit", name: "Reddit", categoryId: "messaging_social", description: "Community forums, topic threads, and technical discussions.", url: "https://www.reddit.com", connectionStatus: "SEARCH_OR_LINK", tags: ["social", "forums"] },

  // 6. Search Engines
  { id: "google-search", name: "Google Search", categoryId: "search_engines", description: "Primary live web search grounding powering SARVAGYA AI.", url: "https://www.google.com", connectionStatus: "LIVE_API", tags: ["search", "grounding"] },
  { id: "bing", name: "Bing", categoryId: "search_engines", description: "Microsoft web search engine and index.", url: "https://www.bing.com", connectionStatus: "SEARCH_OR_LINK", tags: ["search", "microsoft"] },
  { id: "duckduckgo", name: "DuckDuckGo", categoryId: "search_engines", description: "Privacy-first search engine with Instant Answer API.", url: "https://duckduckgo.com", connectionStatus: "LIVE_API", tags: ["search", "privacy"] },
  { id: "yahoo-search", name: "Yahoo Search", categoryId: "search_engines", description: "Web search portal integrated with Yahoo services.", url: "https://search.yahoo.com", connectionStatus: "SEARCH_OR_LINK", tags: ["search"] },
  { id: "baidu", name: "Baidu", categoryId: "search_engines", description: "Leading Chinese-language web search engine.", url: "https://www.baidu.com", connectionStatus: "SEARCH_OR_LINK", tags: ["search", "china"] },
  { id: "yandex", name: "Yandex", categoryId: "search_engines", description: "Major Russian and Eurasian web search platform.", url: "https://yandex.com", connectionStatus: "SEARCH_OR_LINK", tags: ["search"] },
  { id: "ecosia", name: "Ecosia", categoryId: "search_engines", description: "Search engine funding reforestation projects from ad revenue.", url: "https://www.ecosia.org", connectionStatus: "SEARCH_OR_LINK", tags: ["search", "climate"] },

  // 7. AI Models & Assistants
  { id: "google-gemini", name: "Google Gemini", categoryId: "ai_assistants", description: "Live Gemini API connected in this app (50 models incl. Gemini 4 family).", url: "https://gemini.google.com", connectionStatus: "LIVE_API", tags: ["ai", "gemini", "multimodal"] },
  { id: "openai-chatgpt", name: "OpenAI ChatGPT", categoryId: "ai_assistants", description: "OpenAI assistant; direct API activates when OPENAI_API_KEY is supplied.", url: "https://chatgpt.com", connectionStatus: "ACCOUNT_REQUIRED", tags: ["ai", "openai", "gpt"] },
  { id: "anthropic-claude", name: "Anthropic Claude", categoryId: "ai_assistants", description: "Anthropic assistant; direct API activates when ANTHROPIC_API_KEY is supplied.", url: "https://claude.ai", connectionStatus: "ACCOUNT_REQUIRED", tags: ["ai", "anthropic", "claude"] },
  { id: "microsoft-copilot", name: "Microsoft Copilot", categoryId: "ai_assistants", description: "Microsoft AI companion across Windows, Bing, and 365.", url: "https://copilot.microsoft.com", connectionStatus: "SEARCH_OR_LINK", tags: ["ai", "microsoft"] },
  { id: "meta-llama", name: "Meta Llama", categoryId: "ai_assistants", description: "Open-weight frontier model family from Meta.", url: "https://www.llama.com", connectionStatus: "SEARCH_OR_LINK", tags: ["ai", "open-weights", "meta"] },
  { id: "amazon-alexa", name: "Amazon Alexa", categoryId: "ai_assistants", description: "Voice assistant for smart-home control and routines.", url: "https://www.amazon.com/alexa", connectionStatus: "SEARCH_OR_LINK", tags: ["voice", "amazon"] },
  { id: "apple-siri", name: "Apple Siri", categoryId: "ai_assistants", description: "Built-in voice assistant across Apple devices.", url: "https://www.apple.com/siri/", connectionStatus: "SEARCH_OR_LINK", tags: ["voice", "apple"] },

  // 8. Weather & Climate
  { id: "open-meteo", name: "Open-Meteo", categoryId: "weather_climate", description: "Free real-time weather forecast API queried directly in this app.", url: "https://open-meteo.com", connectionStatus: "LIVE_API", tags: ["weather", "forecast", "api"] },
  { id: "imd", name: "IMD (India Meteorological Dept)", categoryId: "weather_climate", description: "Official Indian weather warnings, monsoons, and cyclones.", url: "https://mausam.imd.gov.in", connectionStatus: "SEARCH_OR_LINK", tags: ["weather", "india"] },
  { id: "noaa-weather", name: "NOAA Weather", categoryId: "weather_climate", description: "US National Weather Service forecasts, radar, and climate data.", url: "https://www.weather.gov", connectionStatus: "LIVE_API", tags: ["weather", "climate"] },
  { id: "accuweather", name: "AccuWeather", categoryId: "weather_climate", description: "Hyper-local weather forecasts, alerts, and radar.", url: "https://www.accuweather.com", connectionStatus: "SEARCH_OR_LINK", tags: ["weather", "alerts"] },
  { id: "weather-com", name: "Weather.com", categoryId: "weather_climate", description: "The Weather Channel forecasts, maps, and storm trackers.", url: "https://weather.com", connectionStatus: "SEARCH_OR_LINK", tags: ["weather", "radar"] },
  { id: "windy", name: "Windy", categoryId: "weather_climate", description: "Interactive wind, wave, precipitation, and satellite weather map.", url: "https://www.windy.com", connectionStatus: "SEARCH_OR_LINK", tags: ["weather", "wind", "map"] },
  { id: "meteoblue", name: "Meteoblue", categoryId: "weather_climate", description: "Precision weather models, multimodel meteograms, and astronomy seeing.", url: "https://www.meteoblue.com", connectionStatus: "SEARCH_OR_LINK", tags: ["weather", "models"] },

  // 9. News & Media
  { id: "bbc-news", name: "BBC News", categoryId: "news_media", description: "Global news feed ingested via RSS by the backend intelligence collector.", url: "https://www.bbc.com/news", connectionStatus: "LIVE_API", tags: ["news", "rss", "global"] },
  { id: "cnn", name: "CNN", categoryId: "news_media", description: "International breaking news, business, and live coverage.", url: "https://edition.cnn.com", connectionStatus: "SEARCH_OR_LINK", tags: ["news", "global"] },
  { id: "reuters-news", name: "Reuters", categoryId: "news_media", description: "Independent global news agency and wire reporting.", url: "https://www.reuters.com", connectionStatus: "SEARCH_OR_LINK", tags: ["news", "wire"] },
  { id: "ap-news", name: "AP News", categoryId: "news_media", description: "Associated Press independent news reporting.", url: "https://apnews.com", connectionStatus: "SEARCH_OR_LINK", tags: ["news", "wire"] },
  { id: "al-jazeera", name: "Al Jazeera", categoryId: "news_media", description: "International news feed ingested live via RSS in KnowledgeCollector.", url: "https://www.aljazeera.com", connectionStatus: "LIVE_API", tags: ["news", "global", "rss"] },
  { id: "the-hindu", name: "The Hindu", categoryId: "news_media", description: "Indian national newspaper ingested live via RSS in KnowledgeCollector.", url: "https://www.thehindu.com", connectionStatus: "LIVE_API", tags: ["news", "india", "rss"] },
  { id: "times-of-india", name: "Times of India", categoryId: "news_media", description: "High-reach Indian daily news portal.", url: "https://timesofindia.indiatimes.com", connectionStatus: "SEARCH_OR_LINK", tags: ["news", "india"] },
  { id: "ndtv", name: "NDTV", categoryId: "news_media", description: "Indian news top-stories feed ingested live via RSS in KnowledgeCollector.", url: "https://www.ndtv.com", connectionStatus: "LIVE_API", tags: ["news", "india", "rss"] },
  { id: "indian-express", name: "Indian Express", categoryId: "news_media", description: "Indian investigative and national news daily.", url: "https://indianexpress.com", connectionStatus: "SEARCH_OR_LINK", tags: ["news", "india"] },

  // 10. Music & Audio
  { id: "spotify", name: "Spotify", categoryId: "music_audio", description: "Global music, podcast, and audiobook streaming platform.", url: "https://open.spotify.com", connectionStatus: "SEARCH_OR_LINK", tags: ["music", "podcasts"] },
  { id: "apple-music", name: "Apple Music", categoryId: "music_audio", description: "Lossless music catalog, playlists, and radio.", url: "https://music.apple.com", connectionStatus: "SEARCH_OR_LINK", tags: ["music", "apple"] },
  { id: "youtube-music", name: "YouTube Music", categoryId: "music_audio", description: "Music streaming built on YouTube's catalog and live sessions.", url: "https://music.youtube.com", connectionStatus: "SEARCH_OR_LINK", tags: ["music", "google"] },
  { id: "amazon-music", name: "Amazon Music", categoryId: "music_audio", description: "Streaming songs, HD audio, and podcasts.", url: "https://music.amazon.com", connectionStatus: "SEARCH_OR_LINK", tags: ["music", "amazon"] },
  { id: "soundcloud", name: "SoundCloud", categoryId: "music_audio", description: "Independent artist audio uploads and DJ mixes.", url: "https://soundcloud.com", connectionStatus: "SEARCH_OR_LINK", tags: ["audio", "indie"] },
  { id: "gaana", name: "Gaana", categoryId: "music_audio", description: "Indian music streaming across Hindi and regional languages.", url: "https://gaana.com", connectionStatus: "SEARCH_OR_LINK", tags: ["music", "india"] },
  { id: "jiosaavn", name: "JioSaavn", categoryId: "music_audio", description: "Indian music and podcast streaming platform.", url: "https://www.jiosaavn.com", connectionStatus: "SEARCH_OR_LINK", tags: ["music", "india"] },

  // 11. Video & Streaming
  { id: "youtube", name: "YouTube", categoryId: "video_streaming", description: "Video platform; public oEmbed & RSS research live in this app.", url: "https://www.youtube.com", connectionStatus: "LIVE_API", tags: ["video", "google", "oembed"] },
  { id: "netflix", name: "Netflix", categoryId: "video_streaming", description: "Subscription films, series, and documentaries.", url: "https://www.netflix.com", connectionStatus: "SEARCH_OR_LINK", tags: ["streaming", "movies"] },
  { id: "prime-video", name: "Amazon Prime Video", categoryId: "video_streaming", description: "Films, originals, and live sports streaming.", url: "https://www.primevideo.com", connectionStatus: "SEARCH_OR_LINK", tags: ["streaming", "amazon"] },
  { id: "disney-plus", name: "Disney+", categoryId: "video_streaming", description: "Disney, Pixar, Marvel, Star Wars, and National Geographic streaming.", url: "https://www.disneyplus.com", connectionStatus: "SEARCH_OR_LINK", tags: ["streaming"] },
  { id: "hotstar", name: "Hotstar (JioHotstar)", categoryId: "video_streaming", description: "Indian sports, entertainment, and movie streaming.", url: "https://www.hotstar.com", connectionStatus: "SEARCH_OR_LINK", tags: ["streaming", "india", "cricket"] },
  { id: "hulu", name: "Hulu", categoryId: "video_streaming", description: "TV shows, originals, and live streaming hub.", url: "https://www.hulu.com", connectionStatus: "SEARCH_OR_LINK", tags: ["streaming"] },
  { id: "sony-liv", name: "Sony LIV", categoryId: "video_streaming", description: "Indian live sports, TV shows, and original series.", url: "https://www.sonyliv.com", connectionStatus: "SEARCH_OR_LINK", tags: ["streaming", "india"] },

  // 12. E-commerce & Shopping
  { id: "amazon", name: "Amazon", categoryId: "ecommerce", description: "Global online marketplace and retail platform.", url: "https://www.amazon.com", connectionStatus: "SEARCH_OR_LINK", tags: ["shopping", "deals"] },
  { id: "flipkart", name: "Flipkart", categoryId: "ecommerce", description: "Major Indian e-commerce marketplace across electronics and lifestyle.", url: "https://www.flipkart.com", connectionStatus: "SEARCH_OR_LINK", tags: ["shopping", "india"] },
  { id: "ebay", name: "eBay", categoryId: "ecommerce", description: "Global online auctions and direct-to-consumer marketplace.", url: "https://www.ebay.com", connectionStatus: "SEARCH_OR_LINK", tags: ["shopping", "auctions"] },
  { id: "walmart", name: "Walmart", categoryId: "ecommerce", description: "Omnichannel retail marketplace and grocery delivery.", url: "https://www.walmart.com", connectionStatus: "SEARCH_OR_LINK", tags: ["shopping", "retail"] },
  { id: "alibaba", name: "Alibaba", categoryId: "ecommerce", description: "Global B2B wholesale sourcing and trade marketplace.", url: "https://www.alibaba.com", connectionStatus: "SEARCH_OR_LINK", tags: ["wholesale", "b2b"] },
  { id: "myntra", name: "Myntra", categoryId: "ecommerce", description: "Indian fashion, footwear, and beauty e-commerce store.", url: "https://www.myntra.com", connectionStatus: "SEARCH_OR_LINK", tags: ["fashion", "india"] },
  { id: "ajio", name: "Ajio", categoryId: "ecommerce", description: "Reliance fashion and apparel marketplace in India.", url: "https://www.ajio.com", connectionStatus: "SEARCH_OR_LINK", tags: ["fashion", "india"] },

  // 13. Transport & Ride Services
  { id: "uber", name: "Uber", categoryId: "transport_rides", description: "Global ride-hailing, cabs, and delivery platform.", url: "https://www.uber.com", connectionStatus: "SEARCH_OR_LINK", tags: ["rides", "cabs"] },
  { id: "ola", name: "Ola", categoryId: "transport_rides", description: "Indian ride-hailing and electric mobility platform.", url: "https://www.olacabs.com", connectionStatus: "SEARCH_OR_LINK", tags: ["rides", "india"] },
  { id: "lyft", name: "Lyft", categoryId: "transport_rides", description: "North American rideshare and urban mobility app.", url: "https://www.lyft.com", connectionStatus: "SEARCH_OR_LINK", tags: ["rides", "usa"] },
  { id: "rapido", name: "Rapido", categoryId: "transport_rides", description: "Indian bike-taxi, auto, and cab aggregator.", url: "https://www.rapido.bike", connectionStatus: "SEARCH_OR_LINK", tags: ["rides", "india"] },
  { id: "blablacar", name: "BlaBlaCar", categoryId: "transport_rides", description: "Intercity carpooling and bus marketplace.", url: "https://www.blablacar.in", connectionStatus: "SEARCH_OR_LINK", tags: ["carpool", "travel"] },

  // 14. Cloud & Developer Tools
  { id: "google-cloud", name: "Google Cloud", categoryId: "cloud_dev", description: "Cloud infrastructure hosting this app's Cloud Run & Firebase services.", url: "https://cloud.google.com", connectionStatus: "LIVE_API", tags: ["cloud", "gcp", "run"] },
  { id: "aws", name: "Amazon AWS", categoryId: "cloud_dev", description: "Amazon Web Services compute, storage, and managed cloud.", url: "https://aws.amazon.com", connectionStatus: "SEARCH_OR_LINK", tags: ["cloud", "infrastructure"] },
  { id: "azure", name: "Microsoft Azure", categoryId: "cloud_dev", description: "Microsoft enterprise cloud, AI, and identity platform.", url: "https://azure.microsoft.com", connectionStatus: "SEARCH_OR_LINK", tags: ["cloud", "microsoft"] },
  { id: "github", name: "GitHub", categoryId: "cloud_dev", description: "Git hosting, Actions CI/CD, and repo search connected in backend.", url: "https://github.com", connectionStatus: "LIVE_API", tags: ["git", "code", "ci"] },
  { id: "gitlab", name: "GitLab", categoryId: "cloud_dev", description: "End-to-end DevSecOps, Git repositories, and CI pipelines.", url: "https://gitlab.com", connectionStatus: "SEARCH_OR_LINK", tags: ["git", "devops"] },
  { id: "docker", name: "Docker", categoryId: "cloud_dev", description: "Container build, runtime, and image registry ecosystem.", url: "https://www.docker.com", connectionStatus: "SEARCH_OR_LINK", tags: ["containers", "devops"] },
  { id: "kubernetes", name: "Kubernetes", categoryId: "cloud_dev", description: "Open-source container orchestration system.", url: "https://kubernetes.io", connectionStatus: "SEARCH_OR_LINK", tags: ["k8s", "containers"] },

  // 15. Health & Medical Data
  { id: "who", name: "WHO", categoryId: "health_medical", description: "World Health Organization Global Health Observatory API probed live on server.", url: "https://www.who.int", connectionStatus: "LIVE_API", tags: ["health", "global", "api"] },
  { id: "cdc", name: "CDC", categoryId: "health_medical", description: "US CDC public health alert RSS ingested live in KnowledgeCollector.", url: "https://www.cdc.gov", connectionStatus: "LIVE_API", tags: ["health", "public", "rss"] },
  { id: "nih", name: "NIH", categoryId: "health_medical", description: "US National Institutes of Health biomedical research.", url: "https://www.nih.gov", connectionStatus: "SEARCH_OR_LINK", tags: ["health", "research"] },
  { id: "pubmed", name: "PubMed", categoryId: "health_medical", description: "Biomedical research index queried live (newest-first) in Bioscience Lab.", url: "https://pubmed.ncbi.nlm.nih.gov", connectionStatus: "LIVE_API", tags: ["papers", "biomedical", "api"] },
  { id: "icmr", name: "ICMR (India)", categoryId: "health_medical", description: "Indian Council of Medical Research guidelines and studies.", url: "https://www.icmr.gov.in", connectionStatus: "SEARCH_OR_LINK", tags: ["health", "india"] },

  // 16. Education & Learning
  { id: "coursera", name: "Coursera", categoryId: "education", description: "University-partnered online courses, degrees, and certificates.", url: "https://www.coursera.org", connectionStatus: "SEARCH_OR_LINK", tags: ["courses", "mooc"] },
  { id: "udemy", name: "Udemy", categoryId: "education", description: "Self-paced practical skill courses across tech and business.", url: "https://www.udemy.com", connectionStatus: "SEARCH_OR_LINK", tags: ["courses", "skills"] },
  { id: "edx", name: "edX", categoryId: "education", description: "Open university courses from global institutions.", url: "https://www.edx.org", connectionStatus: "SEARCH_OR_LINK", tags: ["courses", "mooc"] },
  { id: "khan-academy", name: "Khan Academy", categoryId: "education", description: "Free K-12 and early college math, science, and computing lessons.", url: "https://www.khanacademy.org", connectionStatus: "SEARCH_OR_LINK", tags: ["free", "stem"] },
  { id: "byjus", name: "Byju's", categoryId: "education", description: "Indian K-12 and competitive exam learning platform.", url: "https://byjus.com", connectionStatus: "SEARCH_OR_LINK", tags: ["india", "k12"] },
  { id: "unacademy", name: "Unacademy", categoryId: "education", description: "Indian live classes and competitive exam preparation.", url: "https://unacademy.com", connectionStatus: "SEARCH_OR_LINK", tags: ["india", "exams"] },

  // 17. Digital Services, Business & Marketing Taxonomy
  {
    id: "taxonomy-digital-services",
    name: "Digital Services Taxonomy",
    categoryId: "digital_business_marketing",
    description:
      "AI services, APIs, analytics, cloud computing & storage, cybersecurity, databases, digital advertising, education, marketing, publications, e-commerce, email & messaging, encryption, financial services, hosting, identity, IoT, ML, media, mobile apps, online banking, payments, productivity, search, social, software dev, streaming, VPN/VPC, VR, voice, websites, and workflow.",
    url: "https://simplicable.com/technology/digital-services",
    connectionStatus: "SEARCH_OR_LINK",
    tags: ["taxonomy", "apis", "cybersecurity", "iot", "vpn", "vr", "workflow"],
  },
  {
    id: "taxonomy-business-categories",
    name: "Global Business Categories (4,000+ GBP Types)",
    categoryId: "digital_business_marketing",
    description:
      "Food, retail, health, education, automotive, entertainment, legal, manufacturing, construction, government, religion, logistics, agriculture, beauty, real estate, finance, travel, and local service verticals.",
    url: "https://developers.google.com/my-business/reference/rest/v4/categories/list",
    connectionStatus: "SEARCH_OR_LINK",
    tags: ["business", "gbp", "retail", "legal", "real-estate", "logistics", "agriculture"],
  },
  {
    id: "marketing-channels",
    name: "Digital Marketing Channels",
    categoryId: "digital_business_marketing",
    description:
      "SEO, PPC, content marketing, email marketing, social media marketing, video marketing, influencer marketing, and affiliate marketing.",
    url: "https://developers.google.com/search/docs",
    connectionStatus: "SEARCH_OR_LINK",
    tags: ["seo", "ppc", "content", "email", "social", "video", "influencer", "affiliate"],
  },
];

export function filterGlobalSources(
  query: string,
  categoryId: GlobalSourceCategoryId | "all"
): GlobalSourceEntry[] {
  const q = query.trim().toLowerCase();
  return GLOBAL_SOURCE_ENTRIES.filter((entry) => {
    if (categoryId !== "all" && entry.categoryId !== categoryId) return false;
    if (!q) return true;
    const haystack = [
      entry.name,
      entry.description,
      entry.categoryId,
      ...(entry.tags || []),
    ]
      .join(" ")
      .toLowerCase();
    return haystack.includes(q);
  });
}

export function countGlobalSourcesByStatus(entries: GlobalSourceEntry[] = GLOBAL_SOURCE_ENTRIES): Record<GlobalSourceConnectionStatus, number> {
  return entries.reduce(
    (acc, entry) => {
      acc[entry.connectionStatus] += 1;
      return acc;
    },
    { LIVE_API: 0, ACCOUNT_REQUIRED: 0, SEARCH_OR_LINK: 0 }
  );
}
