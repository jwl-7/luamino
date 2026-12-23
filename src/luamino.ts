#!/usr/bin/env node

// ===============
//     luamino
// ===============

import * as luaparse from 'luaparse'
import * as fs from 'fs'

interface ASTNode {
    type: string
    [key: string]: any
}

interface AST extends ASTNode {
    body: ASTNode[]
    globals: Array<{ name: string }>
}

interface ExpressionOptions {
    precedence?: number
    direction?: 'left' | 'right'
    parent?: string | null
    preserveIdentifiers?: boolean
}

// ID generation: digits -> letters -> underscore
const ID_PARTS = [
    '0', '1', '2', '3', '4', '5', '6', '7', '8', '9',
    'a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i', 'j', 'k', 'l', 'm', 'n', 'o', 'p',
    'q', 'r', 's', 't', 'u', 'v', 'w', 'x', 'y', 'z',
    'A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J', 'K', 'L', 'M', 'N', 'O', 'P',
    'Q', 'R', 'S', 'T', 'U', 'V', 'W', 'X', 'Y', 'Z', '_'
]

// reserved keywords
const KEYWORDS: Record<string, 1> = {
    'and': 1,
    'break': 1,
    'do': 1,
    'else': 1,
    'elseif': 1,
    'end': 1,
    'false': 1,
    'for': 1,
    'function': 1,
    'goto': 1,
    'if': 1,
    'in': 1,
    'local': 1,
    'nil': 1,
    'not': 1,
    'or': 1,
    'repeat': 1,
    'return': 1,
    'then': 1,
    'true': 1,
    'until': 1,
    'while': 1
}

// reserved globals
const PRESERVED_GLOBALS = [
    '_G',
    '_VERSION',
    'math',
    'string',
    'table',
    'print',
    'pairs',
    'ipairs',
    'type',
    'tostring',
    'tonumber',
    'require',
    'getmetatable',
    'setmetatable',
    'error',
    'assert',
    'select',
    'next',
    'rawget',
    'rawset',
    'rawequal',
    'unpack',
    'load',
    'loadfile',
    'dofile',
    'io',
    'os',
    'debug',
    'coroutine',
    'package',
    'bit',
    'ffi',
    'jit'
]

// operator precedence
const PRECEDENCE: Record<string, number> = {
    'or': 1,
    'and': 2,
    '<': 3,
    '>': 3,
    '<=': 3,
    '>=': 3,
    '~=': 3,
    '==': 3,
    '..': 5,
    '+': 6,
    '-': 6,
    '*': 7,
    '/': 7,
    '%': 7,
    'unarynot': 8,
    'unary#': 8,
    'unary-': 8,
    '^': 10
}

// regex helpers
const REGEX_ALPHA_UNDERSCORE = /[a-zA-Z_]/
const REGEX_ALPHANUM_UNDERSCORE = /[a-zA-Z0-9_]/
const REGEX_DIGITS = /[0-9]/

// global state tracking
let currentIdentifier: string = '9'
let identifierMap: Record<string, string> = {}
let identifiersInUse: string[] = []

// utility functions
function each<T>(array: T[], fn: (item: T, needsComma: boolean) => void): void {
    const max = array.length - 1
    for (const [index, item] of array.entries()) {
        fn(item, index < max)
    }
}

function indexOf(array: string[], value: string): number {
    let index = -1
    let length = array.length
    while (++index < length) {
        if (array[index] === value) {
            return index
        }
    }
    return -1
}

function hasOwnProperty(obj: object, prop: string): boolean {
    return Object.prototype.hasOwnProperty.call(obj, prop)
}

function extend(destination: Record<string, any>, source: Record<string, any> | null): Record<string, any> {
    if (source) {
        for (const key in source) {
            if (hasOwnProperty(source, key)) {
                destination[key] = source[key]
            }
        }
    }
    return destination
}

function generateZeroes(length: number): string {
    let zero = '0'
    let result = ''
    if (length < 1) {
        return result
    }
    if (length === 1) {
        return zero
    }
    while (length) {
        if (length & 1) {
            result += zero
        }
        if (length >>= 1) {
            zero += zero
        }
    }
    return result
}

function isKeyword(id: string): boolean {
    return !!KEYWORDS[id]
}

