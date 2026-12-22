--[[
    ARABICCA Loader v1.0
    This is the file you give to users.
    It validates their license key, then downloads and runs the latest ARABICCA lua.

    SETUP: Change DASHBOARD_URL and API_KEY below to match your server.
]]

-- ============================================
-- CONFIGURE THESE
-- ============================================
local DASHBOARD_URL = "https://arabicca-dashboard.onrender.com"  -- Your dashboard URL (no trailing slash)
local API_KEY       = "YOUR_API_KEY_HERE"                        -- Same API_KEY from your Render env vars

-- ============================================
-- DO NOT EDIT BELOW
-- ============================================

local StoredKey = nil
local LoaderVersion = "1.0"

-- Get the user's Macho auth identifier
local function GetMachoAuth()
    -- MachoGetAuthKey() returns the unique auth key for this Macho user
    -- If your Macho build uses a different function, change this
    if MachoGetAuthKey then
        return MachoGetAuthKey()
    elseif MachoGetHWID then
        return MachoGetHWID()
    else
        return "unknown"
    end
end

local function Notify(title, msg)
    if MachoMenuNotification then
        MachoMenuNotification(title, msg)
    end
end

local function HttpPost(url, headers, body, callback)
    -- Macho's HTTP: PerformHttpRequest is available in FiveM context
    -- We inject a small snippet to make the HTTP call from a trusted resource
    local injectRes = nil
    if GetResourceState("monitor") == "started" then
        injectRes = "monitor"
    elseif GetResourceState("FiveGuard") == "started" then
        injectRes = "FiveGuard"
    end

    if not injectRes then
        -- Fallback: try raw injection
        injectRes = "any"
    end

    -- Build the HTTP request inside the resource context
    local bodyEscaped = body:gsub("\\", "\\\\"):gsub('"', '\\"'):gsub("\n", "\\n")
    local headersStr = "{"
    for k, v in pairs(headers) do
        headersStr = headersStr .. string.format('["%s"] = "%s",', k, v)
    end
    headersStr = headersStr .. "}"

    local code = string.format([[
        PerformHttpRequest("%s", function(status, responseText, responseHeaders)
            if status == 200 then
                local data = json.decode(responseText)
                if data and data.success and data.lua then
                    -- Load and execute the lua
                    local fn, err = load(data.lua)
                    if fn then
                        fn()
                    end
                elseif data and data.error then
                    -- Show error via Macho notification
                    if MachoMenuNotification then
                        MachoMenuNotification("ARABICCA", data.error)
                    end
                end
            else
                if MachoMenuNotification then
                    MachoMenuNotification("ARABICCA", "Connection failed (HTTP " .. tostring(status) .. ")")
                end
            end
        end, "POST", "%s", %s)
    ]], url, bodyEscaped, headersStr)

    if MachoInjectResource then
        MachoInjectResource(injectRes, code)
    end
end

-- Main entry
local function StartLoader()
    local machoAuth = GetMachoAuth()

    if not StoredKey then
        -- Prompt for license key
        Notify("ARABICCA", "Enter your license key")

        if MachoMenuInputbox then
            -- Create a simple input section
            local section = nil
            if MachoMenuText then
                section = MachoMenuText(nil, "ARABICCA License")
            end

            MachoMenuInputbox(section or nil, "License Key", "ARAB-XXXX-XXXX-XXXX-XXXX", function(key)
                if key and key ~= "" then
                    StoredKey = key
                    Notify("ARABICCA", "Validating key...")

                    -- Validate and load
                    local body = string.format('{"license_key":"%s","macho_auth":"%s"}', StoredKey, machoAuth)
                    HttpPost(
                        DASHBOARD_URL .. "/api/validate",
                        { ["Content-Type"] = "application/json", ["X-Api-Key"] = API_KEY },
                        body
                    )
                end
            end)
        end
    else
        -- Already have a key, validate and auto-load
        Notify("ARABICCA", "Loading...")
        local body = string.format('{"license_key":"%s","macho_auth":"%s"}', StoredKey, machoAuth)
        HttpPost(
            DASHBOARD_URL .. "/api/validate",
            { ["Content-Type"] = "application/json", ["X-Api-Key"] = API_KEY },
            body
        )
    end
end

-- Auto-start
StartLoader()
