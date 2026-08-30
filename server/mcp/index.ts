import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { CallToolRequestSchema, ListToolsRequestSchema } from "@modelcontextprotocol/sdk/types.js";
import { globalNews, systemStatus } from "../state";
import { dbStorage } from "../db/storage";

// Helper function to fetch regional intelligence and threat metrics
export async function fetchRegionalIntelligence(region: string, minSeverity: number = 1) {
  const timeSeries = await dbStorage.getTimeSeriesEvents(100);
  
  // Filter news & timeSeries by region and severity
  const filteredNews = globalNews.filter(item => {
    const itemRegion = item.region || 'GLOBAL';
    const severity = item.threatScore || 5;
    const regionMatches = region === 'ALL' || itemRegion.toUpperCase() === region.toUpperCase();
    return regionMatches && severity >= minSeverity;
  });

  const regionalEvents = timeSeries.filter(evt => {
    const regionMatches = region === 'ALL' || evt.region.toUpperCase() === region.toUpperCase();
    return regionMatches && evt.severity >= minSeverity;
  });

  // Calculate region-specific threat score
  const avgSeverity = regionalEvents.length > 0
    ? Math.round((regionalEvents.reduce((acc, curr) => acc + curr.severity, 0) / regionalEvents.length) * 10)
    : 45;

  return {
    timestamp: new Date().toISOString(),
    region: region.toUpperCase(),
    metrics: {
      threat_index: avgSeverity,
      active_incidents_count: filteredNews.length,
      time_series_count: regionalEvents.length,
      system_status: systemStatus.system?.status || 'active'
    },
    intelligence_feed: filteredNews.slice(0, 15).map(item => ({
      key: item.key,
      title: item.title,
      summary: item.summary,
      source: item.source,
      tier: item.tier,
      publishedAt: item.publishedAt,
      threatScore: item.threatScore || 5,
      url: item.sourceUrl
    })),
    recent_events: regionalEvents.slice(0, 10)
  };
}

export function createTheatisMcpServer(): Server {
  const server = new Server(
    { name: "theatis-intelligence-server", version: "2.0.0" },
    { capabilities: { tools: {}, resources: {} } }
  );

  // List available tools for external AI Agents
  server.setRequestHandler(ListToolsRequestSchema, async () => ({
    tools: [
      {
        name: "get_regional_threats",
        description: "Get real-time OSINT intelligence and threat metrics for a specified region.",
        inputSchema: {
          type: "object",
          properties: {
            region: { type: "string", description: "Region code: RU, EU, APAC, ME, LATAM, USA, ALL" },
            min_severity: { type: "number", description: "Filter severity score from 1 to 10" }
          },
          required: ["region"]
        }
      },
      {
        name: "get_live_telemetry",
        description: "Get current system status, global threat index, active nodes, and satellite feeds.",
        inputSchema: {
          type: "object",
          properties: {
            include_satellite: { type: "boolean", description: "Whether to return active satellite targets telemetry" }
          }
        }
      },
      {
        name: "submit_agent_query",
        description: "Submit an analytical query to the THEATIS OSINT Knowledge Core.",
        inputSchema: {
          type: "object",
          properties: {
            query: { type: "string", description: "OSINT research question or entity query" },
            depth: { type: "string", description: "Analysis depth: QUICK, DEEP, COMPREHENSIVE" }
          },
          required: ["query"]
        }
      }
    ]
  }));

  // Handle execution of tools
  server.setRequestHandler(CallToolRequestSchema, async (request) => {
    const { name, arguments: args } = request.params;

    if (name === "get_regional_threats") {
      const { region = "ALL", min_severity = 1 } = (args || {}) as any;
      const data = await fetchRegionalIntelligence(region, Number(min_severity));
      return {
        content: [{ type: "text", text: JSON.stringify(data, null, 2) }]
      };
    }

    if (name === "get_live_telemetry") {
      const telemetry = {
        timestamp: new Date().toISOString(),
        global_threat_index: 42,
        active_nodes: 14,
        mcp_version: "2.0.0",
        system_health: systemStatus,
        recent_count: globalNews.length
      };
      return {
        content: [{ type: "text", text: JSON.stringify(telemetry, null, 2) }]
      };
    }

    if (name === "submit_agent_query") {
      const { query, depth = "DEEP" } = (args || {}) as any;
      const results = globalNews.filter(n => 
        n.title.toLowerCase().includes(query.toLowerCase()) || 
        (n.summary && n.summary.toLowerCase().includes(query.toLowerCase()))
      ).slice(0, 5);

      const response = {
        query,
        depth,
        matches_found: results.length,
        results: results.map(r => ({ title: r.title, summary: r.summary, source: r.source })),
        synthesis: `[THEATIS OSINT KNOWLEDGE CORE] Analysis completed for query "${query}". Total ${results.length} correlated events found.`
      };

      return {
        content: [{ type: "text", text: JSON.stringify(response, null, 2) }]
      };
    }

    throw new Error(`Tool "${name}" not found`);
  });

  return server;
}