function generateIdentifier(originalName: string): string {
    if (originalName === 'self') {
        return originalName
    }

    if (hasOwnProperty(identifierMap, originalName)) {
        return identifierMap[originalName]!
    }

    let length: number = currentIdentifier.length
    let position: number = length - 1
    let character: string
    let index: number

    while (position >= 0) {
        character = currentIdentifier.charAt(position)
        index = indexOf(ID_PARTS, character)

        if (index !== ID_PARTS.length - 1) {
            currentIdentifier =
                currentIdentifier.substring(0, position) +
                ID_PARTS[index + 1] +
                generateZeroes(length - (position + 1))

            if (
                isKeyword(currentIdentifier) ||
                indexOf(identifiersInUse, currentIdentifier) > -1
            ) {
                return generateIdentifier(originalName)
            }

            identifierMap[originalName] = currentIdentifier
            return currentIdentifier
        }

        --position
    }

    currentIdentifier = 'a' + generateZeroes(length)

    if (indexOf(identifiersInUse, currentIdentifier) > -1) {
        return generateIdentifier(originalName)
    }

    identifierMap[originalName] = currentIdentifier
    return currentIdentifier
}

function joinStatements(a: string, b: string, separator?: string): string {
    if (!a) return b
    if (!b) return a

    if (arguments.length >= 3) {
        return a + separator + b
    }

    let lastCharA = a.slice(-1)
    let firstCharB = b.charAt(0)

    if ((lastCharA === '+' || lastCharA === '-') && (firstCharB === '+' || firstCharB === '-')) {
        return a + ' ' + b
    }
    if (REGEX_ALPHA_UNDERSCORE.test(lastCharA)) {
        if (REGEX_ALPHANUM_UNDERSCORE.test(firstCharB)) {
            return a + ' ' + b
        } else {
            return a + b
        }
    }
    if (REGEX_DIGITS.test(lastCharA)) {
        if (
            firstCharB === '(' ||
            !(firstCharB === '.' ||
                REGEX_ALPHA_UNDERSCORE.test(firstCharB))
        ) {
            return a + b
        } else {
            return a + ' ' + b
        }
    }
    if (lastCharA === firstCharB && lastCharA === '-') {
        return a + ' ' + b
    }
    let secondLastCharA = a.slice(-2, -1)
    if (lastCharA === '.' && secondLastCharA !== '.' && REGEX_ALPHANUM_UNDERSCORE.test(firstCharB)) {
        return a + ' ' + b
    }
    return a + b
}

function formatBase(base: ASTNode): string {
    let result = ''
    let type = base.type
    // only names, indexing and calls can be followed by `.`, `:`, `[` or `(` without parens
    let needsParens = !(
        type === 'Identifier' ||
        type === 'MemberExpression' ||
        type === 'IndexExpression' ||
        type === 'CallExpression' ||
        type === 'TableCallExpression' ||
        type === 'StringCallExpression'
    )

    if (needsParens) {
        result += '('
    }
    result += formatExpression(base)
    if (needsParens) {
        result += ')'
    }
    return result
}

// luaparse discards parens, so match them up from the tokens: returns 'start:end' of what each pair wraps
function findParens(code: string): Set<string> {
    const { StringLiteral, Keyword, Identifier, EOF } = (luaparse as any).tokenTypes
    const wrapped = new Set<string>()
    const open: Array<{ start: number, isGroup: boolean }> = []
    const lexer = (luaparse as any).parse({ wait: true })
    lexer.write(code)

    let previous: any = null
    let token = lexer.lex()
    while (token.type !== EOF) {
        let next = lexer.lex()
        if (token.type !== StringLiteral && token.value === '(') {
            // after a name, string, closing bracket or `function` it's a call or parameter list
            const isGroup = !previous || !(
                previous.type === Identifier ||
                previous.type === StringLiteral ||
                (previous.type === Keyword && previous.value === 'function') ||
                previous.value === ')' || previous.value === ']' || previous.value === '}'
            )
            open.push({ start: next.range[0], isGroup })
        } else if (token.type !== StringLiteral && token.value === ')') {
            const match = open.pop()
            if (match?.isGroup) {
                wrapped.add(match.start + ':' + previous.range[1])
            }
        }
        previous = token
        token = next
    }
    return wrapped
}

