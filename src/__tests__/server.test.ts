import { ApiClient } from "@framedash/api-client";
import { describe, expect, it, vi } from "vitest";
import { createServer } from "../server.js";

const throwOnError = (err: Error): never => {
	throw err;
};

function mockClient(data: unknown = []): ApiClient {
	const client = new ApiClient({
		baseUrl: "http://localhost",
		apiKey: "test-key",
		projectId: "test-project",
		onError: throwOnError,
	});
	vi.spyOn(client, "get").mockResolvedValue(data);
	vi.spyOn(client, "getEnvelope").mockResolvedValue({ success: true, data });
	vi.spyOn(client, "post").mockResolvedValue(data);
	return client;
}

describe("createServer", () => {
	it("creates a server with 14 tools", () => {
		const server = createServer(mockClient(), "0.0.0-test");
		expect(server).toBeDefined();
		expect(server.server).toBeDefined();
	});

	it("registers all 14 tools", () => {
		const client = mockClient();
		const server = createServer(client, "0.0.0-test");

		const tools = (server as unknown as { _registeredTools: Record<string, unknown> })
			._registeredTools;
		const toolNames = Object.keys(tools);

		const expectedTools = [
			"query",
			"get_dashboard",
			"get_retention",
			"get_funnel",
			"get_insights",
			"get_heatmap",
			"list_builds",
			"compare_builds",
			"list_projects",
			"get_project_status",
			"list_maps",
			"list_content",
			"list_alerts",
			"get_alert_history",
		];

		for (const name of expectedTools) {
			expect(toolNames).toContain(name);
		}
		expect(toolNames).toHaveLength(14);
	});

	it("registers 1 static resource and 3 resource templates", () => {
		const server = createServer(mockClient(), "0.0.0-test");

		const resources = Object.keys(
			(server as unknown as { _registeredResources: Record<string, unknown> })._registeredResources,
		);
		expect(resources).toContain("framedash://projects");
		expect(resources).toHaveLength(1);

		const templates = Object.keys(
			(server as unknown as { _registeredResourceTemplates: Record<string, unknown> })
				._registeredResourceTemplates,
		);
		expect(templates).toContain("project-maps");
		expect(templates).toContain("project-content");
		expect(templates).toContain("project-status");
		expect(templates).toHaveLength(3);
	});

	it("executes every registered tool against the API client", async () => {
		const client = mockClient({ ok: true });
		const server = createServer(client, "0.0.0-test");
		const tools = (
			server as unknown as {
				_registeredTools: Record<
					string,
					{
						handler: (
							args: Record<string, unknown>,
							extra: Record<string, unknown>,
						) => Promise<unknown>;
					}
				>;
			}
		)._registeredTools;

		const inputs: Record<string, Record<string, unknown>> = {
			query: { sql: "SELECT 1", limit: 5 },
			get_dashboard: { days: 7 },
			get_retention: { days: 14 },
			get_funnel: { steps: "spawn,win", days: 30, window: 3600 },
			get_insights: { metric: "count", group_by: "event_name", days: 7, limit: 10 },
			get_heatmap: { map_id: "arena", cell_size: 25, days: 7 },
			list_builds: { days: 30 },
			compare_builds: { baseline: "base", candidate: "candidate" },
			list_projects: {},
			get_project_status: {},
			list_maps: {},
			list_content: { type: "event" },
			list_alerts: {},
			get_alert_history: { limit: 10 },
		};

		for (const [name, args] of Object.entries(inputs)) {
			const tool = tools[name];
			if (!tool) {
				throw new Error(`Expected registered tool: ${name}`);
			}
			await expect(tool.handler(args, {})).resolves.toMatchObject({
				content: [{ type: "text" }],
			});
		}

		expect(client.post).toHaveBeenCalledWith("/api/v1/query", {
			project_id: "test-project",
			sql: "SELECT 1",
			limit: 5,
		});
		expect(client.get).toHaveBeenCalledWith(expect.stringContaining("coordinates=world"));
	});
});

describe("ApiClient", () => {
	it("builds project paths with encoding", () => {
		const client = new ApiClient({
			baseUrl: "https://example.com",
			apiKey: "key",
			projectId: "proj-123",
			onError: throwOnError,
		});
		expect(client.projectPath("dashboard")).toBe("/api/v1/projects/proj-123/dashboard");
	});

	it("encodes special characters in project ID", () => {
		const client = new ApiClient({
			baseUrl: "https://example.com",
			apiKey: "key",
			projectId: "proj/special",
			onError: throwOnError,
		});
		expect(client.projectPath("maps")).toBe("/api/v1/projects/proj%2Fspecial/maps");
	});

	it("creates new client with withProject", () => {
		const client = new ApiClient({
			baseUrl: "https://example.com",
			apiKey: "key",
			projectId: "proj-1",
			onError: throwOnError,
		});
		const override = client.withProject("proj-2");
		expect(override.projectPath("status")).toBe("/api/v1/projects/proj-2/status");
		expect(client.projectPath("status")).toBe("/api/v1/projects/proj-1/status");
	});
});

