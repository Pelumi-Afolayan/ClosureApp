import { localMigrationNames, prepareLocalTest } from '../scripts/prepare-local-test.js'
import { createHash } from 'node:crypto'
import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, writeFile, rm, readFile, mkdir, readdir } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { loadEnv } from 'vite'
import { assertLocalTestConfiguration } from '../scripts/local-test-configuration.js'
const publicKey = 'sb_publishable_fixture_only'
async function fixture(t) {
  const directory = await mkdtemp(path.join(tmpdir(), 'closure-local-test-'))
  t.after(() => rm(directory, { recursive: true, force: true }))
  return directory
}
function token(role) { return `fixture.${Buffer.from(JSON.stringify({ role })).toString('base64url')}.fixture` }

test('local-test mode refuses a missing dedicated file even if normal environment looks local', async t => {
  const directory = await fixture(t)
  assert.throws(() => assertLocalTestConfiguration(directory, { VITE_SUPABASE_URL: 'http://127.0.0.1:54321', VITE_SUPABASE_PUBLISHABLE_KEY: publicKey }), /has not been configured/)
})

test('local-test mode accepts only exact loopback API endpoints and public key types', async t => {
  const directory = await fixture(t); await writeFile(path.join(directory, '.env.community-test.local'), '')
  for (const host of ['localhost', '127.0.0.1']) for (const key of [publicKey, token('anon')]) {
    assert.doesNotThrow(() => assertLocalTestConfiguration(directory, { VITE_SUPABASE_URL: `http://${host}:54321`, VITE_SUPABASE_PUBLISHABLE_KEY: key }))
  }
  for (const url of [undefined, 'https://fixture.supabase.co', 'http://localhost:54322', 'http://127.0.0.1:54321/rest/v1', 'http://localhost.example.invalid:54321', 'https://localhost:54321', 'http://user:secret@localhost:54321', 'http://localhost:54321?token=fixture', 'http://localhost:54321/#fixture']) {
    assert.throws(() => assertLocalTestConfiguration(directory, { VITE_SUPABASE_URL: url, VITE_SUPABASE_PUBLISHABLE_KEY: publicKey }), /address was refused/)
  }
  for (const key of [undefined, '', 'sb_secret_sensitive-fixture', token('service_role'), 'malformed.jwt.value', 'your-publishable-key']) {
    assert.throws(() => assertLocalTestConfiguration(directory, { VITE_SUPABASE_URL: 'http://127.0.0.1:54321', VITE_SUPABASE_PUBLISHABLE_KEY: key }), error => /not allowed/.test(error.message) && !error.message.includes(key || 'sensitive-fixture'))
  }
})

test('actual Vite mode loading isolates local test values and catches inherited hosted overrides', async t => {
  const directory = await fixture(t)
  const names = ['VITE_SUPABASE_URL','VITE_SUPABASE_PUBLISHABLE_KEY']
  const saved = names.map(name => process.env[name])
  t.after(() => names.forEach((name,index) => { if (saved[index] === undefined) delete process.env[name]; else process.env[name] = saved[index] }))
  names.forEach(name => delete process.env[name])
  const normal = 'VITE_SUPABASE_URL=https://fixture.supabase.co\nVITE_SUPABASE_PUBLISHABLE_KEY=sb_publishable_hosted_fixture\n'
  await writeFile(path.join(directory,'.env.local'),normal)
  await writeFile(path.join(directory,'.env.community-test.local'),`VITE_SUPABASE_URL=http://127.0.0.1:54321\nVITE_SUPABASE_PUBLISHABLE_KEY=${publicKey}\n`)
  assert.doesNotThrow(() => assertLocalTestConfiguration(directory,loadEnv('community-test',directory,'VITE_')))
  assert.equal(loadEnv('production',directory,'VITE_').VITE_SUPABASE_URL,'https://fixture.supabase.co')
  process.env.VITE_SUPABASE_URL='https://inherited-fixture.supabase.co'
  assert.throws(() => assertLocalTestConfiguration(directory,loadEnv('community-test',directory,'VITE_')), /address was refused/)
  assert.equal(await readFile(path.join(directory,'.env.local'),'utf8'),normal,'existing environment is never rewritten')
})