function parse(code: string): AST {
    const wrapped = findParens(code)
    return luaparse.parse(code, {
        ranges: true,
        onCreateNode: function (node: any) {
            node.inParens = wrapped.has(node.range[0] + ':' + node.range[1])
        }
    }) as unknown as AST
}

// parens limit a call or `...` to one value, which only matters for the last item in a list
function formatListItem(expression: ASTNode, isLast: boolean): string {
    let result = formatExpression(expression) as unknown as string
    let isMultiValue = (
        expression.type === 'CallExpression' ||
        expression.type === 'TableCallExpression' ||
        expression.type === 'StringCallExpression' ||
        expression.type === 'VarargLiteral'
    )
    return isLast && isMultiValue && expression.inParens
        ? '(' + result + ')'
        : result
}

function formatExpression(expression: ASTNode, options?: ExpressionOptions): ExpressionOptions {
    let opts: ExpressionOptions = extend({
        'precedence': 0,
        'preserveIdentifiers': false
    }, options || null) as ExpressionOptions

    let result = ''
    let currentPrecedence: number
    let associativity: string
    let operator: string

    let expressionType = expression.type

    if (expressionType === 'Identifier') {
        result = expression.isLocal && !opts.preserveIdentifiers
            ? generateIdentifier(expression.name)
            : expression.name
    } else if (
        expressionType === 'StringLiteral' ||
        expressionType === 'NumericLiteral' ||
        expressionType === 'BooleanLiteral' ||
        expressionType === 'NilLiteral' ||
        expressionType === 'VarargLiteral'
    ) {
        result = expression.raw
    } else if (
        expressionType === 'LogicalExpression' ||
        expressionType === 'BinaryExpression'
    ) {
        operator = expression.operator
        currentPrecedence = PRECEDENCE[operator]!
        associativity = 'left'

        result = formatExpression(expression.left, {
            'precedence': currentPrecedence,
            'direction': 'left',
            'parent': operator
        }) as unknown as string
        result = joinStatements(result, operator)
        result = joinStatements(result, formatExpression(expression.right, {
            'precedence': currentPrecedence,
            'direction': 'right',
            'parent': operator
        }) as unknown as string)

        if (operator === '^' || operator === '..') {
            associativity = 'right'
        }

        if (
            currentPrecedence < opts.precedence! ||
            (
                currentPrecedence === opts.precedence &&
                associativity !== opts.direction
            )
        ) {
            result = '(' + result + ')'
        }
    } else if (expressionType === 'UnaryExpression') {
        operator = expression.operator
        currentPrecedence = PRECEDENCE['unary' + operator]!

        result = joinStatements(
            operator,
            formatExpression(expression.argument, {
                'precedence': currentPrecedence
            }) as unknown as string
        )

        if (
            currentPrecedence < opts.precedence! &&
            !(
                (opts.parent === '^') &&
                opts.direction === 'right'
            )
        ) {
            result = '(' + result + ')'
        }
    } else if (expressionType === 'CallExpression') {
        result = formatBase(expression.base) + '('
        each(expression.arguments as ASTNode[], function (argument, needsComma) {
            result += formatListItem(argument, !needsComma)
            if (needsComma) {
                result += ','
            }
        })
        result += ')'
    } else if (expressionType === 'TableCallExpression') {
        result = formatBase(expression.base) +
            (formatExpression(expression.arguments) as unknown as string)
    } else if (expressionType === 'StringCallExpression') {
        result = formatBase(expression.base) +
            (formatExpression(expression.argument) as unknown as string)
    } else if (expressionType === 'IndexExpression') {
        result = formatBase(expression.base) + '[' +
            formatExpression(expression.index) + ']'
    } else if (expressionType === 'MemberExpression') {
        result = formatBase(expression.base) + expression.indexer +
            formatExpression(expression.identifier, {
                'preserveIdentifiers': true,
                'precedence': 0
            })
    } else if (expressionType === 'FunctionDeclaration') {
        result = 'function('
        if (expression.parameters.length) {
            each(expression.parameters as ASTNode[], function (parameter, needsComma) {
                result += parameter.name
                    ? generateIdentifier(parameter.name)
                    : parameter.value
                if (needsComma) {
                    result += ','
                }
            })
        }
        result += ')'
        result = joinStatements(result, formatStatementList(expression.body))
        result = joinStatements(result, 'end')
    } else if (expressionType === 'TableConstructorExpression') {
        result = '{'
        each(expression.fields as ASTNode[], function (field, needsComma) {
            if (field.type === 'TableKey') {
                result += '[' + formatExpression(field.key) + ']=' +
                    formatExpression(field.value)
            } else if (field.type === 'TableValue') {
                result += formatListItem(field.value, !needsComma)
            } else {
                result += formatExpression(field.key, {
                    'preserveIdentifiers': true,
                    'precedence': 0
                }) + '=' + formatExpression(field.value)
            }
            if (needsComma) {
                result += ','
            }
        })
        result += '}'
    } else {
        throw TypeError('Unknown expression type: `' + expressionType + '`')
    }

    return result as unknown as ExpressionOptions
}

