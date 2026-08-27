import fs from 'fs'
import { execSync } from 'child_process'

const testDir = 'test'

if (!fs.existsSync(testDir)) {
    console.error('error: "test" directory not found.')
    process.exit(1)
}

const tests = fs.readdirSync(testDir).filter(f => f.endsWith('.test.lua'))

console.log(`Found ${tests.length} test files. Updating expected outputs...`)

tests.forEach(f => {
    const b = f.replace('.test.lua', '')
    const testPath = testDir + '/' + f
    const expectedPath = testDir + '/' + b + '.expected.lua'

    try {
        const minifiedCode = execSync('node dist/luamino.js ' + testPath).toString().trim()
        fs.writeFileSync(expectedPath, minifiedCode, 'utf8')
        console.log('  ✔ Updated: ' + b)
    } catch (err) {
        console.error('  ❌ Failed to update ' + b + ':', err.message)
    }
})

console.log('All expected test outputs successfully updated!')
