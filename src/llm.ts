import { requestUrl } from 'obsidian';

export type LlmConfig = {
	apiUrl: string;
	apiKey: string;
	model: string;
	targetLanguage: string;
};

const DEFAULT_TARGET_LANGUAGE = 'Simplified Chinese';
const MAX_ERROR_LENGTH = 300;

export class LlmError extends Error {
	status?: number;

	constructor(message: string, status?: number) {
		super(message);
		this.name = 'LlmError';
		this.status = status;
	}
}

/**
 * Accepts a base URL (https://api.openai.com/v1), a bare host
 * (https://api.openai.com), or a full chat completions endpoint and returns
 * the endpoint to POST to.
 */
export function normalizeApiUrl(rawUrl: string): string {
	let url = rawUrl.trim();
	if (!url) return '';

	if (!/^https?:\/\//i.test(url)) {
		url = `https://${url}`;
	}

	const hashIndex = url.indexOf('#');
	const hash = hashIndex >= 0 ? url.slice(hashIndex) : '';
	if (hashIndex >= 0) url = url.slice(0, hashIndex);

	const queryIndex = url.indexOf('?');
	const query = queryIndex >= 0 ? url.slice(queryIndex) : '';
	if (queryIndex >= 0) url = url.slice(0, queryIndex);

	url = url.replace(/\/+$/, '');
	if (/\/chat\/completions$/i.test(url)) {
		return `${url}${query}${hash}`;
	}

	try {
		const parsed = new URL(url);
		if (!parsed.pathname || parsed.pathname === '/') {
			return `${url}/v1/chat/completions${query}${hash}`;
		}
	} catch {
		// Fall through to appending the endpoint path.
	}

	return `${url}/chat/completions${query}${hash}`;
}

export async function translateText(
	config: LlmConfig,
	text: string
): Promise<string> {
	const url = normalizeApiUrl(config.apiUrl);
	if (!url) {
		throw new LlmError('LLM API URL is not configured.');
	}

	const model = config.model.trim();
	if (!model) {
		throw new LlmError('LLM model is not configured.');
	}

	const targetLanguage =
		config.targetLanguage.trim() || DEFAULT_TARGET_LANGUAGE;
	const headers: Record<string, string> = {
		Accept: 'application/json',
	};
	const apiKey = config.apiKey.trim();
	if (apiKey) {
		headers.Authorization = `Bearer ${apiKey}`;
	}

	const body = JSON.stringify({
		model,
		messages: [
			{
				role: 'system',
				content: buildSystemPrompt(targetLanguage),
			},
			{ role: 'user', content: text },
		],
		temperature: 0.2,
		stream: false,
	});

	let response: Awaited<ReturnType<typeof requestUrl>>;
	try {
		response = await requestUrl({
			url,
			method: 'POST',
			headers,
			contentType: 'application/json',
			body,
			throw: false,
		});
	} catch (error) {
		throw new LlmError(`LLM request failed: ${toErrorMessage(error)}`);
	}

	if (response.status < 200 || response.status >= 300) {
		throw new LlmError(
			`LLM request failed (${response.status}): ${extractErrorMessage(
				response.text
			)}`,
			response.status
		);
	}

	let data: unknown;
	try {
		data = JSON.parse(response.text);
	} catch {
		throw new LlmError('LLM returned invalid JSON.');
	}

	const content = extractContent(data);
	if (!content.trim()) {
		throw new LlmError('LLM returned an empty translation.');
	}

	return cleanTranslation(content);
}

function buildSystemPrompt(targetLanguage: string): string {
	return [
		`You are a professional translator. Translate the user's text into ${targetLanguage}.`,
		'Rules:',
		'- Return only the translated text.',
		'- Do not add explanations, labels, markdown formatting, or code fences.',
		'- Do not wrap the whole translation in quotes.',
		'- Preserve inline code, URLs, file paths, numbers, and proper nouns.',
		'- Preserve the original line breaks.',
		`- If the text is already in ${targetLanguage}, return it unchanged.`,
	].join('\n');
}

function extractContent(data: unknown): string {
	if (!isRecord(data) || !Array.isArray(data.choices)) {
		return '';
	}

	const first = data.choices[0];
	if (!isRecord(first)) {
		return '';
	}

	const message = first.message;
	if (isRecord(message)) {
		const content = message.content;
		if (typeof content === 'string') {
			return content;
		}
		if (Array.isArray(content)) {
			return content
				.map((part) =>
					isRecord(part) && typeof part.text === 'string'
						? part.text
						: ''
				)
				.join('');
		}
	}

	return typeof first.text === 'string' ? first.text : '';
}

function cleanTranslation(text: string): string {
	let output = text.trim();
	const fenced = output.match(/^```[^\n]*\n([\s\S]*?)\n?```$/);
	if (fenced) {
		output = fenced[1].trim();
	}
	return output.replace(/^Translation:\s*/i, '').trim();
}

function extractErrorMessage(body: string): string {
	const trimmed = (body ?? '').trim();
	if (!trimmed) {
		return 'empty response body';
	}

	try {
		const parsed: unknown = JSON.parse(trimmed);
		if (isRecord(parsed)) {
			const error = parsed.error;
			if (isRecord(error) && typeof error.message === 'string') {
				return truncate(error.message);
			}
			if (typeof parsed.message === 'string') {
				return truncate(parsed.message);
			}
		}
	} catch {
		// Not JSON, fall back to the raw body.
	}

	return truncate(trimmed);
}

function truncate(value: string): string {
	const trimmed = value.trim();
	if (trimmed.length <= MAX_ERROR_LENGTH) {
		return trimmed;
	}
	return `${trimmed.slice(0, MAX_ERROR_LENGTH)}...`;
}

function toErrorMessage(error: unknown): string {
	return truncate(error instanceof Error ? error.message : String(error));
}

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === 'object' && value !== null;
}
