// ============================================================================
// SARVAGYA AI — MCP (MODEL CONTEXT PROTOCOL) GATEWAY & HARDWARE RUNTIME
// (`src/components/MCPSystemWorkspace.tsx`)
// Real JSON-RPC 2.0 MCP Gateway & Host Hardware/Hybrid Execution Telemetry
// ============================================================================

import React, { useState, useEffect } from "react";
import { authFetch } from "../lib/authFetch";
import {
  Cpu,
  Zap,
  Play,
  RefreshCw,
  ShieldCheck,
  Activity,
  Terminal,
  ExternalLink,
  Server,
  HardDrive,
  Wifi,
  WifiOff,
  Database,
  Radio,
  FileJson,
} from "lucide-react";
import { SimpleMarkdownBlock } from "./SimpleMarkdownBlock";

export type MCPWorkspaceTab = "mcp_gateway" | "hardware_edge";

function buildSampleArgsForTool(tool: any): string {
  if (!tool) return "{}";
  switch (tool.name) {
    case "execute_grounded_query":
      return '{\n  "query": "Recent advances in artificial intelligence and space science"\n}';
    case "fetch_live_weather":
      return '{\n  "location": "New Delhi"\n}';
    case "fetch_live_stock_quote":
      return '{\n  "symbol": "NVDA"\n}';
    case "fetch_live_flight_radar":
      return '{\n  "query": "Delhi"\n}';
    case "fetch_live_news":
      return '{\n  "topic": "Artificial Intelligence"\n}';
    case "extract_live_webpage":
      return '{\n  "url": "https://en.wikipedia.org/wiki/Model_Context_Protocol"\n}';
    case "get_iss_live_position":
      return "{}";
    case "stractiai_screen_automation":
      return '{\n  "gameTitle": "Orbital Bastion 2D",\n  "actionGoal": "target_priority_threats",\n  "screenResolution": "1920x1080"\n}';
    case "botplayers_rl_agent":
      return '{\n  "gameGenre": "arcade",\n  "policyType": "PPO",\n  "rewardTarget": "maximize_survival_score"\n}';
    case "sima_3d_multiworld_agent":
      return '{\n  "instruction": "Navigate toward the orbital beacon and scan surroundings",\n  "environmentType": "3d_virtual_world"\n}';
    case "rpa_ticket_booking_bot":
      return '{\n  "provider": "IRCTC_RAILWAYS",\n  "origin": "New Delhi",\n  "destination": "Mumbai",\n  "travelDate": "2026-12-20"\n}';
  }
  const props = tool.inputSchema?.properties;
  if (!props || Object.keys(props).length === 0) return "{}";
  const sample: Record<string, any> = {};
  for (const [k, def] of Object.entries<any>(props)) {
    sample[k] = def?.type === "number" ? 1 : "";
  }
  return JSON.stringify(sample, null, 2);
}

