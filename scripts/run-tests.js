import fs from 'fs'
import { execSync } from 'child_process'

const tests = fs.readdirSync('test').filter(f => f.endsWith('.test.lua'))
let passed = 0
const total = tests.length

tests.forEach(f => {
    const base = f.replace('.test.lua', '')
    const out = execSync(`node dist/luamino.js test/${f}`).toString().trim()
    const exp = fs.readFileSync(`test/${base}.expected.lua`, 'utf8').trim()

    if (out === exp) {
        console.log('✅ ' + base)
        passed++
    } else {
        console.log('❌ ' + base)
        process.exit(1)
    }
})

console.log(`✅ ${passed}/${total} tests passed`)
