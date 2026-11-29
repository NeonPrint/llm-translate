import { Plugin } from 'obsidian';
import { clearStorage, restoreTranslate } from './utils';
import type { ImtConfig, PageRule, Settings } from './type';
import {
	SettingTab,
	defaultPageRule,
	defaultLiteSettings,
	defaultTranslationSettings,
	defaultLlmSettings,
} from './setting';
import { LlmTranslator } from './translator';

declare global {
	interface Window {
		immersiveTranslateConfig?: ImtConfig;
		initImmersiveTranslate?: (config: ImtConfig) => void;
		destroyImmersiveTranslate?: () => void;
	}
}

const SDK_URL =
	'https://download.immersivetranslate.com/immersive-translate-sdk-latest.js';

const SDK_LITE_URL =
	'https://download.immersivetranslate.com/immersive-translate-sdk-lite-latest.js';

const NON_PAGE_RULE_KEYS = new Set([
	'disclaimerPoint',
	'mountPoint',
	'partnerId',
	'isShowDisclaimer',
	'sdkType',
	'translationEngine',
	'llmApiUrl',
	'llmApiKey',
	'llmModel',
	'llmTargetLanguage',
]);

export default class ImtPlugin extends Plugin {
	settings: Settings;
	settingTab: SettingTab;
	$el: HTMLElement | null = null;
	translator: LlmTranslator | null = null;

	mouseDown: ((e: MouseEvent) => void) | null = null;
	mouseMove: ((e: MouseEvent) => void) | null = null;
	mouseUp: ((e: MouseEvent) => void) | null = null;

	async onload() {
		// load settings
		await this.loadSettings();

		// setting
		this.settingTab = new SettingTab(this.app, this);
		this.addSettingTab(this.settingTab);

		if (this.settings.translationEngine === 'llm') {
			this.setupLlmMode();
			return;
		}

		this.setupImmersiveTranslate();
	}

	async onunload() {
		this.translator?.dispose();
		this.translator = null;

		const isLlm = this.settings?.translationEngine === 'llm';

		if (!isLlm) {
			const imtPopup = document.querySelector(
				'#immersive-translate-popup'
			);
			const html = document.querySelector('html');
			const state = html?.getAttribute?.('imt-state');
			state === 'dual' && restoreTranslate();

			const imtScript = document.querySelector('.imt-script');
			const styleList = [
				...document.querySelectorAll(
					'[data-id*="immersive-translate"]'
				),
			];
			const removeList: Element[] = [];
			[imtPopup, imtScript, styleList]
				.filter((v) => !!v)
				.forEach((v) =>
					Array.isArray(v)
						? v.forEach((s) => s && removeList.push(s))
						: v && removeList.push(v)
				);
			removeList.forEach((v) => v?.remove?.());

			document
				.querySelectorAll(`[data-immersive-translate-walked]`)
				?.forEach((v) =>
					v.removeAttribute('data-immersive-translate-walked')
				);

			html?.removeAttribute('imt-state');
			html?.removeAttribute('imt-trans-position');
		}

		if (this.$el) {
			if (this.mouseDown) {
				this.$el.removeEventListener('mousedown', this.mouseDown);
			}
			if (this.mouseMove) {
				document.removeEventListener('mousemove', this.mouseMove);
			}
			if (this.mouseUp) {
				document.removeEventListener('mouseup', this.mouseUp);
			}
			this.$el.remove();
			this.$el = null;

			if (!isLlm) {
				window?.destroyImmersiveTranslate?.();
			}
		}

		if (!isLlm) {
			await clearStorage();
		}
	}

	async loadSettings() {
		this.settings = Object.assign(
			{},
			JSON.parse(JSON.stringify(defaultPageRule.pageRule)),
			JSON.parse(JSON.stringify(defaultLiteSettings)),
			JSON.parse(JSON.stringify(defaultTranslationSettings)),
			JSON.parse(JSON.stringify(defaultLlmSettings)),
			await this.loadData()
		);
	}

	async saveSettings() {
		await this.saveData(this.settings);
	}

