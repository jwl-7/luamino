-- operators on a base must stay grouped
local function bases(v, t, ...)
    local len = (-v):length()
    local x = (#t).x
    local first = (...).x
    local plain = v:clone():length()
    return len, x, first, plain, ('')[1]
end

-- regrouping changes float and int64 results
local function grouping(a, b, c)
    local kept = a + (b - c) + a * (b / c) + a * (b * c)
    local dropped = (a + b) - c + (a * b) / c
    return kept, dropped
end

-- parens limit a call or vararg to its first value
local function single(f, s, t, ...)
    table.insert(t, (s:gsub('_', ' ')))
    print((f()))
    print((f)())
    print((f'x'), (f{}))
    print((((f()))))
    local a, b = (f())
    local c = (f())
    a, b = (...)
    for k in (f()) do print(k) end
    local list = { (f()), (...) }
    local all = { f(), ... }
    if a then return (...) end
    return (s:gsub('_', ' '))
end
