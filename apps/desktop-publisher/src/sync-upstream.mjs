/** Merge upstream main into the fork's main and report whether a merge landed. */
import { execFileSync } from 'node:child_process'
import { appendFileSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'

const UPSTREAM = 'https://github.com/Water-Run/deepseek-harness-uncensored.git'
const BRANCH = 'main'
const BOT_NAME = 'sysxfml'
const BOT_EMAIL = 'sysxfml@users.noreply.github.com'

/** Run one git command in the checkout and return its trimmed stdout. */
function git(...args) {
  return execFileSync('git', args, { encoding: 'utf8', maxBuffer: 8 * 1024 * 1024 }).trimEnd()
}

/**
 * Read the pull request number GitHub already opened for this branch pair.
 * @param repository - `owner/name` of the fork.
 * @param token - Read-only Actions token with pull-request access.
 * @returns Open pull request number, or undefined when none exists yet.
 */
function openPullRequest(repository, token) {
  const output = execFileSync('gh', ['pr', 'list', '--repo', repository, '--head', `${BOT_NAME}:${BRANCH}`,
    '--base', BRANCH, '--state', 'open', '--json', 'number', '--limit', '1'],
    { encoding: 'utf8', env: { ...process.env, GH_TOKEN: token } })
  const rows = JSON.parse(output)
  return rows[0]?.number
}

if (process.argv[1] !== undefined && resolve(process.argv[1]) === import.meta.url) {
  const repository = process.env.GITHUB_REPOSITORY
  const token = process.env.GH_TOKEN
  if (!repository || !token) throw new Error('sync upstream: run this adapter from GitHub Actions')
  git('remote', 'add', 'upstream', UPSTREAM)
  git('fetch', 'upstream', BRANCH)
  let upToDate = false
  try { git('merge-base', '--is-ancestor', `upstream/${BRANCH}`, 'HEAD'); upToDate = true }
  catch { upToDate = false }
  if (upToDate) {
    console.log(`up-to-date with upstream ${BRANCH}`)
    appendFileSync(process.env.GITHUB_OUTPUT, 'synced=false\n')
    process.exit(0)
  }
  git('config', 'user.name', BOT_NAME)
  git('config', 'user.email', BOT_EMAIL)
  const merged = execFileSync('git', ['merge', `upstream/${BRANCH}`, '--no-edit'], { encoding: 'utf8' })
  console.log(merged.trimEnd())
  if (execFileSync('git', ['rev-list', '--count', `upstream/${BRANCH}..HEAD`], { encoding: 'utf8' }).trim() === '0') {
    console.log('merge stopped on conflicts; opening a pull request instead of guessing a resolution')
    const number = openPullRequest(repository, token)
    console.log(number === undefined ? 'a pull request is already open for this branch pair' : `pull request #${number} carries the conflict`)
    appendFileSync(process.env.GITHUB_OUTPUT, 'synced=false\n')
    process.exit(0)
  }
  git('push', 'origin', BRANCH)
  console.log(`merged upstream ${BRANCH} into fork ${BRANCH}; the package workflow builds a release from it`)
  appendFileSync(process.env.GITHUB_OUTPUT, 'synced=true\n')
}