describe("content listing", () => {
	type Handler = (args: unknown, extra: unknown) => Promise<{ content: { text: string }[] }>;

	function listContentTool(client: ApiClient): Handler {
		const server = createServer(client, "0.0.0-test");
		const tool = (server as unknown as { _registeredTools: Record<string, { handler: Handler }> })
			._registeredTools.list_content;
		if (!tool) throw new Error("list_content not registered");
		return tool.handler;
	}

	it("list_content sends one request with limit and offset and names the next offset", async () => {
		const client = mockClient();
		vi.mocked(client.getEnvelope).mockResolvedValueOnce({
			success: true,
			data: [{ contentId: "a" }, { contentId: "b" }],
			has_more: true,
		});

		const result = await listContentTool(client)({ type: "event", limit: 2, offset: 4 }, {});

		expect(client.getEnvelope).toHaveBeenCalledOnce();
		expect(client.getEnvelope).toHaveBeenCalledWith("/api/v1/content?type=event&limit=2&offset=4");
		expect(result.content[0]?.text).toContain("offset=6");
	});

	it("list_content adds no note when the list is complete", async () => {
		const client = mockClient([{ contentId: "a" }]);

		const result = await listContentTool(client)({}, {});

		expect(client.getEnvelope).toHaveBeenCalledWith("/api/v1/content");
		expect(result.content[0]?.text).toBe(JSON.stringify([{ contentId: "a" }], null, 2));
	});

	it("the project-content resource reads one page and says when it is partial", async () => {
		const client = mockClient();
		vi.spyOn(client, "withProject").mockReturnValue(client);
		vi.mocked(client.getEnvelope).mockResolvedValueOnce({
			success: true,
			data: [{ contentId: "a" }],
			has_more: true,
		});
		const server = createServer(client, "0.0.0-test");
		const template = (
			server as unknown as {
				_registeredResourceTemplates: Record<
					string,
					{ readCallback: (uri: URL, params: Record<string, string>) => unknown }
				>;
			}
		)._registeredResourceTemplates["project-content"];

		const result = (await template?.readCallback(
			new URL("framedash://projects/test-project/content"),
			{ projectId: "11111111-2222-3333-4444-555555555555" },
		)) as { contents: { text: string }[] };

		expect(client.getEnvelope).toHaveBeenCalledOnce();
		expect(client.getEnvelope).toHaveBeenCalledWith("/api/v1/projects/test-project/content");
		expect(JSON.parse(result.contents[0]?.text ?? "")).toEqual([{ contentId: "a" }]);
		expect(result).toMatchObject({
			_meta: {
				"framedash.dev/continuation": {
					tool: "list_content",
					arguments: { project_id: "11111111-2222-3333-4444-555555555555", offset: 1 },
				},
			},
		});
	});
});

describe("content listing when the text output is cut", () => {
	type Handler = (args: unknown, extra: unknown) => Promise<{ content: { text: string }[] }>;
	type ResourceRead = (uri: URL, params: Record<string, string>) => unknown;

	const bigPage = Array.from({ length: 1000 }, (_, i) => ({
		contentId: `c${i}`,
		displayName: "x".repeat(200),
	}));

	function serverFor(hasMore: boolean, data = bigPage) {
		const client = mockClient();
		vi.spyOn(client, "withProject").mockReturnValue(client);
		vi.mocked(client.getEnvelope).mockResolvedValueOnce({
			success: true,
			data,
			has_more: hasMore,
		});
		return createServer(client, "0.0.0-test") as unknown as {
			_registeredTools: Record<string, { handler: Handler }>;
			_registeredResourceTemplates: Record<string, { readCallback: ResourceRead }>;
		};
	}

	function shownRows(text: string): number {
		const match = /\[truncated: showing first (\d+) rows/.exec(text);
		if (!match?.[1]) throw new Error("expected a truncated array");
		return Number(match[1]);
	}

	it("continues list_content from the entries actually shown", async () => {
		const tool = serverFor(true)._registeredTools.list_content;

		const result = await tool?.handler({ offset: 2000 }, {});
		const text = result?.content[0]?.text ?? "";

		expect(shownRows(text)).toBeLessThan(bigPage.length);
		expect(text).toContain(`offset=${2000 + shownRows(text)} `);
	});

	it("tells list_content callers to continue when the output was cut on the last page", async () => {
		const tool = serverFor(false)._registeredTools.list_content;

		const result = await tool?.handler({}, {});
		const text = result?.content[0]?.text ?? "";

		expect(text).toContain(`offset=${shownRows(text)} `);
	});

	it("marks the project-content resource partial when the output was cut", async () => {
		const template = serverFor(false)._registeredResourceTemplates["project-content"];

		const result = (await template?.readCallback(
			new URL("framedash://projects/test-project/content"),
			{ projectId: "11111111-2222-3333-4444-555555555555" },
		)) as { contents: { text: string }[] };
		const text = result.contents[0]?.text ?? "";

		const rows = JSON.parse(text);
		expect(rows.length).toBeGreaterThan(0);
		expect(rows.length).toBeLessThan(bigPage.length);
		expect(rows).toEqual(bigPage.slice(0, rows.length));
		expect(result).toMatchObject({
			_meta: { "framedash.dev/continuation": { arguments: { offset: rows.length } } },
		});
	});

	it("does not skip an oversized first item or emit a fragment", async () => {
		const template = serverFor(false, [{ contentId: "first", displayName: "x".repeat(60000) }])
			._registeredResourceTemplates["project-content"];
		const result = await template?.readCallback(
			new URL("framedash://projects/test-project/content"),
			{ projectId: "11111111-2222-3333-4444-555555555555" },
		);
		expect(result).toMatchObject({
			contents: [{ text: "[]" }],
			_meta: { "framedash.dev/continuation": { arguments: { offset: 0 } } },
		});
	});

	it("omits continuation for a complete resource", async () => {
		const template = serverFor(false, [])._registeredResourceTemplates["project-content"];
		const result = await template?.readCallback(
			new URL("framedash://projects/test-project/content"),
			{ projectId: "11111111-2222-3333-4444-555555555555" },
		);
		expect(result).toMatchObject({ contents: [{ text: "[]" }] });
		expect(result).not.toHaveProperty("_meta");
	});
});