function formatStatementList(body: ASTNode[]): string {
    let result = ''
    each(body, function (statement) {
        result = joinStatements(result, formatStatement(statement), ';')
    })
    return result
}

function formatStatement(statement: ASTNode): string {
    let result = ''
    let statementType = statement.type

    if (statementType === 'AssignmentStatement') {
        each(statement.variables as ASTNode[], function (variable, needsComma) {
            result += formatExpression(variable)
            if (needsComma) {
                result += ','
            }
        })
        result += '='
        each(statement.init as ASTNode[], function (init, needsComma) {
            result += formatListItem(init, !needsComma && statement.init.length < statement.variables.length)
            if (needsComma) {
                result += ','
            }
        })
    } else if (statementType === 'LocalStatement') {
        result = 'local '
        each(statement.variables as ASTNode[], function (variable, needsComma) {
            result += generateIdentifier(variable.name)
            if (needsComma) {
                result += ','
            }
        })
        if (statement.init.length) {
            result += '='
            each(statement.init as ASTNode[], function (init, needsComma) {
                result += formatListItem(init, !needsComma && statement.init.length < statement.variables.length)
                if (needsComma) {
                    result += ','
                }
            })
        }
    } else if (statementType === 'CallStatement') {
        result = formatExpression(statement.expression) as unknown as string
    } else if (statementType === 'IfStatement') {
        result = joinStatements(
            'if',
            formatExpression(statement.clauses[0].condition) as unknown as string
        )
        result = joinStatements(result, 'then')
        result = joinStatements(
            result,
            formatStatementList(statement.clauses[0].body)
        )
        each(statement.clauses.slice(1) as ASTNode[], function (clause) {
            if (clause.condition) {
                result = joinStatements(result, 'elseif')
                result = joinStatements(result, formatExpression(clause.condition) as unknown as string)
                result = joinStatements(result, 'then')
            } else {
                result = joinStatements(result, 'else')
            }
            result = joinStatements(result, formatStatementList(clause.body))
        })
        result = joinStatements(result, 'end')
    } else if (statementType === 'WhileStatement') {
        result = joinStatements('while', formatExpression(statement.condition) as unknown as string)
        result = joinStatements(result, 'do')
        result = joinStatements(result, formatStatementList(statement.body))
        result = joinStatements(result, 'end')
    } else if (statementType === 'DoStatement') {
        result = joinStatements('do', formatStatementList(statement.body))
        result = joinStatements(result, 'end')
    } else if (statementType === 'ReturnStatement') {
        result = 'return'
        each(statement.arguments as ASTNode[], function (argument, needsComma) {
            result = joinStatements(result, formatListItem(argument, !needsComma))
            if (needsComma) {
                result += ','
            }
        })
    } else if (statementType === 'BreakStatement') {
        result = 'break'
    } else if (statementType === 'RepeatStatement') {
        result = joinStatements('repeat', formatStatementList(statement.body))
        result = joinStatements(result, 'until')
        result = joinStatements(result, formatExpression(statement.condition) as unknown as string)
    } else if (statementType === 'FunctionDeclaration') {
        result = (statement.isLocal ? 'local ' : '') + 'function '
        result += formatExpression(statement.identifier)
        result += '('
        if (statement.parameters.length) {
            each(statement.parameters as ASTNode[], function (parameter, needsComma) {
                result += parameter.name
                    ? generateIdentifier(parameter.name)
                    : parameter.value
                if (needsComma) {
                    result += ','
                }
            })
        }
        result += ')'
        result = joinStatements(result, formatStatementList(statement.body))
        result = joinStatements(result, 'end')
    } else if (statementType === 'ForGenericStatement') {
        result = 'for '
        each(statement.variables as ASTNode[], function (variable, needsComma) {
            result += generateIdentifier(variable.name)
            if (needsComma) {
                result += ','
            }
        })
        result += ' in'
        each(statement.iterators as ASTNode[], function (iterator, needsComma) {
            result = joinStatements(result, formatListItem(iterator, !needsComma))
            if (needsComma) {
                result += ','
            }
        })
        result = joinStatements(result, 'do')
        result = joinStatements(result, formatStatementList(statement.body))
        result = joinStatements(result, 'end')
    } else if (statementType === 'ForNumericStatement') {
        result = 'for ' + generateIdentifier(statement.variable.name) + '='
        result += formatExpression(statement.start) + ',' +
            formatExpression(statement.end)
        if (statement.step) {
            result += ',' + formatExpression(statement.step)
        }
        result = joinStatements(result, 'do')
        result = joinStatements(result, formatStatementList(statement.body))
        result = joinStatements(result, 'end')
    } else if (statementType === 'LabelStatement') {
        result = '::' + generateIdentifier(statement.label.name) + '::'
    } else if (statementType === 'GotoStatement') {
        result = 'goto ' + generateIdentifier(statement.label.name)
    } else {
        throw TypeError('Unknown statement type: `' + statementType + '`')
    }

    return result
}

