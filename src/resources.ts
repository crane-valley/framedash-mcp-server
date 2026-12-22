import type { ApiClient } from "@framedash/api-client";
import { type McpServer, ResourceTemplate } from "@modelcontextprotocol/sdk/server/mcp.js";
import { fetchProjectContent, fetchProjectMaps, fetchProjectStatus } from "./api.js";
import { boundedJson, getErrorMessage, projectClient } from "./helpers.js";

function jsonResource(uri: string, data: unknown, page?: { projectId: string; hasMore: boolean }) {
	const { json, truncated, shown } = boundedJson(data);
	const contents = [{ uri, text: json }];
	if (page && shown !== null && (page.hasMore || truncated)) {
		return {
			contents,
			_meta: {
				"framedash.dev/continuation": {
					tool: "list_content",
					arguments: {
						project_id: page.projectId,
						offset: shown,
					},
				},
			},
		};
	}
	return truncated ? { contents, _meta: { "framedash.dev/truncated": true } } : { contents };
}

export function registerResources(server: McpServer, apiClient: ApiClient): void {
	server.registerResource(
		"projects",
		"framedash://projects",
		{
			title: "Projects",
			description: "Project bound to the current API key",
			mimeType: "application/json",
		},
		async () => {
			try {
				const data = await apiClient.get("/api/v1/projects");
				return jsonResource("framedash://projects", data);
			} catch (err) {
				const msg = getErrorMessage(err);
				return jsonResource("framedash://projects", { error: msg });
			}
		},
	);

	server.registerResource(
		"project-maps",
		new ResourceTemplate("framedash://projects/{projectId}/maps", { list: undefined }),
		{
			title: "Project Maps",
			description: "Maps in a project with coordinates",
			mimeType: "application/json",
		},
		async (uri, params) => {
			try {
				const client = projectClient(apiClient, String(params.projectId));
				const data = await fetchProjectMaps(client);
				return jsonResource(uri.href, data);
			} catch (err) {
				const msg = getErrorMessage(err);
				return jsonResource(uri.href, { error: msg });
			}
		},
	);

	server.registerResource(
		"project-content",
		new ResourceTemplate("framedash://projects/{projectId}/content", { list: undefined }),
		{
			title: "Content Registry",
			description: "Content entries (event names, display labels)",
			mimeType: "application/json",
		},
		async (uri, params) => {
			try {
				const client = projectClient(apiClient, String(params.projectId));
				const page = await fetchProjectContent(client);
				return jsonResource(uri.href, page.data, {
					projectId: String(params.projectId),
					hasMore: page.hasMore,
				});
			} catch (err) {
				const msg = getErrorMessage(err);
				return jsonResource(uri.href, { error: msg });
			}
		},
	);

	server.registerResource(
		"project-status",
		new ResourceTemplate("framedash://projects/{projectId}/status", { list: undefined }),
		{
			title: "Project Status",
			description: "Project status and event statistics",
			mimeType: "application/json",
		},
		async (uri, params) => {
			try {
				const client = projectClient(apiClient, String(params.projectId));
				const data = await fetchProjectStatus(client);
				return jsonResource(uri.href, data);
			} catch (err) {
				const msg = getErrorMessage(err);
				return jsonResource(uri.href, { error: msg });
			}
		},
	);
}
