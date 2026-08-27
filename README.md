<img width="312" alt="Untitled" src="https://github.com/user-attachments/assets/9d3c1f36-36d9-4cb3-9dfd-bef05cac2bcf" />

# 🐉 luamino
TS LUA minifier

## 🎭 Features
- Minified output
- Removes comments and whitespace
- Renames local variables to short names (light obfuscation)
- Preserves global variables (does not rename)
- Preserves operator precedence (minimal parentheses)
- Supports Lua/LuaJIT syntax (parses in LuaJIT mode)

## 📜 Example

#### 🧩 Before
```lua
-- Calculate average with validation
local function calculateAverage(numbers)
    local sum = 0
    local count = 0

    for i, value in ipairs(numbers) do
        if type(value) == 'number' then
            sum = sum + value
            count = count + 1
        end
    end

    if count == 0 then
        return nil
    end

    return sum / count
end

local scores = { 85, 92, 78, 'invalid', 88 }
local avg = calculateAverage(scores)
print("Average: " .. avg)
```

#### 🧹 After
```lua
local function a(b)local c=0;local d=0;for e,f in ipairs(b)do if type(f)=='number'then c=c+f;d=d+1 end end;if d==0 then return nil end;return c/d end;local g={85,92,78,'invalid',88}local h=a(g)print("Average: "..h)
```

## 📦 Install
```bash
npm install -g https://github.com/jwl-7/luamino.git
```

## 🚀 JS
```js
import { minify } from 'luamino'
const minified = minify('local x = 10')
```

## 🖥️ CLI
```bash
luamino script.lua            # Defaults to LuaJIT
luamino script.lua -l 5.2     # Custom Lua version
luamino -c "local x = 10"
echo 'local x=10' | luamino
```

## 🛠️ Built With
- [luaparse](https://oxyc.github.io/luaparse/)

## 💡 Credits
- [LuaMinify](https://github.com/stravant/LuaMinify)
- [luamin](https://github.com/mathiasbynens/luamin)
- [LuaXen](https://github.com/bytexenon/LuaXen/)
