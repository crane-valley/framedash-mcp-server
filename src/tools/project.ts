import type { ApiClient } from "@framedash/api-client";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { fetchContent, fetchProjectMaps, fetchProjectStatus } from "../api.js";
import { errorResult, projectClient, textResult, truncateArray } from "../helpers.js";

export function registerProjectTools(server: McpServer, apiClient: ApiClient): void {
	server.registerTool(
		"list_projects",
		{
			title: "List Projects",
			description: "List projects accessible to the current credential. Requires analytics:read.",
		},
		async () => {
			try {
				const data = await apiClient.get("/api/v1/projects");
				return textResult(data);
			} catch (err) {
				return errorResult(err);
			}
		},
	);

	server.registerTool(
		"get_project_status",
		{
			title: "Get Project Status",
			description:
				"Get the status of a project (event counts, last event time, etc.). Requires analytics:read.",
			inputSchema: {
				project_id: z.string().uuid().optional().describe("Override the default project ID"),
			},
		},
		async (args) => {
			try {
				const client = projectClient(apiClient, args.project_id);
				const data = await fetchProjectStatus(client);
				return textResult(data);
			} catch (err) {
				return errorResult(err);
			}
		},
	);

	server.registerTool(
		"list_maps",
		{
			title: "List Maps",
			description:
				"List all maps in the project, including upAxis and bounds for interpreting heatmap coordinates. Requires analytics:read.",
			inputSchema: {
				project_id: z.string().uuid().optional().describe("Override the default project ID"),
			},
		},
		async (args) => {
			try {
				const client = projectClient(apiClient, args.project_id);
				const data = await fetchProjectMaps(client);
				return textResult(data);
			} catch (err) {
				return errorResult(err);
			}
		},
	);

	server.registerTool(
		"list_content",
		{
			title: "List Content",
			description:
				"List content registry entries (event names, display labels, etc.), at most 1000 per call; page with limit and offset. Requires analytics:read.",
			inputSchema: {
				project_id: z.string().uuid().optional().describe("Override the default project ID"),
				type: z.string().optional().describe("Filter by content type"),
				limit: z
					.number()
					.int()
					.min(1)
					.max(1000)
					.optional()
					.describe("Max entries to return (default 1000)"),
				offset: z.number().int().min(0).optional().describe("Entries to skip (default 0)"),
			},
		},
		async (args) => {
			try {
				const client = projectClient(apiClient, args.project_id);
				const page = await fetchContent(client, {
					type: args.type,
					limit: args.limit,
					offset: args.offset,
				});
				if (!Array.isArray(page.data)) return textResult(page.data);
				const { text, shown } = truncateArray(page.data);
				if (!page.hasMore && shown === page.data.length) return textResult(page.data);
				// A first entry too large to render whole is shown cut; the next call must still move on.
				const next = (args.offset ?? 0) + Math.max(1, shown);
				return {
					content: [
						{
							type: "text" as const,
							text: `${text}\n\n[more entries exist: call list_content with offset=${next} to continue]`,
						},
					],
				};
			} catch (err) {
				return errorResult(err);
			}
		},
	);
}
