import { MarkdownView, Notice, setIcon } from 'obsidian';
import type ImtPlugin from './main';
import { LlmError, translateText } from './llm';
import type { LlmConfig } from './llm';

type TranslatorState = 'idle' | 'translating' | 'translated' | 'error';

type Block = {
	element: HTMLElement;
	text: string;
};

const BLOCK_SELECTOR =
	'p, h1, h2, h3, h4, h5, h6, li, td, th, figcaption, dt, dd, summary, .inline-title';

const SKIP_ANCESTOR_SELECTOR = [
	'pre',
	'script',
	'style',
	'svg',
	'math',
	'mjx-container',
	'.katex',
	'.katex-display',
	'.internal-embed',
	'.file-embed',
	'.metadata-container',
	'.llm-translate-translation',
].join(', ');

const SKIP_INLINE_TAGS = new Set([
	'PRE',
	'SCRIPT',
	'STYLE',
	'SVG',
	'MATH',
	'MJX-CONTAINER',
	'IFRAME',
	'VIDEO',
	'AUDIO',
	'CANVAS',
	'IMG',
	'INPUT',
	'TEXTAREA',
	'SELECT',
	'BUTTON',
	'KBD',
	'SAMP',
]);

const SKIP_INLINE_CLASSES = [
	'katex',
	'katex-display',
	'math',
	'internal-embed',
	'file-embed',
	'metadata-container',
	'tag',
];

const INSERT_INSIDE_TAGS = new Set([
	'LI',
	'TD',
	'TH',
	'FIGCAPTION',
	'DT',
	'DD',
	'SUMMARY',
]);

const CONCURRENCY = 4;
const MAX_CACHE_ENTRIES = 1000;
const NOTICE_TIMEOUT = 8000;

export class LlmTranslator {
	private state: TranslatorState = 'idle';
	private generation = 0;
	private progress = { done: 0, total: 0 };
	private failedCount = 0;
	private firstError: string | undefined;
	private cache = new Map<string, string>();
	private pending = new Map<string, Promise<string>>();

	constructor(
		private plugin: ImtPlugin,
		private button: HTMLButtonElement
	) {
		this.button.classList.add('llm-translate-button');
		this.updateButton();
	}

	async toggle(): Promise<void> {
		if (this.state === 'idle') {
			await this.translateActiveView();
			return;
		}
		this.restore();
	}

	handleViewChange(): void {
		if (this.state !== 'idle') {
			this.restore();
		}
	}

	dispose(): void {
		this.restore();
		this.button.remove();
	}

	restore(): void {
		this.cancel();
		this.removeTranslations();
		this.setState('idle');
	}

