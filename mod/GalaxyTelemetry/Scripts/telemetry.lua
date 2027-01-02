-- Galaxy Telemetry: writes Saved/ModData/GalaxyTelemetry.json for telemetry.py. Reads only.
local SHIPS, STATIONS = 60, 40   -- the nearest ones; the file may have 64 KB at most

local function round(v, digits)
  if type(v) ~= "number" then return v end
  local f = 10 ^ (digits or 0)
  return math.floor(v * f + 0.5) / f
end

local function place(record, more)
  local out = { id = record.id, name = record.name, owner = record.owner,
                x = round(record.x, 3), y = round(record.y, 3), z = round(record.z, 3) }
  for k, v in pairs(more) do out[k] = v end
  return out
end

local function snapshot()
  local data = { schema = 1, game_time = game.time(), credits = game.credits() }
  local ship = game.ship_info("player")
  if ship then
    data.ship = place(ship, { class = ship.class, hull = ship.hull, shield = ship.shield, sector = ship.sector,
                              speed = round(ship.speed), docked_at = ship.docked_at })
    local dock = ship.docked_at and game.station(ship.docked_at)
    data.ship.docked_name = dock and dock.name

    local sector = game.sector(ship.sector)
    data.sector = sector and { id = sector.id, name = sector.name, owner = sector.owner }

    -- find_ships does not say who is hostile, so those are asked for on their own
    local hostile = {}
    for _, s in ipairs(game.find_ships{ near = "player", hostile = true, limit = 200 } or {}) do hostile[s.id] = true end
    local seen = game.find_ships{ near = "player", limit = 200 } or {}
    data.ships, data.ships_total = {}, 0
    for _, s in ipairs(seen) do
      if s.id ~= ship.id then
        data.ships_total = data.ships_total + 1
        if #data.ships < SHIPS then
          data.ships[#data.ships + 1] = place(s, { class = s.class, hull = s.hull, shield = s.shield,
                                                   km = round(s.km, 2), hostile = hostile[s.id] or false })
        end
      end
    end
    data.stations = {}
    for _, s in ipairs(game.stations{ sector = ship.sector, limit = STATIONS } or {}) do
      data.stations[#data.stations + 1] = place(s, { kind = s.kind })
    end
  end
  return data
end

local last_problem
local function write()
  local file, why = game.export(snapshot())
  local problem = not file and tostring(why) or nil
  if problem and problem ~= last_problem then print("Telemetry export: " .. problem) end   -- say it once, not every time
  last_problem = problem
end

game.on("start", write)
game.every(2, write)