	private setupImmersiveTranslate() {
		if (window.immersiveTranslateConfig) {
			return;
		}

		const pageRule = JSON.parse(JSON.stringify(this.settings)) as Record<
			string,
			unknown
		>;
		NON_PAGE_RULE_KEYS.forEach((key) => delete pageRule[key]);

		window.immersiveTranslateConfig = {
			partnerId: this.settings.partnerId,
			disclaimerPoint: this.settings.disclaimerPoint,
			mountPoint: this.settings.mountPoint,
			pageRule: pageRule as unknown as PageRule,
		};

		const isLite = this.settings.sdkType === 'Lite';
		const sdkUrl = isLite ? SDK_LITE_URL : SDK_URL;

		const script = document.createElement('script');
		script.classList.add('imt-script');
		script.async = true;
		script.src = sdkUrl;
		script.onload = () => {
			setTimeout(() => {
				if (isLite) {
					this.createFloatingWrapper(this.settings.isShowDisclaimer);
					return;
				}

				const shadowRoot = document.querySelector(
					'#immersive-translate-popup'
				)?.shadowRoot;
				// hide closeBtn
				if (shadowRoot) {
					const closeBtn = shadowRoot.querySelector(
						'.imt-fb-container>div'
					) as HTMLElement;
					if (closeBtn) {
						closeBtn.style.display = 'none';
					}
				}
			}, 1000);
		};

		document.body.append(script);
	}

	private setupLlmMode() {
		const wrapper = this.createFloatingWrapper(false);
		if (!wrapper) {
			return;
		}
		wrapper.classList.add('llm-translate-wrapper');

		const mount = wrapper.querySelector<HTMLElement>(
			'#immersiveTranslate-translation-button'
		);
		if (!mount) {
			return;
		}
		mount.classList.add('llm-translate-mount');

		const button = document.createElement('button');
		button.type = 'button';
		mount.append(button);

		this.translator = new LlmTranslator(this, button);

		button.addEventListener('click', () => {
			if (wrapper.dataset.dragged === '1') {
				wrapper.dataset.dragged = '';
				return;
			}
			void this.translator?.toggle();
		});

		this.registerEvent(
			this.app.workspace.on('active-leaf-change', () => {
				this.translator?.handleViewChange();
			})
		);
	}

	private createFloatingWrapper(showDisclaimer: boolean): HTMLElement | null {
		let wrapper = document.querySelector<HTMLElement>(
			'#immersiveTranslate-translation-button-wrapper'
		);

		if (!wrapper) {
			wrapper = document.createElement('div');
			wrapper.id = 'immersiveTranslate-translation-button-wrapper';

			const mount = document.createElement('div');
			mount.id = 'immersiveTranslate-translation-button';
			wrapper.append(mount);

			const disclaimer = document.createElement('div');
			disclaimer.id = 'immersiveTranslate-disclaimer-wrapper';
			wrapper.append(disclaimer);

			document.body.append(wrapper);
			this.enableDrag(wrapper);
		}

		const disclaimer = wrapper.querySelector<HTMLElement>(
			'#immersiveTranslate-disclaimer-wrapper'
		);
		if (disclaimer) {
			disclaimer.style.display = showDisclaimer ? 'block' : 'none';
		}

		if (!this.$el) {
			this.$el = wrapper;
		}

		return wrapper;
	}

	private enableDrag(wrapper: HTMLElement) {
		let offsetX = 0,
			offsetY = 0,
			isDragging = false,
			offsetWidth = 0,
			offsetHeight = 0,
			startX = 0,
			startY = 0;

		const clamp = (value: number, max: number) =>
			value < 0 ? 0 : value > max ? max : value;

		const mouseDownHandler = (e: MouseEvent) => {
			isDragging = true;
			wrapper.dataset.dragged = '';
			const rect = wrapper.getBoundingClientRect();
			offsetX = e.clientX - rect.left;
			offsetY = e.clientY - rect.top;
			offsetWidth = rect.width;
			offsetHeight = rect.height;
			startX = e.clientX;
			startY = e.clientY;
			document.addEventListener('mousemove', mouseMoveHandler);
			document.addEventListener('mouseup', mouseUpHandler);
		};

		const mouseMoveHandler = (e: MouseEvent) => {
			if (!isDragging) return;

			if (
				Math.abs(e.clientX - startX) > 4 ||
				Math.abs(e.clientY - startY) > 4
			) {
				wrapper.dataset.dragged = '1';
			}

			wrapper.style.left = `${clamp(
				e.clientX - offsetX,
				window.innerWidth - offsetWidth
			)}px`;
			wrapper.style.top = `${clamp(
				e.clientY - offsetY,
				window.innerHeight - offsetHeight
			)}px`;
			wrapper.style.right = 'unset';
			wrapper.style.bottom = 'unset';
			wrapper.style.position = 'fixed';
		};

		const mouseUpHandler = () => {
			isDragging = false;
			document.removeEventListener('mousemove', mouseMoveHandler);
			document.removeEventListener('mouseup', mouseUpHandler);
		};

		wrapper.addEventListener('mousedown', mouseDownHandler);

		// save event handlers
		this.mouseDown = mouseDownHandler;
		this.mouseMove = mouseMoveHandler;
		this.mouseUp = mouseUpHandler;
	}
}
