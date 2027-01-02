# Galaxy Unwritten telemetry

[**Fly the demo**](https://iladin.github.io/galaxy-unwritten-telemetry/) in your browser, and see a replay of a real raid.

[![A scope view of raiders closing in on a ship, with shield, armor and hull readings](docs/preview.png)](https://iladin.github.io/galaxy-unwritten-telemetry/)

Live ship data from Galaxy Unwritten for dashboards, Stream Decks, lighting and other apps on the same PC.

A small program runs beside the game and serves its data. It gets that data in one of two ways: from a mod that
writes the game's own data file, or through the AI companion link. It never gives orders, and only programs on
this PC can reach it.

Needs Python 3.9 or newer, nothing else. The mod needs game version 1.1.3; the companion link was made with 1.0.8.

## Use it with the mod

1. [Download](https://github.com/iladin/galaxy-unwritten-telemetry/archive/refs/heads/main.zip) and unzip this project.
2. Copy the folder `mod\GalaxyTelemetry` into `GalaxyUnwritten\Mods` in the game's folder, and turn the mod on
   on the main menu's Mods page.
3. Double-click `start-telemetry-mod.bat` and keep its window open.
4. Open http://127.0.0.1:8642/ for the dashboard, or http://127.0.0.1:8642/studio for Cockpit Studio, where
   **Connect local telemetry** shows the live game.

The mod writes every two seconds of game time. While the game is paused the data stops, and the page says so.

## Use it with a companion

This way also gives armor, missiles, cargo and missions, which mods cannot read.

1. Download and unzip the project as above.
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
  Through the companion link `speed_ms` is worked out from the change in position, so it is approximate. `ship` is null
  without a ship. With the mod, `armor`, `missiles` and `cargo` are null.
- `sector`: `name`, `owner`
- `ships`, `hostiles`, `stations`: what is in the sector, with `distance` in km. The companion link
  lists about 20 ships at most and the mod the nearest 60; `ships_total` is the count (up to 200 with the mod).
- `credits`, `game_time`, and `missions` (always empty with the mod)

Events have a `name`: `shield_hit`, `armor_hit`, `hull_hit`, `ship_lost`, `ship_boarded`, `ship_changed`, `docked`,
`undocked`, `sector_entered`, `hostiles_near`, `hostiles_gone`, `credits_changed`. Several hits within one reading come
as one event. `docked` relies on the game's English text, so it stays false in other languages.

## Options

`start-telemetry.bat --port 8643 --interval 0.5 --name RADIO`

`--interval` is the seconds between readings (0.25 at least), `--name` the companion to use, and `--tool` the path of
`gu_modder.exe` if the game is not in Steam's usual folder. With the mod, `--stale-after` is how many seconds old the
data may be (10), and `--export-file <path>` names the file if it is not in the usual folder: the **Data file** button
on the game's Mods page shows where it is.

## Tests

`python -m unittest discover -s tests` needs no game. `python tests/live/play_check.py` plays the mod in the real game,
in the mod kit's own test session, and follows the data as far as Studio.

## The website

The page is in `docs`. The flyable demo (`fly.js`) is a toy of our own, not footage of the game. The replay is a recording made with `telemetry.py` in the game's test mode.

A fan project, not affiliated with the makers of Galaxy Unwritten.

## Releasing

Describe the new version at the top of [CHANGELOG.md](CHANGELOG.md), raise the number in `mod/GalaxyTelemetry/mod.json` and push to `main`.
[The release workflow](.github/workflows/release.yml) then adds the tag, the notes and the ZIP. A push without a new number releases nothing.

## License

[MIT](LICENSE). Galaxy Unwritten itself belongs to its makers and is not covered.