function minify(argument: string | AST): string {
    let ast = typeof argument === 'string'
        ? parse(argument)
        : argument

    identifierMap = {}
    identifiersInUse = []
    currentIdentifier = '9'

    for (const g of PRESERVED_GLOBALS) {
        if (indexOf(identifiersInUse, g) === -1) {
            identifiersInUse.push(g)
            identifierMap[g] = g
        }
    }

    if (ast.globals) {
        each(ast.globals, function (object) {
            let name = object.name
            if (!identifierMap[name]) {
                identifierMap[name] = name
            }
            if (indexOf(identifiersInUse, name) === -1) {
                identifiersInUse.push(name)
            }
        })
    } else {
        throw Error('Missing required AST property: `globals`')
    }

    return formatStatementList(ast.body)
}

// CLI
const args = process.argv.slice(2)

if (args.includes('-h') || args.includes('--help')) {
    console.log(`
luamino - lua minifier

usage:
  luamino <file.lua> [options]
  cat file.lua | luamino [options]
  luamino -c "<code>" [options]

options:
  -h, --help            show this help
  -c <code string>      minify code from argument instead of file
  -l, --lua-version     set lua version ('5.1', '5.2', '5.3', 'LuaJIT') [default: LuaJIT]
`)
    process.exit(0)
}

// check lua version
let luaVersion = 'LuaJIT'
const lIdx = args.indexOf('-l') !== -1 ? args.indexOf('-l') : args.indexOf('--lua-version')
if (lIdx !== -1) {
    const verArg = args[lIdx + 1]
    if (verArg) {
        luaVersion = verArg
    }
}

// luaparse options
; (luaparse as any).defaultOptions.comments = false
; (luaparse as any).defaultOptions.scope = true
; (luaparse as any).defaultOptions.luaVersion = luaVersion
; (luaparse as any).defaultOptions.extendedIdentifiers = true

let code: string = ''

if (args.includes('-c')) {
    let idx = args.indexOf('-c')
    let codeArg = args[idx + 1]
    if (!codeArg) {
        console.error('error: -c requires a code argument')
        process.exit(1)
    }
    code = codeArg
} else {
    let filePath = args.find(arg => !arg.startsWith('-'))
    if (lIdx !== -1 && args[lIdx + 1] === filePath) {
        filePath = args.find((arg, i) => !arg.startsWith('-') && i !== lIdx + 1)
    }

    if (filePath) {
        code = fs.readFileSync(filePath, 'utf8')
    } else if (!process.stdin.isTTY) {
        code = fs.readFileSync(0, 'utf8')
    } else {
        console.error('error: no input provided. use -h for help.')
        process.exit(1)
    }
}

try {
    process.stdout.write(minify(code))
} catch (err) {
    console.error('minification error:', (err as Error).message)
    process.exit(1)
}

export { minify }
