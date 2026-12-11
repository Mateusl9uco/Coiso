# Posmap

A live floor plan and character positions for SillyTavern roleplays.

When a chat starts, the model generates a floor plan of the scene: rooms, short
descriptions, and the doors between them. Each reply, the model reports where
`{{char}}` and `{{user}}` are, and Posmap draws it on the map.

## Features

- Auto-generated floor plan per chat, saved with the chat
- Two views: the plan of the whole location, and the interior grid of the current room
- Pan with drag, zoom with the wheel or pinch
- Compact prompt: the plan goes in as one short line each turn to keep token use low
- Settings: grid size, max rooms, accent color, auto-generate, enable/disable

## Installation

1. In SillyTavern, open **Extensions → Install extension**.
2. Paste this repository's URL and install.
3. Reload the page.

Requires SillyTavern 1.12.0 or newer.

## How it works

- `index.js`: entry point. Subscribes to chat events.
- `src/state.js`: story state (per chat) and user settings (global).
- `src/prompt.js`: builds the per-turn prompt and removes the `<pos>` tag from replies.
- `src/generate.js`: asks the model for the plan and validates the JSON.
- `src/render.js`: SVG drawing. No DOM access.
- `src/panel.js`: the floating panel, tabs, pan and zoom.
- `src/settings.js` + `settings.html`: controls in the Extensions panel.
- `style.css`: visuals.

The model is asked to end each reply with:

```
<pos>{"room":"living","char":[3,4],"user":[7,2]}</pos>
```

Posmap strips this tag before the message is shown.

## Troubleshooting

- **No panel:** check the browser console (F12). Errors are prefixed with `[posmap]`.
- **Plan never appears:** the model may not return valid JSON. Use **Regenerate**.
- **Positions don't update:** some models stop emitting the tag in long chats. Repeating the instruction in the Author's Note helps.

## Development notes

Imports from SillyTavern go through `SillyTavern.getContext()`, not relative paths
into `script.js`, so the extension survives core updates better.

## License

MIT