	private async translateActiveView(): Promise<void> {
		const view =
			this.plugin.app.workspace.getActiveViewOfType(MarkdownView);
		if (!view || view.getMode() !== 'preview') {
			new Notice('LLM translation: open a note in reading view first.');
			return;
		}

		const root =
			view.previewMode?.containerEl ??
			view.containerEl.querySelector<HTMLElement>(
				'.markdown-reading-view'
			);
		if (!root) {
			new Notice('LLM translation: reading view is not available.');
			return;
		}

		const settings = this.plugin.settings;
		const config: LlmConfig = {
			apiUrl: settings.llmApiUrl,
			apiKey: settings.llmApiKey,
			model: settings.llmModel,
			targetLanguage: settings.llmTargetLanguage,
		};

		if (!config.apiUrl.trim() || !config.model.trim()) {
			new Notice(
				'LLM translation: set API URL and Model in the plugin settings first.'
			);
			return;
		}

		this.cancel();
		this.removeTranslations(root);

		const blocks = this.collectBlocks(root);
		if (blocks.length === 0) {
			new Notice(
				'LLM translation: no translatable text found in this note.'
			);
			this.setState('idle');
			return;
		}

		const generation = ++this.generation;
		this.failedCount = 0;
		this.firstError = undefined;
		this.progress = { done: 0, total: blocks.length };
		this.setState('translating');

		let nextIndex = 0;
		let completed = 0;
		let succeeded = 0;
		let stopped = false;
		let consecutiveFailures = 0;

		const worker = async (): Promise<void> => {
			while (!stopped && generation === this.generation) {
				const index = nextIndex++;
				if (index >= blocks.length) {
					return;
				}

				const block = blocks[index];
				const cacheKey = this.cacheKey(config, block.text);
				let translation: string | undefined = this.cache.get(cacheKey);

				if (translation === undefined) {
					try {
						translation = await this.getTranslation(
							config,
							cacheKey,
							block.text
						);
					} catch (error) {
						if (generation !== this.generation) {
							return;
						}
						this.failedCount += 1;
						consecutiveFailures += 1;
						if (!this.firstError) {
							this.firstError = toErrorMessage(error);
						}
						if (isFatalError(error) || consecutiveFailures >= 3) {
							stopped = true;
						}
						completed += 1;
						this.progress = {
							done: completed,
							total: blocks.length,
						};
						this.updateButton();
						continue;
					}
				}

				consecutiveFailures = 0;

				if (generation !== this.generation) {
					return;
				}

				if (block.element.isConnected) {
					const trimmed = translation.trim();
					if (trimmed && trimmed !== block.text.trim()) {
						insertTranslation(block.element, trimmed);
					}
					succeeded += 1;
				}

				completed += 1;
				this.progress = {
					done: completed,
					total: blocks.length,
				};
				this.updateButton();
			}
		};

		const workerCount = Math.min(CONCURRENCY, blocks.length);
		await Promise.all(Array.from({ length: workerCount }, () => worker()));

		if (generation !== this.generation) {
			return;
		}

		if (succeeded === 0) {
			if (this.failedCount > 0) {
				this.setState('error');
				new Notice(
					`LLM translation failed. ${this.firstError ?? ''}`.trim(),
					NOTICE_TIMEOUT
				);
			} else {
				this.setState('idle');
				new Notice(
					'LLM translation: the note is already in the target language.'
				);
			}
			return;
		}

		this.setState('translated');
		if (this.failedCount > 0) {
			new Notice(
				`LLM translation finished with ${
					this.failedCount
				} failed block(s). ${this.firstError ?? ''}`.trim(),
				NOTICE_TIMEOUT
			);
		}
	}

	private collectBlocks(root: HTMLElement): Block[] {
		const settings = this.plugin.settings;
		const includeSelectors = Array.isArray(settings.selectors)
			? settings.selectors.filter(Boolean)
			: [];
		const excludeSelectors = Array.isArray(settings.excludeSelectors)
			? settings.excludeSelectors.filter(Boolean)
			: [];
		const elements = Array.from(
			root.querySelectorAll<HTMLElement>(BLOCK_SELECTOR)
		);

		const blocks: Block[] = [];
		for (const element of elements) {
			if (element.closest('.llm-translate-translation')) {
				continue;
			}
			if (element.closest(SKIP_ANCESTOR_SELECTOR)) {
				continue;
			}
			if (!isIncluded(element, includeSelectors)) {
				continue;
			}
			if (isExcluded(element, excludeSelectors)) {
				continue;
			}

			const text = extractOwnText(element);
			if (!text || !/\p{L}/u.test(text)) {
				continue;
			}

			blocks.push({ element, text });
		}

		return blocks;
	}

	private getTranslation(
		config: LlmConfig,
		cacheKey: string,
		text: string
	): Promise<string> {
		const cached = this.cache.get(cacheKey);
		if (cached !== undefined) {
			return Promise.resolve(cached);
		}

		const pending = this.pending.get(cacheKey);
		if (pending) {
			return pending;
		}

		const promise = translateText(config, text)
			.then((result) => {
				this.cache.set(cacheKey, result);
				this.pending.delete(cacheKey);
				if (this.cache.size > MAX_CACHE_ENTRIES) {
					const oldest = this.cache.keys().next().value;
					if (oldest !== undefined) {
						this.cache.delete(oldest);
					}
				}
				return result;
			})
			.catch((error) => {
				this.pending.delete(cacheKey);
				throw error;
			});

		this.pending.set(cacheKey, promise);
		return promise;
	}

