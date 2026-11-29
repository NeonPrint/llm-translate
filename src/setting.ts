import {
	App,
	PluginSettingTab,
	Component,
	Setting,
	debounce,
	Notice,
} from 'obsidian';
import type ImgPlugin from './main';
import { getArrayStr } from './utils';
import type { SDKType, Settings, TranslationEngine } from './type';

export const defaultPageRule = {
	pageRule: {
		selectors: ['.markdown-reading-view *'],
		excludeSelectors: ['.markdown-reading-view .cm-inline-code'],
	},
};

export const defaultLiteSettings = {
	sdkType: 'Lite',
	isShowDisclaimer: true,
	partnerId: 'obsidian-immersive-translate',
	mountPoint: {
		selector: '#immersiveTranslate-translation-button',
		action: 'child',
	},
	disclaimerPoint: {
		selector: '#immersiveTranslate-disclaimer-wrapper',
		action: 'child',
	},
};

export const defaultTranslationSettings = {
	translationEngine: 'immersive-translate' as TranslationEngine,
};

export const defaultLlmSettings = {
	llmApiUrl: 'https://api.openai.com/v1',
	llmApiKey: '',
	llmModel: 'gpt-4o-mini',
	llmTargetLanguage: 'Simplified Chinese',
};

type CompareKey =
	| 'selectors'
	| 'excludeSelectors'
	| 'sdkType'
	| 'isShowDisclaimer'
	| 'translationEngine';

type CompareSettings = Pick<Settings, CompareKey>;

export class SettingTab extends PluginSettingTab {
	private component: Component;
	private tempSettings: CompareSettings;
	private compareKeys: CompareKey[];
	private relaunchRef: Setting | undefined;
	name: string;

	constructor(
		app: App,
		public plugin: ImgPlugin
	) {
		super(app, plugin);
		this.component = new Component();
		this.compareKeys = [
			'selectors',
			'excludeSelectors',
			'sdkType',
			'isShowDisclaimer',
			'translationEngine',
		];

		this.tempSettings = {
			selectors: this.plugin.settings.selectors,
			excludeSelectors: this.plugin.settings.excludeSelectors,
			sdkType: this.plugin.settings.sdkType,
			isShowDisclaimer: this.plugin.settings.isShowDisclaimer,
			translationEngine: this.plugin.settings.translationEngine,
		};
		this.relaunchRef = undefined;
	}

	getCompareStr(obj: Partial<CompareSettings>) {
		const {
			selectors,
			excludeSelectors,
			sdkType,
			isShowDisclaimer,
			translationEngine,
		} = obj;
		return JSON.stringify({
			selectors,
			excludeSelectors,
			sdkType,
			isShowDisclaimer,
			translationEngine,
		});
	}

	compareSetting() {
		if (
			this.getCompareStr(this.plugin.settings) !==
				this.getCompareStr(this.tempSettings) &&
			this.relaunchRef
		) {
			this.relaunchRef
				.clear()
				.setName('Relaunch required')
				.setDesc('Settings changed. Relaunch to apply.')
				.addButton((btn) => {
					btn.onClick(async () => {
						this.compareKeys.forEach((key) => {
							if (key in this.plugin.settings) {
								// @ts-expect-error
								this.plugin.settings[key] =
									this.tempSettings[key];
							}
						});
						await this.plugin.saveSettings();
						window.location.reload();
					});
					btn.setButtonText('Relaunch');
					btn.setClass('mod-cta');
				});
		} else if (this.relaunchRef) {
			this.relaunchRef.clear().setName('').setDesc('');
		}
	}

	display(): void {
		const { containerEl } = this;
		this.component.unload();
		this.component.load();
		containerEl.empty();

		const tempSettings = this.tempSettings;

		new Setting(containerEl)
			.setName('Translation Engine')
			.setDesc(
				'Immersive Translate uses the hosted SDK. LLM uses an OpenAI-compatible chat completions API. Switching engines requires a relaunch.'
			)
			.addDropdown((dropdown) => {
				dropdown.addOption(
					'immersive-translate',
					'Immersive Translate'
				);
				dropdown.addOption('llm', 'LLM (OpenAI-compatible)');
				dropdown.setValue(tempSettings.translationEngine);
				dropdown.onChange((value) => {
					tempSettings.translationEngine = value as TranslationEngine;
					this.display();
					new Notice(
						value === 'llm'
							? 'Configure the LLM settings, then relaunch Obsidian to switch engines.'
							: 'Relaunch Obsidian to switch translation engines.'
					);
				});
			});

		this.renderSelectors(containerEl);
		this.renderExcludeSelectors(containerEl);

		if (tempSettings.translationEngine === 'llm') {
			this.renderLlmSettings(containerEl);
		} else {
			this.renderImmersiveTranslateSettings(containerEl);
		}

		this.relaunchRef = new Setting(containerEl);
		this.compareSetting();
	}

	hide(): void {
		this.component.unload();
	}

