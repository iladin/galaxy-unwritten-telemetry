# Galaxy Unwritten telemetry

[**See it in action**](https://iladin.github.io/galaxy-unwritten-telemetry/) with a replay of a real raid.

[![A scope view of raiders closing in on a ship, with shield, armor and hull readings](docs/preview.png)](https://iladin.github.io/galaxy-unwritten-telemetry/)

Live ship data from Galaxy Unwritten for dashboards, Stream Decks, lighting and other apps on the same PC.

It runs beside the game rather than in the Mods folder, because the game's mods cannot write files or use the
network. It reads the game through the AI companion link that ships with it. It never gives orders, and only
programs on this PC can reach it.

Needs Python 3.9 or newer, nothing else. Made and tested with game version 1.0.8.

## Use it

1. [Download](https://github.com/iladin/galaxy-unwritten-telemetry/archive/refs/heads/main.zip) and unzip this project.
2. In the game, open the menu pages (P), choose **AI companions**, type the name `TELEMETRY` under Companion and
   press **Take on board**. You don't need to copy the invitation or entrust any ships.
3. Double-click `start-telemetry.bat` and keep its window open.
4. Open http://127.0.0.1:8642/ for the dashboard.

Close the window to stop. If it is killed instead, the game keeps the companion marked as connected: press
**Disconnect** on its card on the AI companions page.

## For other apps

| Address | What it gives |
|---|---|
| `/telemetry` | the latest reading, as JSON |
| `/stream` | server-sent events: `telemetry` for each reading (about one a second), `event` when something changes |

`connected` is false, and `status` says why, when there is no game to read. Otherwise `game` holds:

- `ship`: `name`, `class`, `cargo`, `docked`, `doing`, `position_km`, and `hull`, `armor`, `shield` and `missiles` in percent.
  `speed_ms` is worked out from the change in position, so it is approximate. `ship` is null without a ship.
- `sector`: `name`, `owner`
- `ships`, `hostiles`, `stations`: what is in the sector, with `distance` in km. The game lists about 20 ships at most;
  `ships_total` is the full count.
- `credits`, `missions`, `game_time`

Events have a `name`: `shield_hit`, `armor_hit`, `hull_hit`, `ship_lost`, `ship_boarded`, `ship_changed`, `docked`,
`undocked`, `sector_entered`, `hostiles_near`, `hostiles_gone`, `credits_changed`. Several hits within one reading come
as one event. `docked` relies on the game's English text, so it stays false in other languages.

## Options

`start-telemetry.bat --port 8643 --interval 0.5 --name RADIO`

`--interval` is the seconds between readings (0.25 at least), `--name` the companion to use, and `--tool` the path of
`gu_modder.exe` if the game is not in Steam's usual folder.

## The website

The page is in `docs`. Its replay is a recording made with `telemetry.py` in the game's test mode.

A fan project, not affiliated with the makers of Galaxy Unwritten.

## License

[MIT](LICENSE). Galaxy Unwritten itself belongs to its makers and is not covered.