	private cacheKey(config: LlmConfig, text: string): string {
		return [
			config.apiUrl.trim(),
			config.model.trim(),
			config.targetLanguage.trim(),
			text,
		].join('\u0000');
	}

	private cancel(): void {
		this.generation += 1;
	}

	private removeTranslations(root: ParentNode = document): void {
		root.querySelectorAll('.llm-translate-translation').forEach((element) =>
			element.remove()
		);
	}

	private setState(state: TranslatorState): void {
		this.state = state;
		if (state !== 'translating') {
			this.progress = { done: 0, total: 0 };
		}
		this.updateButton();
	}

	private updateButton(): void {
		if (this.state === 'translating') {
			setIcon(this.button, 'loader-2');
		} else if (this.state === 'translated') {
			setIcon(this.button, 'rotate-ccw');
		} else if (this.state === 'error') {
			setIcon(this.button, 'alert-circle');
		} else {
			setIcon(this.button, 'languages');
		}

		this.button.classList.toggle(
			'is-loading',
			this.state === 'translating'
		);
		this.button.dataset.state = this.state;

		const title = this.getButtonTitle();
		this.button.title = title;
		this.button.setAttribute('aria-label', title);
	}

	private getButtonTitle(): string {
		if (this.state === 'translating') {
			const { done, total } = this.progress;
			return total > 0
				? `Translating ${done}/${total} (click to cancel)`
				: 'Translating (click to cancel)';
		}
		if (this.state === 'translated') {
			return 'Restore original';
		}
		if (this.state === 'error') {
			return 'Translation failed (click to restore)';
		}
		return 'Translate current note with LLM';
	}
}

function isIncluded(element: Element, selectors: string[]): boolean {
	if (selectors.length === 0) {
		return true;
	}
	try {
		return element.closest(selectors.join(',')) !== null;
	} catch {
		return true;
	}
}

function isExcluded(element: Element, selectors: string[]): boolean {
	if (selectors.length === 0) {
		return false;
	}
	try {
		return element.closest(selectors.join(',')) !== null;
	} catch {
		return false;
	}
}

function extractOwnText(root: HTMLElement): string {
	const parts: string[] = [];

	const visit = (node: Node): void => {
		if (node.nodeType === Node.TEXT_NODE) {
			parts.push(node.textContent ?? '');
			return;
		}
		if (!(node instanceof HTMLElement)) {
			return;
		}

		if (node !== root) {
			if (node.matches(BLOCK_SELECTOR)) {
				return;
			}
			if (node.classList.contains('llm-translate-translation')) {
				return;
			}
			if (SKIP_INLINE_TAGS.has(node.tagName)) {
				return;
			}
			if (
				SKIP_INLINE_CLASSES.some((className) =>
					node.classList.contains(className)
				)
			) {
				return;
			}
		}

		if (node.tagName === 'BR') {
			parts.push('\n');
			return;
		}

		for (const child of Array.from(node.childNodes)) {
			visit(child);
		}
	};

	for (const child of Array.from(root.childNodes)) {
		visit(child);
	}

	return parts
		.join('')
		.replace(/[ \t\f\v]+/g, ' ')
		.replace(/ *\n */g, '\n')
		.replace(/\n{3,}/g, '\n\n')
		.trim();
}

function insertTranslation(block: HTMLElement, text: string): void {
	const translation = document.createElement('div');
	translation.className = 'llm-translate-translation';
	translation.setAttribute('dir', 'auto');
	translation.textContent = text;

	if (INSERT_INSIDE_TAGS.has(block.tagName)) {
		const nestedList = block.querySelector(':scope > ul, :scope > ol');
		if (nestedList) {
			block.insertBefore(translation, nestedList);
		} else {
			block.append(translation);
		}
		return;
	}

	block.insertAdjacentElement('afterend', translation);
}

function toErrorMessage(error: unknown): string {
	const message = error instanceof Error ? error.message : String(error);
	return message.length > 300 ? `${message.slice(0, 300)}...` : message;
}

function isFatalError(error: unknown): boolean {
	return (
		error instanceof LlmError &&
		typeof error.status === 'number' &&
		[400, 401, 403, 404, 429].includes(error.status)
	);
}