export const MCPSystemWorkspace: React.FC = () => {
  const [activeTab, setActiveTab] = useState<MCPWorkspaceTab>("mcp_gateway");

  // MCP Gateway & JSON-RPC Playground States
  const [mcpTools, setMcpTools] = useState<any[]>([]);
  const [mcpResources, setMcpResources] = useState<any[]>([]);
  const [selectedTool, setSelectedTool] = useState("execute_grounded_query");
  const [toolArgsText, setToolArgsText] = useState('{\n  "query": "Latest breakthroughs in autonomous AI and space robotics"\n}');
  const [toolCallResult, setToolCallResult] = useState<any>(null);
  const [toolExecuting, setToolExecuting] = useState(false);
  const [selectedResourceUri, setSelectedResourceUri] = useState("sarvagyai://telemetry/seismic");
  const [resourceResult, setResourceResult] = useState<any>(null);
  const [resourceLoading, setResourceLoading] = useState(false);

  // On-Device Hardware & Edge Architecture States
  const [hardwareStatus, setHardwareStatus] = useState<any>(null);
  const [hybridPrompt, setHybridPrompt] = useState("Design a real-time autonomous agent protocol with multi-model failover.");
  const [preferOnline, setPreferOnline] = useState(true);
  const [hybridResult, setHybridResult] = useState<any>(null);
  const [hybridExecuting, setHybridExecuting] = useState(false);

  // Fetch live MCP tools, resources, and host hardware status
  const fetchStatus = async () => {
    try {
      const [toolsRes, resRes, hwRes] = await Promise.allSettled([
        fetch("/api/mcp/tools").then((r) => r.json()),
        fetch("/api/mcp/resources").then((r) => r.json()),
        fetch("/api/mcp/hardware-status").then((r) => r.json()),
      ]);

      if (toolsRes.status === "fulfilled" && toolsRes.value.result?.tools) {
        const liveTools = toolsRes.value.result.tools;
        setMcpTools(liveTools);
        if (liveTools.length > 0 && !liveTools.some((t: any) => t.name === selectedTool)) {
          setSelectedTool(liveTools[0].name);
          setToolArgsText(buildSampleArgsForTool(liveTools[0]));
        }
      }
      if (resRes.status === "fulfilled" && resRes.value.result?.resources) {
        setMcpResources(resRes.value.result.resources);
      }
      if (hwRes.status === "fulfilled" && hwRes.value.status) {
        setHardwareStatus(hwRes.value.status);
      }
    } catch (e) {
      console.warn("MCP telemetry fetch notice:", e);
    }
  };

  useEffect(() => {
    fetchStatus();
    const interval = setInterval(fetchStatus, 30000);
    return () => clearInterval(interval);
  }, []);

  // Live MCP handlers continue below

  // Handle MCP Tool Call
  const handleExecuteToolCall = async () => {
    setToolExecuting(true);
    setToolCallResult(null);
    try {
      let parsedArgs = {};
      try {
        parsedArgs = JSON.parse(toolArgsText);
      } catch (err: any) {
        console.warn("Invalid JSON arguments:", err);
        setToolCallResult({ jsonrpc: "2.0", error: { message: "Invalid JSON in arguments: " + err.message } });
        setToolExecuting(false);
        return;
      }

      const res = await authFetch("/api/mcp/call", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          method: "tools/call",
          params: {
            name: selectedTool,
            arguments: parsedArgs,
          },
        }),
      });
      const data = await res.json();
      setToolCallResult(data);
    } catch (e: any) {
      setToolCallResult({ jsonrpc: "2.0", error: { message: e.message } });
    } finally {
      setToolExecuting(false);
    }
  };

  // Handle MCP Resource Read
  const handleReadResource = async (uri: string) => {
    setSelectedResourceUri(uri);
    setResourceLoading(true);
    setResourceResult(null);
    try {
      const res = await authFetch("/api/mcp/resources/read", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ uri }),
      });
      const data = await res.json();
      setResourceResult(data);
    } catch (e: any) {
      setResourceResult({ error: e.message });
    } finally {
      setResourceLoading(false);
    }
  };

  // Handle Hybrid Offline / Online Execution
  const handleExecuteHybridQuery = async () => {
    if (!hybridPrompt.trim()) return;
    setHybridExecuting(true);
    setHybridResult(null);
    try {
      const res = await fetch("/api/mcp/hybrid-query", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          prompt: hybridPrompt,
          preferOnline,
        }),
      });
      const data = await res.json();
      setHybridResult(data);
    } catch (e: any) {
      setHybridResult({ success: false, error: e.message });
    } finally {
      setHybridExecuting(false);
    }
  };

  return (
    <div className="p-4 sm:p-6 max-w-7xl mx-auto space-y-6">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-200 dark:border-slate-800">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="p-1.5 rounded-lg bg-cyan-500/10 text-cyan-600 dark:text-cyan-400 border border-cyan-500/20">
              <Server className="w-5 h-5" />
            </span>
            <h1 className="text-xl font-bold text-slate-900 dark:text-slate-100">
              MCP Gateway &amp; Host Hardware Runtime
            </h1>
            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded text-[10px] font-bold bg-cyan-500/10 text-cyan-700 dark:text-cyan-300 border border-cyan-500/30">
              JSON-RPC 2.0 • MCP Spec
            </span>
            <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border border-emerald-500/30 flex items-center gap-1">
              <ShieldCheck className="w-3 h-3" /> Live Tools, Resources &amp; Telemetry
            </span>
          </div>
          <p className="text-xs text-slate-600 dark:text-slate-400 mt-1">
            Inspect live Model Context Protocol (MCP) JSON-RPC 2.0 tools, read real-time World Wide Web resources, and monitor Google Gemini + Search grounding telemetry.
          </p>
        </div>

        {/* Sub-Tabs */}
        <div className="flex items-center gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex-wrap">
          <button
            onClick={() => setActiveTab("mcp_gateway")}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition ${
              activeTab === "mcp_gateway" ? "bg-cyan-500/15 dark:bg-cyan-500/20 text-cyan-700 dark:text-cyan-300 border border-cyan-500/30" : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
            }`}
          >
            <Server className="w-3.5 h-3.5" />
            <span>MCP Gateway &amp; Protocol</span>
          </button>
          <button
            onClick={() => setActiveTab("hardware_edge")}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition ${
              activeTab === "hardware_edge" ? "bg-cyan-500/15 dark:bg-cyan-500/20 text-cyan-700 dark:text-cyan-300 border border-cyan-500/30" : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
            }`}
          >
            <HardDrive className="w-3.5 h-3.5" />
            <span>Cloud Runtime &amp; Google Web Router</span>
          </button>
        </div>
      </div>

      {/* ---------------------------------------------------------------------- */}
      {/* 5. MCP GATEWAY & CLIENT CONNECTOR SPECIFICATION TAB                    */}
      {/* ---------------------------------------------------------------------- */}
      {activeTab === "mcp_gateway" && (
        <div className="space-y-6">
          {/* Architecture SVG Card */}
          <div className="bg-white dark:bg-slate-900/90 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-4 shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-200 dark:border-slate-800">
              <div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                  <Server className="w-4 h-4 text-cyan-600 dark:text-cyan-400" />
                  Unified Architecture with Model Context Protocol (MCP) Integration
                </h3>
                <p className="text-xs text-slate-600 dark:text-slate-400">
                  Standardized client-server protocol securely connecting AI models to telemetry, tools, resources, and persistent agents.
                </p>
              </div>
              <div className="flex items-center gap-2">
                <span className="px-2 py-0.5 rounded text-[10px] font-mono bg-cyan-500/10 text-cyan-700 dark:text-cyan-300 border border-cyan-500/30">
                  JSON-RPC 2.0 Endpoint: /api/mcp/rpc
                </span>
                <span className="px-2 py-0.5 rounded text-[10px] font-mono bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30">
                  Tool Calls: /api/mcp/call
                </span>
              </div>
            </div>

            {/* Embedded Architecture Flow Diagram */}
            <div className="w-full overflow-x-auto rounded-xl bg-slate-950 p-4 border border-slate-300 dark:border-slate-800/80">
              <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 900 360" className="w-full min-w-[700px] h-auto text-slate-200">
                <defs>
                  <marker id="flow-arr" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
                    <path d="M 0 1 L 10 5 L 0 9 z" fill="#06b6d4" />
                  </marker>
                </defs>

                {/* Client Layer */}
                <rect x="20" y="20" width="220" height="320" rx="10" fill="#0f172a" stroke="#334155" strokeWidth="1.5" />
                <text x="130" y="48" textAnchor="middle" fontSize="13" fontWeight="bold" fill="#38bdf8">React 19 Frontend</text>

                <rect x="35" y="65" width="190" height="42" rx="6" fill="#1e293b" stroke="#0ea5e9" strokeWidth="1" />
                <text x="130" y="90" textAnchor="middle" fontSize="11" fontWeight="bold" fill="#f8fafc">Universal Command Hub</text>

                <rect x="35" y="115" width="190" height="42" rx="6" fill="#1e293b" stroke="#334155" strokeWidth="1" />
                <text x="130" y="140" textAnchor="middle" fontSize="11" fill="#cbd5e1">Compliant Google Maps</text>

                <rect x="35" y="165" width="190" height="42" rx="6" fill="#1e293b" stroke="#334155" strokeWidth="1" />
                <text x="130" y="190" textAnchor="middle" fontSize="11" fill="#cbd5e1">Live Telemetry Feeds</text>

                <rect x="35" y="215" width="190" height="42" rx="6" fill="#1e293b" stroke="#334155" strokeWidth="1" />
                <text x="130" y="240" textAnchor="middle" fontSize="11" fill="#cbd5e1">Resilient WebSocket (/ws)</text>

                <rect x="35" y="265" width="190" height="52" rx="6" fill="#0284c7" fillOpacity="0.2" stroke="#06b6d4" strokeWidth="1.5" />
                <text x="130" y="287" textAnchor="middle" fontSize="11" fontWeight="bold" fill="#22d3ee">MCP Client Connector</text>
                <text x="130" y="303" textAnchor="middle" fontSize="9" fill="#94a3b8">Dynamic Tool Discovery</text>

                {/* Server & MCP Layer */}
                <rect x="280" y="20" width="320" height="320" rx="10" fill="#0f172a" stroke="#06b6d4" strokeWidth="1.5" />
                <text x="440" y="48" textAnchor="middle" fontSize="13" fontWeight="bold" fill="#22d3ee">Node / Express Backend + MCP</text>

                <rect x="295" y="65" width="290" height="55" rx="6" fill="#1e293b" stroke="#334155" strokeWidth="1" />
                <text x="440" y="88" textAnchor="middle" fontSize="12" fontWeight="bold" fill="#f8fafc">Universal AI Orchestrator</text>
                <text x="440" y="105" textAnchor="middle" fontSize="10" fill="#94a3b8">Google @google/genai SDK + Grounding</text>

                <rect x="295" y="130" width="290" height="65" rx="6" fill="#0891b2" fillOpacity="0.25" stroke="#06b6d4" strokeWidth="1.5" />
                <text x="440" y="152" textAnchor="middle" fontSize="12" fontWeight="bold" fill="#38bdf8">MCP Server Gateway (Stdio / SSE)</text>
                <text x="440" y="170" textAnchor="middle" fontSize="10" fill="#f8fafc">Resources, Prompts & Tool Registry</text>
                <text x="440" y="185" textAnchor="middle" fontSize="9" fill="#94a3b8">Standardized JSON-RPC Protocol</text>

                <rect x="295" y="205" width="290" height="55" rx="6" fill="#1e293b" stroke="#334155" strokeWidth="1" />
                <text x="440" y="227" textAnchor="middle" fontSize="12" fontWeight="bold" fill="#f8fafc">RAG & World Telemetry Store</text>
                <text x="440" y="244" textAnchor="middle" fontSize="10" fill="#94a3b8">USGS, NASA EONET, OpenSky, SpaceDevs</text>

                <rect x="295" y="270" width="290" height="55" rx="6" fill="#1e293b" stroke="#334155" strokeWidth="1" />
                <text x="440" y="292" textAnchor="middle" fontSize="12" fontWeight="bold" fill="#f8fafc">Persistent Agent OS</text>
                <text x="440" y="309" textAnchor="middle" fontSize="10" fill="#94a3b8">Disk Checkpoints + Approval Gates</text>

                {/* External & Frontier Layer */}
                <rect x="640" y="20" width="240" height="320" rx="10" fill="#0f172a" stroke="#334155" strokeWidth="1.5" />
                <text x="760" y="48" textAnchor="middle" fontSize="13" fontWeight="bold" fill="#a855f7">Frontier Models & APIs</text>

                <rect x="655" y="65" width="210" height="55" rx="6" fill="#1e293b" stroke="#334155" strokeWidth="1" />
                <text x="760" y="88" textAnchor="middle" fontSize="11" fontWeight="bold" fill="#f8fafc">Google Gemini AI Engine</text>
                <text x="760" y="105" textAnchor="middle" fontSize="10" fill="#94a3b8">Gemini 4 / 3.1 / 3 &amp; Grounding</text>

                <rect x="655" y="130" width="210" height="65" rx="6" fill="#1e293b" stroke="#334155" strokeWidth="1" />
                <text x="760" y="152" textAnchor="middle" fontSize="11" fontWeight="bold" fill="#f8fafc">External MCP Servers</text>
                <text x="760" y="170" textAnchor="middle" fontSize="10" fill="#cbd5e1">Filesystem, Database, Git</text>
                <text x="760" y="185" textAnchor="middle" fontSize="9" fill="#94a3b8">Custom Enterprise Connectors</text>

                <rect x="655" y="205" width="210" height="55" rx="6" fill="#1e293b" stroke="#334155" strokeWidth="1" />
                <text x="760" y="227" textAnchor="middle" fontSize="11" fontWeight="bold" fill="#f8fafc">Global Telemetry APIs</text>
                <text x="760" y="244" textAnchor="middle" fontSize="10" fill="#94a3b8">Open-Meteo, Yahoo Finance, ISS</text>

                <rect x="655" y="270" width="210" height="55" rx="6" fill="#1e293b" stroke="#334155" strokeWidth="1" />
                <text x="760" y="292" textAnchor="middle" fontSize="11" fontWeight="bold" fill="#f8fafc">Google Maps Platform</text>
                <text x="760" y="309" textAnchor="middle" fontSize="10" fill="#94a3b8">@vis.gl/react-google-maps</text>

                {/* Connectors */}
                <line x1="240" y1="180" x2="278" y2="180" stroke="#06b6d4" strokeWidth="2" markerEnd="url(#flow-arr)" />
                <line x1="600" y1="180" x2="638" y2="180" stroke="#06b6d4" strokeWidth="2" markerEnd="url(#flow-arr)" />
              </svg>
            </div>
          </div>

          {/* Interactive MCP Registry & Tool Caller Grid */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Left: Tools & Resources Directory */}
            <div className="space-y-4">
              {/* Tools Directory */}
              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 space-y-3 shadow-sm">
                <div className="flex items-center justify-between pb-2 border-b border-slate-200 dark:border-slate-800">
                  <h4 className="text-xs font-bold text-slate-800 dark:text-slate-200 flex items-center gap-2">
                    <Radio className="w-4 h-4 text-cyan-600 dark:text-cyan-400" />
                    Available MCP Tools ({mcpTools.length})
                  </h4>
                  <span className="text-[10px] text-slate-500 font-mono">GET /api/mcp/tools</span>
                </div>

                <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
                  {mcpTools.map((t) => (
                    <div
                      key={t.name}
                      onClick={() => {
                        setSelectedTool(t.name);
                        setToolArgsText(buildSampleArgsForTool(t));
                      }}
                      className={`p-2.5 rounded-xl border transition cursor-pointer ${
                        selectedTool === t.name
                          ? "bg-cyan-500/10 border-cyan-500/40 text-cyan-900 dark:text-cyan-200"
                          : "bg-slate-50 dark:bg-slate-800/40 border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 hover:border-slate-300 dark:hover:border-slate-700"
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-mono text-xs font-bold text-slate-900 dark:text-slate-100">{t.name}</span>
                        <span className="px-1.5 py-0.5 rounded text-[9px] font-mono bg-slate-200/70 dark:bg-slate-800 text-cyan-700 dark:text-cyan-400 border border-slate-300 dark:border-slate-700">
                          {t.category || "tool"}
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-600 dark:text-slate-400 mt-1 line-clamp-2">{t.description}</p>
                    </div>
                  ))}
                </div>
              </div>

              {/* Resources Directory */}
              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 space-y-3 shadow-sm">
                <div className="flex items-center justify-between pb-2 border-b border-slate-200 dark:border-slate-800">
                  <h4 className="text-xs font-bold text-slate-800 dark:text-slate-200 flex items-center gap-2">
                    <Database className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                    Registered MCP Resources ({mcpResources.length})
                  </h4>
                  <span className="text-[10px] text-slate-500 font-mono">GET /api/mcp/resources</span>
                </div>

                <div className="space-y-2">
                  {mcpResources.map((r) => (
                    <div key={r.uri} className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200 dark:border-slate-800 space-y-1">
                      <div className="flex items-center justify-between">
                        <span className="font-bold text-xs text-slate-800 dark:text-slate-200">{r.name}</span>
                        <button
                          onClick={() => handleReadResource(r.uri)}
                          disabled={resourceLoading}
                          className="px-2 py-1 rounded text-[10px] font-bold bg-emerald-500/15 dark:bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/25 dark:hover:bg-emerald-500/30 border border-emerald-500/30 transition flex items-center gap-1"
                        >
                          <FileJson className="w-3 h-3" />
                          <span>Read URI</span>
                        </button>
                      </div>
                      <p className="text-[10px] font-mono text-emerald-700 dark:text-emerald-400">{r.uri}</p>
                      <p className="text-[11px] text-slate-600 dark:text-slate-400">{r.description}</p>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            {/* Right: Interactive Execution Playground */}
            <div className="space-y-4">
              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 space-y-3 shadow-sm">
                <div className="flex items-center justify-between pb-2 border-b border-slate-200 dark:border-slate-800">
                  <h4 className="text-xs font-bold text-slate-800 dark:text-slate-200 flex items-center gap-2">
                    <Terminal className="w-4 h-4 text-amber-600 dark:text-amber-400" />
                    MCP JSON-RPC 2.0 Execution Playground
                  </h4>
                  <span className="text-[10px] font-mono text-cyan-700 dark:text-cyan-400">POST /api/mcp/call</span>
                </div>

                <div className="space-y-2">
                  <label className="text-[10px] text-slate-600 dark:text-slate-400 font-mono block">Target MCP Tool:</label>
                  <select
                    aria-label="Target MCP tool"
                    value={selectedTool}
                    onChange={(e) => {
                      const nextName = e.target.value;
                      setSelectedTool(nextName);
                      const found = mcpTools.find((t) => t.name === nextName);
                      setToolArgsText(buildSampleArgsForTool(found || { name: nextName }));
                    }}
                    className="w-full px-3 py-2 bg-slate-100 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-slate-900 dark:text-slate-200 text-xs font-mono"
                  >
                    {mcpTools.map((t) => (
                      <option key={t.name} value={t.name}>
                        {t.name} ({t.category || "tool"})
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1">
                  <label className="text-[10px] text-slate-600 dark:text-slate-400 font-mono block">Arguments Payload (JSON):</label>
                  <textarea
                    rows={4}
                    value={toolArgsText}
                    onChange={(e) => setToolArgsText(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-950 border border-slate-300 dark:border-slate-800 rounded-xl text-cyan-300 font-mono text-xs focus:outline-none focus:border-cyan-500/50"
                  />
                </div>

                <button
                  onClick={handleExecuteToolCall}
                  disabled={toolExecuting}
                  className="w-full py-2.5 rounded-xl font-bold text-xs bg-gradient-to-r from-cyan-500 to-sky-500 hover:from-cyan-400 hover:to-sky-400 text-slate-950 transition flex items-center justify-center gap-2 disabled:opacity-50"
                >
                  {toolExecuting ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Play className="w-4 h-4 fill-current" />}
                  <span>Execute Tool via MCP JSON-RPC 2.0</span>
                </button>

                {/* Execution Result */}
                {toolCallResult && (() => {
                  const extractedSources: Array<{ title?: string; uri: string }> = [];
                  const contentArr = toolCallResult?.result?.content;
                  if (Array.isArray(contentArr)) {
                    for (const item of contentArr) {
                      const srcs = item?.data?.sources || item?.sources;
                      if (Array.isArray(srcs)) {
                        for (const s of srcs) {
                          if (s?.uri && !extractedSources.some((x) => x.uri === s.uri)) {
                            extractedSources.push(s);
                          }
                        }
                      }
                    }
                  }
                  return (
                    <div className="space-y-2 pt-2 border-t border-slate-200 dark:border-slate-800">
                      <span className="text-[10px] font-mono text-slate-600 dark:text-slate-400 block">Response Output:</span>
                      <pre className="p-3 rounded-xl bg-slate-950 border border-slate-300 dark:border-slate-800 text-[11px] font-mono text-slate-200 overflow-x-auto max-h-60">
                        {JSON.stringify(toolCallResult, null, 2)}
                      </pre>
                      {extractedSources.length > 0 && (
                        <div className="flex flex-wrap gap-1.5 pt-1">
                          {extractedSources.map((s, idx) => (
                            <a
                              key={idx}
                              href={s.uri}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 text-[10px] text-cyan-700 dark:text-cyan-400 hover:underline bg-slate-100 dark:bg-slate-950 px-2 py-0.5 rounded border border-slate-200 dark:border-slate-800"
                            >
                              <ExternalLink className="w-2.5 h-2.5" />
                              <span>{s.title || s.uri}</span>
                            </a>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })()}
              </div>

              {/* Resource Viewer Modal/Card */}
              {resourceResult && (
                <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 space-y-2 shadow-sm">
                  <div className="flex items-center justify-between pb-2 border-b border-slate-200 dark:border-slate-800">
                    <h5 className="text-xs font-bold text-emerald-700 dark:text-emerald-300 flex items-center gap-2">
                      <FileJson className="w-3.5 h-3.5" />
                      Loaded Resource: {selectedResourceUri}
                    </h5>
                    <button onClick={() => setResourceResult(null)} className="text-[10px] text-slate-500 hover:text-slate-800 dark:hover:text-slate-300">
                      Clear
                    </button>
                  </div>
                  <pre className="p-3 rounded-xl bg-slate-950 border border-slate-300 dark:border-slate-800 text-[10px] font-mono text-emerald-300/90 overflow-x-auto max-h-52">
                    {JSON.stringify(resourceResult, null, 2)}
                  </pre>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ---------------------------------------------------------------------- */}
      {/* 6. ON-DEVICE HARDWARE & EDGE ARCHITECTURE TAB                          */}
      {/* ---------------------------------------------------------------------- */}
      {activeTab === "hardware_edge" && (
        <div className="space-y-6">
          {/* Hardware Telemetry Top Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 tabular-nums">
            <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-2 shadow-sm">
              <div className="flex items-center justify-between text-slate-500 dark:text-slate-400 text-xs">
                <span>Host Compute Node</span>
                <Cpu className="w-4 h-4 text-cyan-600 dark:text-cyan-400" />
              </div>
              <div className="text-sm font-bold text-slate-900 dark:text-slate-100 truncate" title={hardwareStatus?.computeUnit?.model}>
                {hardwareStatus?.computeUnit?.model || "Awaiting Host Telemetry"}
              </div>
              <div className="space-y-1 text-[11px] text-slate-600 dark:text-slate-400">
                <div className="flex justify-between">
                  <span>CPU Cores / Arch:</span>
                  <span className="font-mono text-cyan-700 dark:text-cyan-300">
                    {hardwareStatus?.computeUnit?.cpuCores != null ? `${hardwareStatus.computeUnit.cpuCores}c (${hardwareStatus.computeUnit.arch})` : "—"}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span>1m Load Avg / GPU:</span>
                  <span className="font-mono text-emerald-700 dark:text-emerald-400">
                    {hardwareStatus?.computeUnit?.loadAvg1m != null ? `${hardwareStatus.computeUnit.loadAvg1m}` : "—"} / {hardwareStatus?.computeUnit?.vramTotalGB != null ? `${hardwareStatus.computeUnit.vramTotalGB}GB` : "No GPU"}
                  </span>
                </div>
              </div>
            </div>

            <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-2 shadow-sm">
              <div className="flex items-center justify-between text-slate-500 dark:text-slate-400 text-xs">
                <span>Host RAM &amp; Disk</span>
                <HardDrive className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
              </div>
              <div className="text-lg font-bold text-slate-900 dark:text-slate-100">
                {hardwareStatus?.memoryAndStorage?.totalRamGB != null ? `${hardwareStatus.memoryAndStorage.totalRamGB} GB RAM` : "Unreported"}
              </div>
              <div className="space-y-1 text-[11px] text-slate-600 dark:text-slate-400">
                <div className="flex justify-between">
                  <span>Used RAM / Node RSS:</span>
                  <span className="font-mono text-indigo-700 dark:text-indigo-300">
                    {hardwareStatus?.memoryAndStorage?.usedRamGB != null ? `${hardwareStatus.memoryAndStorage.usedRamGB} GB` : "—"} ({hardwareStatus?.memoryAndStorage?.processRssMB ?? "—"} MB)
                  </span>
                </div>
                <div className="flex justify-between">
                  <span>Disk Free / Store:</span>
                  <span className="font-mono text-cyan-700 dark:text-cyan-300">
                    {hardwareStatus?.memoryAndStorage?.nvmeStorageFreeTB != null ? `${hardwareStatus.memoryAndStorage.nvmeStorageFreeTB} TB` : "—"} • Disk JSON
                  </span>
                </div>
              </div>
            </div>

            <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-2 shadow-sm">
              <div className="flex items-center justify-between text-slate-500 dark:text-slate-400 text-xs">
                <span>Runtime &amp; Sensors</span>
                <Zap className="w-4 h-4 text-amber-600 dark:text-amber-400" />
              </div>
              <div className="text-lg font-bold text-slate-900 dark:text-slate-100">
                {hardwareStatus?.powerAndThermals?.upsStatus === "CONTAINER_HOST_MANAGED"
                  ? "Container Managed"
                  : hardwareStatus?.powerAndThermals?.upsStatus || "Awaiting Runtime"}
              </div>
              <div className="space-y-1 text-[11px] text-slate-600 dark:text-slate-400">
                <div className="flex justify-between">
                  <span>Telemetry Source:</span>
                  <span className="font-mono text-emerald-700 dark:text-emerald-400">
                    {hardwareStatus?.telemetrySource || "HOST_OS"}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span>Server Uptime:</span>
                  <span className="font-mono text-amber-700 dark:text-amber-300">
                    {hardwareStatus?.powerAndThermals?.uptimeHours != null ? `${hardwareStatus.powerAndThermals.uptimeHours} hrs` : "—"}
                  </span>
                </div>
              </div>
            </div>

            <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-2 shadow-sm">
              <div className="flex items-center justify-between text-slate-500 dark:text-slate-400 text-xs">
                <span>Google + WWW Engine</span>
                <Activity className="w-4 h-4 text-purple-600 dark:text-purple-400" />
              </div>
              <div className="text-sm font-bold text-slate-900 dark:text-slate-100">
                {hardwareStatus?.runtimeEngines?.onlineRuntime?.status === "CONFIGURED_READY"
                  ? "Google Gemini + Live Search Ready"
                  : "Gemini Key Required"}
              </div>
              <div className="space-y-1 text-[11px] text-slate-600 dark:text-slate-400">
                <div className="flex justify-between">
                  <span>Search Grounding:</span>
                  <span
                    className={`font-mono ${
                      hardwareStatus?.runtimeEngines?.primarySearchEngine?.status === "CONFIGURED_READY"
                        ? "text-emerald-700 dark:text-emerald-300"
                        : "text-amber-600 dark:text-amber-400"
                    }`}
                  >
                    {hardwareStatus?.runtimeEngines?.primarySearchEngine?.status || "UNAVAILABLE"}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span>Cloud SDK Engine:</span>
                  <span className="font-mono text-cyan-700 dark:text-cyan-300">@google/genai</span>
                </div>
              </div>
            </div>
          </div>

          {/* Google Cloud & World Wide Web Architecture Diagram Card */}
          <div className="bg-white dark:bg-slate-900/90 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-4 shadow-sm">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-slate-800">
              <div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                  <HardDrive className="w-4 h-4 text-cyan-600 dark:text-cyan-400" />
                  Runtime Architecture Blueprint (Google Cloud &amp; World Wide Web)
                </h3>
                <p className="text-xs text-slate-600 dark:text-slate-400">
                  Live architecture connecting Cloud Run host runtime, MCP Gateway, and Google Gemini with Search &amp; URL Context grounding.
                </p>
              </div>
              <span className="px-2.5 py-1 rounded text-[10px] font-bold bg-cyan-500/10 text-cyan-700 dark:text-cyan-300 border border-cyan-500/30">
                Google + WWW Live
              </span>
            </div>

            <div className="w-full overflow-x-auto rounded-xl bg-slate-950 p-4 border border-slate-300 dark:border-slate-800/80">
              <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 860 360" className="w-full min-w-[650px] h-auto text-slate-200">
                <defs>
                  <marker id="hw-arr" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
                    <path d="M 0 1 L 10 5 L 0 9 z" fill="#06b6d4" />
                  </marker>
                </defs>

                {/* Cloud Host Runtime Layer */}
                <rect x="20" y="20" width="240" height="320" rx="10" fill="#0f172a" stroke="#334155" strokeWidth="1.5" />
                <text x="140" y="48" textAnchor="middle" fontSize="13" fontWeight="bold" fill="#38bdf8">Cloud Host Runtime</text>

                <rect x="35" y="65" width="210" height="70" rx="6" fill="#1e293b" stroke="#334155" strokeWidth="1" />
                <text x="140" y="90" textAnchor="middle" fontSize="11" fontWeight="bold" fill="#f8fafc">Google Cloud Run Container</text>
                <text x="140" y="108" textAnchor="middle" fontSize="10" fill="#94a3b8">Node os.cpus() Telemetry</text>

                <rect x="35" y="145" width="210" height="85" rx="6" fill="#1e293b" stroke="#334155" strokeWidth="1" />
                <text x="140" y="170" textAnchor="middle" fontSize="11" fontWeight="bold" fill="#f8fafc">Firestore &amp; Per-UID State</text>
                <text x="140" y="188" textAnchor="middle" fontSize="10" fill="#38bdf8">Atomic Cloud + Disk Sync</text>
                <text x="140" y="205" textAnchor="middle" fontSize="9" fill="#94a3b8">Notes, Memories &amp; Watchlists</text>

                <rect x="35" y="240" width="210" height="80" rx="6" fill="#1e293b" stroke="#334155" strokeWidth="1" />
                <text x="140" y="265" textAnchor="middle" fontSize="11" fontWeight="bold" fill="#f8fafc">Google OAuth 2.0 Gate</text>
                <text x="140" y="285" textAnchor="middle" fontSize="10" fill="#22d3ee">Per-User Token Isolation</text>

                {/* Google Gemini & MCP Layer */}
                <rect x="300" y="20" width="260" height="320" rx="10" fill="#0f172a" stroke="#06b6d4" strokeWidth="1.5" />
                <text x="430" y="48" textAnchor="middle" fontSize="13" fontWeight="bold" fill="#22d3ee">Google Gemini &amp; MCP</text>

                <rect x="315" y="65" width="230" height="70" rx="6" fill="#1e293b" stroke="#334155" strokeWidth="1" />
                <text x="430" y="90" textAnchor="middle" fontSize="11" fontWeight="bold" fill="#f8fafc">Google Search Grounding</text>
                <text x="430" y="108" textAnchor="middle" fontSize="10" fill="#94a3b8">@google/genai + Live Citations</text>

                <rect x="315" y="145" width="230" height="85" rx="6" fill="#0891b2" fillOpacity="0.2" stroke="#06b6d4" strokeWidth="1.5" />
                <text x="430" y="170" textAnchor="middle" fontSize="11" fontWeight="bold" fill="#38bdf8">MCP Server Gateway</text>
                <text x="430" y="188" textAnchor="middle" fontSize="10" fill="#f8fafc">Standardized JSON-RPC Tools</text>
                <text x="430" y="205" textAnchor="middle" fontSize="9" fill="#94a3b8">Live WWW Telemetry &amp; Agents</text>

                <rect x="315" y="240" width="230" height="80" rx="6" fill="#1e293b" stroke="#334155" strokeWidth="1" />
                <text x="430" y="265" textAnchor="middle" fontSize="11" fontWeight="bold" fill="#f8fafc">Persistent Agent OS</text>
                <text x="430" y="285" textAnchor="middle" fontSize="10" fill="#94a3b8">OTP &amp; Guardian Approval Gates</text>

                {/* World Wide Web Routing Modes */}
                <rect x="600" y="20" width="240" height="320" rx="10" fill="#0f172a" stroke="#a855f7" strokeWidth="1.5" />
                <text x="720" y="48" textAnchor="middle" fontSize="13" fontWeight="bold" fill="#c084fc">World Wide Web Router</text>

                <rect x="615" y="65" width="210" height="80" rx="6" fill="#1e293b" stroke="#334155" strokeWidth="1" />
                <text x="720" y="90" textAnchor="middle" fontSize="11" fontWeight="bold" fill="#f8fafc">Fast Search Grounding</text>
                <text x="720" y="108" textAnchor="middle" fontSize="10" fill="#a855f7">Gemini Flash + Google Search</text>
                <text x="720" y="125" textAnchor="middle" fontSize="9" fill="#94a3b8">Low-Latency Real-Time Facts</text>

                <rect x="615" y="155" width="210" height="85" rx="6" fill="#1e293b" stroke="#334155" strokeWidth="1" />
                <text x="720" y="180" textAnchor="middle" fontSize="11" fontWeight="bold" fill="#f8fafc">Deep Web + URL Context</text>
                <text x="720" y="198" textAnchor="middle" fontSize="10" fill="#38bdf8">Gemini Frontier Reasoning</text>
                <text x="720" y="215" textAnchor="middle" fontSize="9" fill="#94a3b8">Multi-Source Research &amp; Links</text>

                <rect x="615" y="250" width="210" height="70" rx="6" fill="#1e293b" stroke="#334155" strokeWidth="1" />
                <text x="720" y="275" textAnchor="middle" fontSize="11" fontWeight="bold" fill="#f8fafc">Live WWW APIs (/ws)</text>
                <text x="720" y="293" textAnchor="middle" fontSize="9" fill="#94a3b8">USGS, NASA, PubChem, Yahoo, ADS-B</text>

                {/* Connectors */}
                <line x1="260" y1="180" x2="298" y2="180" stroke="#06b6d4" strokeWidth="2" markerEnd="url(#hw-arr)" />
                <line x1="560" y1="180" x2="598" y2="180" stroke="#06b6d4" strokeWidth="2" markerEnd="url(#hw-arr)" />
              </svg>
            </div>
          </div>

          {/* Interactive Google Gemini + World Wide Web Router */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-4 shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-200 dark:border-slate-800">
              <div>
                <h4 className="text-sm font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                  <Zap className="w-4 h-4 text-cyan-600 dark:text-cyan-400" />
                  Google Gemini &amp; World Wide Web Router
                </h4>
                <p className="text-xs text-slate-600 dark:text-slate-400">
                  Execute live queries across Fast Google Search Grounding vs Deep Gemini Reasoning + URL Context.
                </p>
              </div>

              {/* Mode Toggle Button */}
              <div className="flex items-center gap-2 bg-slate-100 dark:bg-slate-950 p-1 rounded-xl border border-slate-200 dark:border-slate-800">
                <button
                  onClick={() => setPreferOnline(true)}
                  className={`flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-semibold transition ${
                    preferOnline
                      ? "bg-cyan-500/15 dark:bg-cyan-500/20 text-cyan-700 dark:text-cyan-300 border border-cyan-500/30"
                      : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
                  }`}
                >
                  <Wifi className="w-3.5 h-3.5" />
                  <span>Fast Google Search</span>
                </button>
                <button
                  onClick={() => setPreferOnline(false)}
                  className={`flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-semibold transition ${
                    !preferOnline
                      ? "bg-purple-500/15 dark:bg-purple-500/20 text-purple-700 dark:text-purple-300 border border-purple-500/30"
                      : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
                  }`}
                >
                  <Activity className="w-3.5 h-3.5" />
                  <span>Deep Web + URL Context</span>
                </button>
              </div>
            </div>

            <div className="space-y-3">
              <div className="space-y-1">
                <label className="text-[10px] text-slate-600 dark:text-slate-400 font-mono block">Query Prompt:</label>
                <input
                  type="text"
                  value={hybridPrompt}
                  onChange={(e) => setHybridPrompt(e.target.value)}
                  placeholder="Ask any real-time research, web URL, or coding question..."
                  className="w-full px-4 py-2.5 bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-800 rounded-xl text-slate-900 dark:text-slate-200 text-xs focus:outline-none focus:border-cyan-500"
                />
              </div>

              <button
                onClick={handleExecuteHybridQuery}
                disabled={hybridExecuting || !hybridPrompt.trim()}
                className="py-2.5 px-5 rounded-xl font-bold text-xs bg-cyan-500 hover:bg-cyan-400 text-slate-950 transition flex items-center justify-center gap-2 disabled:opacity-50"
              >
                {hybridExecuting ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Play className="w-4 h-4 fill-current" />}
                <span>Execute Query via Google + WWW Router (/api/mcp/hybrid-query)</span>
              </button>

              {/* Execution Output */}
              {hybridResult && (
                <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-3 pt-3">
                  <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-200 dark:border-slate-800">
                    <div className="flex items-center gap-2">
                      <span className="font-bold text-xs text-slate-800 dark:text-slate-200">Execution Mode:</span>
                      <span
                        className={`px-2 py-0.5 rounded text-[10px] font-mono font-bold ${
                          hybridResult.mode === "google_search_fast"
                            ? "bg-cyan-500/15 dark:bg-cyan-500/20 text-cyan-700 dark:text-cyan-300 border border-cyan-500/30"
                            : hybridResult.mode === "google_deep_web"
                            ? "bg-purple-500/15 dark:bg-purple-500/20 text-purple-700 dark:text-purple-300 border border-purple-500/30"
                            : "bg-amber-500/15 dark:bg-amber-500/20 text-amber-700 dark:text-amber-300 border border-amber-500/30"
                        }`}
                      >
                        {hybridResult.mode || "google_web_router"}
                      </span>
                    </div>
                    <span className="text-[10px] font-mono text-slate-500 dark:text-slate-400">
                      Model: {hybridResult.modelUsed || "Frontier Model"}
                    </span>
                  </div>

                  {hybridResult.error && !hybridResult.text ? (
                    <div className="p-3 rounded-lg bg-rose-500/10 border border-rose-500/30 text-xs text-rose-700 dark:text-rose-300 leading-relaxed">
                      {hybridResult.error}
                    </div>
                  ) : (
                    <div className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
                      <SimpleMarkdownBlock text={hybridResult.text} />
                    </div>
                  )}

                  {hybridResult.sources && hybridResult.sources.length > 0 && (
                    <div className="pt-2 border-t border-slate-200 dark:border-slate-800 space-y-1">
                      <span className="text-[10px] font-mono text-slate-500 block">Grounding Citations:</span>
                      <div className="flex flex-wrap gap-2">
                        {hybridResult.sources.map((s: any, idx: number) => (
                          <a
                            key={idx}
                            href={s.uri}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-[10px] text-cyan-700 dark:text-cyan-400 hover:underline flex items-center gap-1 bg-white dark:bg-slate-900 px-2 py-0.5 rounded border border-slate-200 dark:border-slate-800"
                          >
                            <ExternalLink className="w-2.5 h-2.5" />
                            {s.title || s.uri}
                          </a>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
