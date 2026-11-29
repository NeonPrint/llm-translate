<h1 align="center">Obsidian Immersive Translate</h1>

Obsidian Immersive Translate is a Obsidian (https://obsidian.md) plugin for foreign language markdown file. It based on [Immersive Translate](https://immersivetranslate.com/).

<img src="https://github.com/user-attachments/assets/f031508a-4d44-4aca-bb0d-8d3ef570ea8e" alt="Obsidian Immersive Translate" width="480px" style="display: block;margin: 0 auto;max-width: 480px"/>

## Change Log

- **Break Change**: Version `0.0.2` is only support `Immersive Translate Lite`, [Issue 10](https://github.com/imfenghuang/obsidian-immersive-translate/issues/10), [Issue 6](https://github.com/imfenghuang/obsidian-immersive-translate/issues/6)

## Installation

### Method 1:

1. Open Settings > community plugins
2. Turn off `Safe mode`
3. Click `Browse` button to browse plugins and search for `Immersive Translate`, or open this link `obsidian://show-plugin?id=immersive-translate` in your browser
4. Click `Install` button
5. After installed, go back community plugins window, and activate the newly installed plugin below installed plugins list

### Method 2:

1. Download the [latest release](https://github.com/imfenghuang/obsidian-immersive-translate/releases)
2. Extract `obsidian-immersive-translate` folder from the zip to your vault's plugins folder `<vault>/.obsidian/plugins/` (Note: `.obsidian` folder may be hidden, you need to show it firstly)
3. Open Settings > community plugins, reload and activate the plugin below installed plugins list

## Usage

- This plugin works in `reading mode`.

## LLM Translation

The plugin can translate notes with any OpenAI-compatible chat completions API instead of the Immersive Translate SDK.

1. Open Settings > Immersive Translate > Translation Engine and choose `LLM (OpenAI-compatible)`.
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

![imt-setting](https://github.com/user-attachments/assets/96155663-5f9b-44bf-a3ce-4e3e14d10518)