	private renderSelectors(containerEl: HTMLElement): void {
		const selectorsDefault = defaultPageRule.pageRule.selectors;
		const selectorsValue = getArrayStr(this.tempSettings.selectors);
		const debounceChangeSelectorsFn = debounce((value: string) => {
			try {
				const temp = JSON.parse(value);
				if (!Array.isArray(temp)) {
					return;
				}
				const selectors = temp.filter(
					(item): item is string => typeof item === 'string'
				);
				if (!selectors.includes(selectorsDefault[0])) {
					selectors.unshift(selectorsDefault[0]);
				}
				this.tempSettings.selectors = selectors;
				this.compareSetting();
			} catch (e) {
				// empty
			}
		});

		new Setting(containerEl)
			.setName('Selectors')
			.setDesc(`Array, default: ${getArrayStr(selectorsDefault)}`)
			.addTextArea((text) =>
				text
					.setValue(selectorsValue)
					.onChange(debounceChangeSelectorsFn)
			);
	}

	private renderExcludeSelectors(containerEl: HTMLElement): void {
		const excludeSelectorsDefault =
			defaultPageRule.pageRule.excludeSelectors;
		const excludeSelectorsValue = getArrayStr(
			this.tempSettings.excludeSelectors
		);
		const debounceChangeExcludeSelectorsFn = debounce((value: string) => {
			try {
				const temp = JSON.parse(value);
				if (!Array.isArray(temp)) {
					return;
				}
				const selectors = temp.filter(
					(item): item is string => typeof item === 'string'
				);
				if (!selectors.includes(excludeSelectorsDefault[0])) {
					selectors.unshift(excludeSelectorsDefault[0]);
				}
				this.tempSettings.excludeSelectors = selectors;
				this.compareSetting();
			} catch (e) {
				// empty
			}
		});

		new Setting(containerEl)
			.setName('ExcludeSelectors')
			.setDesc(`Array, default: ${getArrayStr(excludeSelectorsDefault)}`)
			.addTextArea((text) =>
				text
					.setValue(excludeSelectorsValue)
					.onChange(debounceChangeExcludeSelectorsFn)
			);
	}

	private renderImmersiveTranslateSettings(containerEl: HTMLElement): void {
		containerEl.createEl('h3', { text: 'Immersive Translate' });

		new Setting(containerEl)
			.setName('SDK Type')
			.setDesc('SDK Type')
			.addDropdown((dropdown) => {
				dropdown.addOption('Lite', 'Lite');
				// dropdown.addOption('Full', 'Full');
				dropdown.setValue(this.tempSettings.sdkType);
				dropdown.onChange((value) => {
					this.tempSettings.sdkType = value as SDKType;
					this.compareSetting();
				});
			});

		new Setting(containerEl)
			.setName('Is Show Disclaimer')
			.setDesc('Show Disclaimer')
			.addToggle((toggle) => {
				toggle.setValue(this.tempSettings.isShowDisclaimer);
				toggle.onChange((value) => {
					this.tempSettings.isShowDisclaimer = value;
					this.compareSetting();
				});
			});
	}

	private renderLlmSettings(containerEl: HTMLElement): void {
		containerEl.createEl('h3', {
			text: 'LLM (OpenAI-compatible)',
		});

		const save = debounce(
			() => {
				void this.plugin.saveSettings();
			},
			400,
			true
		);

		new Setting(containerEl)
			.setName('API URL')
			.setDesc(
				'Base URL or full chat completions endpoint, e.g. https://api.openai.com/v1 or https://api.openai.com/v1/chat/completions.'
			)
			.addText((text) => {
				text.setPlaceholder('https://api.openai.com/v1')
					.setValue(this.plugin.settings.llmApiUrl)
					.onChange((value) => {
						this.plugin.settings.llmApiUrl = value;
						save();
					});
			});

		new Setting(containerEl)
			.setName('API Key')
			.setDesc(
				"Stored in this plugin's data.json. Leave empty for local servers without authentication."
			)
			.addText((text) => {
				text.inputEl.type = 'password';
				text.inputEl.autocomplete = 'off';
				text.setPlaceholder('sk-...')
					.setValue(this.plugin.settings.llmApiKey)
					.onChange((value) => {
						this.plugin.settings.llmApiKey = value;
						save();
					});
			});

		new Setting(containerEl)
			.setName('Model')
			.setDesc('Model name, e.g. gpt-4o-mini, deepseek-chat, qwen-plus.')
			.addText((text) => {
				text.setPlaceholder('gpt-4o-mini')
					.setValue(this.plugin.settings.llmModel)
					.onChange((value) => {
						this.plugin.settings.llmModel = value;
						save();
					});
			});

		new Setting(containerEl)
			.setName('Target Language')
			.setDesc(
				'Language name used in the prompt, e.g. Simplified Chinese, English, Japanese.'
			)
			.addText((text) => {
				text.setPlaceholder('Simplified Chinese')
					.setValue(this.plugin.settings.llmTargetLanguage)
					.onChange((value) => {
						this.plugin.settings.llmTargetLanguage = value;
						save();
					});
			});
	}
}
