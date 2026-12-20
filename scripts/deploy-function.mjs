// Builds the deployable zip for the Neon Function in server/function/.
//
// The Function runtime does not install dependencies, so the zip bundles
// index.mjs plus the production deps it imports (@neon/realtime/server and
// its two dependencies) from the repo root node_modules.
//
// Usage:
//   npm run deploy:fn:build
// Then deploy server/function/function.zip.b64 with the Neon MCP
// deploy_function tool (slug "api", runtime "nodejs24", zip = file contents)
// and the environment variables documented in server/README.md.
import { readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs'
import { dirname, join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const outDir = join(root, 'server/function')

function collectFiles() {
  const files = []
  const add = (src, arc) => files.push({ src, arc })

  add(join(outDir, 'index.mjs'), 'index.mjs')
  add(join(outDir, 'package.json'), 'package.json')

  const addPackageJs = (pkgDir, arcPrefix) => {
    add(join(pkgDir, 'package.json'), `${arcPrefix}/package.json`)
    for (const entry of readdirSync(pkgDir, { withFileTypes: true })) {
      if (entry.isDirectory() && entry.name !== 'node_modules') {
        addPackageJs(join(pkgDir, entry.name), `${arcPrefix}/${entry.name}`)
      } else if (entry.isFile() && entry.name.endsWith('.js')) {
        add(join(pkgDir, entry.name), `${arcPrefix}/${entry.name}`)
      }
    }
  }

  const realtimeDir = join(root, 'node_modules/@neon/realtime')
  add(join(realtimeDir, 'package.json'), 'node_modules/@neon/realtime/package.json')
  const distDir = join(realtimeDir, 'dist')
  const walk = (dir) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const full = join(dir, entry.name)
      if (entry.isDirectory()) walk(full)
      else if (entry.isFile() && entry.name.endsWith('.js')) {
        add(
          full,
          'node_modules/@neon/realtime/dist/' +
            relative(distDir, full).replaceAll('\\', '/'),
        )
      }
    }
  }
  walk(distDir)

  addPackageJs(join(root, 'node_modules/base64-js'), 'node_modules/base64-js')
  addPackageJs(join(root, 'node_modules/postgres-array'), 'node_modules/postgres-array')

  return files
}

const CRC_TABLE = (() => {
  const table = new Uint32Array(256)
  for (let n = 0; n < 256; n += 1) {
    let c = n
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
    table[n] = c >>> 0
  }
  return table
})()

function crc32(bytes) {
  let crc = 0xffffffff
  for (const byte of bytes) crc = CRC_TABLE[(crc ^ byte) & 0xff] ^ (crc >>> 8)
  return (crc ^ 0xffffffff) >>> 0
}

function u16(value) {
  return Uint8Array.of(value & 0xff, (value >>> 8) & 0xff)
}

function u32(value) {
  return Uint8Array.of(
    value & 0xff,
    (value >>> 8) & 0xff,
    (value >>> 16) & 0xff,
    (value >>> 24) & 0xff,
  )
}

function concat(parts) {
  const total = parts.reduce((sum, part) => sum + part.length, 0)
  const out = new Uint8Array(total)
  let offset = 0
  for (const part of parts) {
    out.set(part, offset)
    offset += part.length
  }
  return out
}

function buildZip(files) {
  const encoder = new TextEncoder()
  const parts = []
  const central = []
  let offset = 0

  for (const file of files) {
    const data = readFileSync(file.src)
    const bytes = new Uint8Array(data.buffer, data.byteOffset, data.byteLength)
    const name = encoder.encode(file.arc)
    const crc = crc32(bytes)

    // Local file header (30 bytes), STORE method (no compression).
    const local = concat([
      u32(0x04034b50),
      u16(20),
      u16(0),
      u16(0),
      u16(0),
      u16(0),
      u32(crc),
      u32(bytes.length),
      u32(bytes.length),
      u16(name.length),
      u16(0),
      name,
    ])
    parts.push(local, bytes)

    // Central directory header (46 bytes).
    central.push(
      concat([
        u32(0x02014b50),
        u16(20),
        u16(20),
        u16(0),
        u16(0),
        u16(0),
        u16(0),
        u32(crc),
        u32(bytes.length),
        u32(bytes.length),
        u16(name.length),
        u16(0),
        u16(0),
        u16(0),
        u16(0),
        u32(0),
        u32(offset),
        name,
      ]),
    )
    offset += local.length + bytes.length
  }

  const centralBytes = concat(central)
  const end = concat([
    u32(0x06054b50),
    u16(0),
    u16(0),
    u16(files.length),
    u16(files.length),
    u32(centralBytes.length),
    u32(offset),
    u16(0),
  ])
  return concat([...parts, centralBytes, end])
}

const files = collectFiles()
for (const file of files) {
  if (!statSync(file.src).isFile()) throw new Error(`Missing bundle input: ${file.src}`)
}
const zip = buildZip(files)
const zipPath = join(outDir, 'function.zip')
const b64Path = join(outDir, 'function.zip.b64')
writeFileSync(zipPath, zip)
writeFileSync(b64Path, Buffer.from(zip).toString('base64'))

console.log(`Bundled ${files.length} files into ${zip.length} bytes`)
console.log(`Zip:      ${zipPath}`)
console.log(`Base64:   ${b64Path}`)
console.log('')
console.log('Deploy with Neon MCP deploy_function: slug "api", runtime "nodejs24",')
console.log('zip = contents of function.zip.b64, environment = JSON of the secrets')
console.log('listed in server/README.md. Verify afterwards with GET /health.')
