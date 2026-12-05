/**
 * Thin fetch helpers shared by resources.ts and tools/project.ts so each
 * endpoint path is defined in exactly one place.
 *
 * The fetchProject* helpers hit project-scoped routes via
 * ApiClient.projectPath(); fetchContent hits the global /api/v1/content
 * list (one page per call, via the api-client fetchContentPage helper) -- pass a
 * projectClient-derived client to scope it via the X-Project-Id header.
 */
import {
	type ApiClient,
	type ContentPage,
	type ContentPageOpts,
	fetchContentPage,
	fetchProjectContentPage,
} from "@framedash/api-client";

export async function fetchProjectStatus(client: ApiClient): Promise<unknown> {
	return client.get(client.projectPath("status"));
}

export async function fetchProjectMaps(client: ApiClient): Promise<unknown> {
	return client.get(client.projectPath("maps"));
}

export function fetchProjectContent(client: ApiClient): Promise<ContentPage> {
	return fetchProjectContentPage(client);
}

export function fetchContent(
	apiClient: ApiClient,
	opts: ContentPageOpts = {},
): Promise<ContentPage> {
	return fetchContentPage(apiClient, opts);
}
