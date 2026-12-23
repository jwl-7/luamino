import fs from 'fs'
import { execFileSync, spawnSync } from 'child_process'

const tests = fs.readdirSync('test').filter(f => f.endsWith('.test.lua'))
const hasLuajit = !spawnSync('luajit', ['-v']).error
let passed = 0
const total = tests.length

// stripped bytecode has no local names or line numbers, so minifying must not change it
function bytecode(code) {
    const res = spawnSync('luajit', ['-b', '-s', '-d', '-', '-'], { input: code })
    if (res.status !== 0) {
        throw Error(res.stderr.toString().trim())
    }
    return res.stdout
}

function check(base) {
    const file = `test/${base}.test.lua`
    const out = execFileSync('node', ['dist/luamino.js', file]).toString()
    const exp = fs.readFileSync(`test/${base}.expected.lua`, 'utf8')

    if (out.trim() !== exp.trim()) {
        return 'output differs from expected'
    }
    if (hasLuajit && !bytecode(fs.readFileSync(file)).equals(bytecode(out))) {
        return 'minified code compiles to different bytecode'
    }
    return null
}

for (const f of tests) {
    const base = f.replace('.test.lua', '')
    let problem
    try {
        problem = check(base)
    } catch (err) {
        problem = err.message
    }

    if (problem) {
        console.log(`❌ ${base}: ${problem}`)
    } else {
        console.log('✅ ' + base)
        passed++
    }
}

if (!hasLuajit) {
    console.log('⚠️ luajit not found, skipped bytecode checks')
}
console.log(`${passed === total ? '✅' : '❌'} ${passed}/${total} tests passed`)
process.exit(passed === total ? 0 : 1)
