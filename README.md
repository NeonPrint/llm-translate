<h1 align="center">Obsidian LLM Translate</h1>

Obsidian LLM Translate is an [Obsidian](https://obsidian.md) plugin for translating foreign-language markdown notes. It supports the hosted [Immersive Translate](https://immersivetranslate.com/) Lite SDK and any OpenAI-compatible chat completions API.

<img src="https://github.com/user-attachments/assets/f031508a-4d44-4aca-bb0d-8d3ef570ea8e" alt="Obsidian LLM Translate" width="480px" style="display: block;margin: 0 auto;max-width: 480px"/>

## Change Log

- This fork adds an OpenAI-compatible LLM engine and makes the translation engine an explicit choice.
- **Breaking**: The plugin id changed from `immersive-translate` to `llm-translate`; re-enable the plugin after installing this fork.
- Upstream `0.0.2` only supports `Immersive Translate Lite` ([Issue 10](https://github.com/imfenghuang/obsidian-immersive-translate/issues/10), [Issue 6](https://github.com/imfenghuang/obsidian-immersive-translate/issues/6)).

## Installation

1. Download the [latest release](https://github.com/NeonPrint/llm-translate/releases).
2. Extract the `llm-translate` folder into your vault's plugins folder: `<vault>/.obsidian/plugins/`. The `.obsidian` folder may be hidden.
3. Reload Obsidian, then enable `LLM Translate` under Settings > Community plugins.

## Usage

- This plugin works in `reading mode`.

## LLM Translation

The plugin can translate notes with any OpenAI-compatible chat completions API instead of the Immersive Translate SDK.

1. Open Settings > LLM Translate > Translation Engine and choose `LLM (OpenAI-compatible)`.
2. Fill in `API URL`, `API Key` (optional for local servers), `Model`, and `Target Language`.
    - `API URL` accepts a base URL such as `https://api.openai.com/v1` or a full `/chat/completions` endpoint.
3. Relaunch Obsidian when prompted.
4. Open a note in reading mode and click the floating button. Click it again to restore the original text.

Switching engines is an explicit choice; the plugin does not fall back to Immersive Translate when the LLM request fails.

## Settings

- You can set the translation engine, the `selectors` and `excludeSelectors` options, and the LLM API URL / key / model / target language
- Engine and selector changes take effect after relaunch; LLM API settings apply immediately
- The `selectors` default is `[".markdown-reading-view *"]`
- The `excludeSelectors` default is `[".markdown-reading-view .cm-inline-code"]`

## Credits

Based on [imfenghuang/obsidian-immersive-translate](https://github.com/imfenghuang/obsidian-immersive-translate) and [Immersive Translate](https://immersivetranslate.com/).