test('local migration versions are unique and deterministic without renaming historical source files', async () => {
  const names = (await readdir(new URL('../supabase/migrations/', import.meta.url))).filter(name => name.endsWith('.sql'))
  const mapped = localMigrationNames(names)
  assert.equal(new Set(mapped.map(entry => entry.target.slice(0,14))).size, names.length)
  assert.deepEqual(mapped.map(entry => entry.source), [...names].sort())
  assert.deepEqual(localMigrationNames([...names].reverse()), mapped)
  assert.equal(mapped.find(entry => entry.source === '20261115_account_deletion.sql').target, '20261115000000_account_deletion.sql')
  assert.equal(mapped.find(entry => entry.source === '20261115_celebration_preferences.sql').target, '20261115000001_celebration_preferences.sql')
  assert.throws(() => localMigrationNames(['unexpected.sql']), /Unexpected migration/)
})

async function preparedSource(t) {
  const directory = await fixture(t)
  for (const folder of ['migrations','tests']) {
    await mkdir(path.join(directory,'supabase',folder),{recursive:true})
    for (const name of await readdir(new URL(`../supabase/${folder}/`,import.meta.url))) {
      if (name.endsWith('.sql')) await writeFile(path.join(directory,'supabase',folder,name),await readFile(new URL(`../supabase/${folder}/${name}`,import.meta.url)))
    }
  }
  await writeFile(path.join(directory,'supabase','local-test-config.toml'),await readFile(new URL('../supabase/local-test-config.toml',import.meta.url)))
  return directory
}

test('preparation copies every SQL file byte-for-byte, preserves originals and is repeatable without Docker', async t => {
  const directory = await preparedSource(t)
  const result = await prepareLocalTest(directory)
  assert.equal(result.migrations,12)
  const before = await readFile(path.join(result.directory,'migration-map.json'),'utf8')
  for (const entry of JSON.parse(before)) {
    const original = await readFile(path.join(directory,'supabase','migrations',entry.source))
    const copy = await readFile(path.join(result.directory,'supabase','migrations',entry.target))
    assert.deepEqual(copy,original)
    assert.equal(entry.sha256,createHash('sha256').update(original).digest('hex'))
  }
  const config = await readFile(path.join(result.directory,'supabase','config.toml'),'utf8')
  assert.match(config,/project_id = "closure-community-local"/)
  assert.match(config,/site_url = "http:\/\/127\.0\.0\.1:5173"/)
  assert.equal(config.includes('remotes'),false)
  await prepareLocalTest(directory)
  assert.equal(await readFile(path.join(result.directory,'migration-map.json'),'utf8'),before)
  assert.equal(result.tests,(await readdir(path.join(result.directory,'supabase','tests'))).length)
  await assert.rejects(readFile(path.join(directory,'.env.local')),{code:'ENOENT'})
})

test('preparation refuses changed copies or a hosted link without overwriting local configuration', async t => {
  const directory = await preparedSource(t)
  const result = await prepareLocalTest(directory)
  const configPath = path.join(result.directory,'supabase','config.toml')
  const original = await readFile(configPath)
  await writeFile(configPath,'different local configuration')
  await assert.rejects(prepareLocalTest(directory),/existing local-test file differs/)
  assert.equal(await readFile(configPath,'utf8'),'different local configuration')
  await writeFile(configPath,original)
  await mkdir(path.join(result.directory,'supabase','.temp'))
  await writeFile(path.join(result.directory,'supabase','.temp','project-ref'),'synthetic-hosted-ref')
  await assert.rejects(prepareLocalTest(directory),/linked to a hosted project/)
  assert.deepEqual(await readFile(configPath),original)
})
