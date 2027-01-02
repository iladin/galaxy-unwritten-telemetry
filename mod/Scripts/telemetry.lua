-- Install in an enabled Galaxy Unwritten sandbox mod.
local function snapshot()
  local ship = game.ship_info("player")
  local data = {schema = 1, game_time = game.time(), credits = game.credits()}
  if ship then
    data.ship = ship
    data.ships = game.find_ships{sector = ship.sector, limit = 200}
    data.stations = game.stations{sector = ship.sector, limit = 100}
  end
  local file, why = game.export(data)
  if not file then print("Telemetry export: " .. tostring(why)) end
end
game.on("start", snapshot)
game.every(2, snapshot)
