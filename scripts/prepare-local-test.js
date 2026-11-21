import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

export function localMigrationNames(names) {
  const versions = new Map()
  return [...names].sort().map(source => {
    const match = /^(\d{8})_([a-z0-9_]+)\.sql$/.exec(source)
    if (!match) throw new Error('Unexpected migration name. Review local-test preparation before continuing.')
    const sequence = versions.get(match[1]) || 0
    versions.set(match[1], sequence + 1)
    if (sequence > 999999) throw new Error('Too many migrations share a date.')
    return { source, target: `${match[1]}${String(sequence).padStart(6, '0')}_${match[2]}.sql` }
  })
}

export async function prepareLocalTest(directory) {
  const root = path.resolve(directory)
  const target = path.join(root, '.closure-local-test')
  const migrationSource = path.join(root, 'supabase', 'migrations')
  const names = (await readdir(migrationSource)).filter(name => name.endsWith('.sql'))
  const mapping = localMigrationNames(names)
  if (!mapping.length) throw new Error('No migrations found. Nothing was prepared.')
  const manifest = []
  const files = []
  for (const entry of mapping) {
    const contents = await readFile(path.join(migrationSource, entry.source))
    files.push({ name: path.join('supabase', 'migrations', entry.target), contents })
    manifest.push({ ...entry, sha256: createHash('sha256').update(contents).digest('hex') })
  }
  files.push({ name: path.join('supabase','config.toml'), contents: await readFile(path.join(root,'supabase','local-test-config.toml')) })
  const tests = (await readdir(path.join(root,'supabase','tests'))).filter(name => name.endsWith('.sql')).sort()
  for (const name of tests) files.push({ name: path.join('supabase','tests',name), contents: await readFile(path.join(root,'supabase','tests',name)) })
  files.push({ name: 'migration-map.json', contents: Buffer.from(JSON.stringify(manifest, null, 2) + '\n') })
  // Check everything first; never overwrite a differing existing setup or link.
  try {
    await readFile(path.join(target,'supabase','.temp','project-ref'))
    throw new Error('This test workspace is linked to a hosted project. Preparation refused.')
  } catch (error) { if (error.code !== 'ENOENT') throw error }
  for (const file of files) {
    try {
      const existing = await readFile(path.join(target,file.name))
      if (!existing.equals(file.contents)) throw new Error('An existing local-test file differs. Review it before regenerating; no existing file was overwritten.')
      file.exists = true
    } catch (error) { if (error.code !== 'ENOENT') throw error }
  }
  for (const file of files.filter(entry => !entry.exists)) {
    const destination = path.resolve(target,file.name)
    if (!destination.startsWith(target + path.sep)) throw new Error('Unexpected local-test destination.')
    await mkdir(path.dirname(destination), { recursive: true })
    await writeFile(destination,file.contents,{ flag: 'wx' })
  }
  return { directory: target, migrations: manifest.length, tests: tests.length }
}

if (process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url) {
  try {
    const result = await prepareLocalTest(fileURLToPath(new URL('../', import.meta.url)))
    console.log(`Prepared ${result.migrations} uniquely numbered migration copies and ${result.tests} SQL checks in .closure-local-test. No server, container or database was started or changed.`)
  } catch {
    console.error('Local-test preparation stopped. An existing file may differ, a hosted link may be present, or a source file may be unavailable. Review the workspace before retrying. No live database was contacted.')
    process.exitCode = 1
  }
}
