/** Merge upstream main into the fork's main; on conflicts publish an upstream branch and a pull request. */
import { execFileSync } from 'node:child_process'
import { appendFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

const UPSTREAM = 'https://github.com/Water-Run/deepseek-harness-uncensored.git'
const BRANCH = 'main'
const CONFLICT_BRANCH = 'upstream-main'
const BOT_NAME = 'sysxfml'
const BOT_EMAIL = 'sysxfml@users.noreply.github.com'

/** Run one git command in the checkout and return its trimmed stdout. */
function git(...args) {
  return execFileSync('git', args, { encoding: 'utf8', maxBuffer: 8 * 1024 * 1024 }).trimEnd()
}

/** Run the GitHub CLI with the Actions token and return trimmed stdout. */
function gh(repository, token, ...args) {
  return execFileSync('gh', [...args, '--repo', repository], { encoding: 'utf8', env: { ...process.env, GH_TOKEN: token } })
}

if (process.argv[1] !== undefined && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  const repository = process.env.GITHUB_REPOSITORY
  const token = process.env.GH_TOKEN
  if (!repository || !token) throw new Error('sync upstream: run this adapter from GitHub Actions')
  try { git('remote', 'add', 'upstream', UPSTREAM) } catch { /* the runner checkout may already carry it */ }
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
  let conflicted = false
  try { console.log(git('merge', `upstream/${BRANCH}`, '--no-edit')) }
  catch { conflicted = true }
  if (!conflicted) {
    git('push', 'origin', BRANCH)
    console.log(`merged upstream ${BRANCH} into fork ${BRANCH}; the package workflow builds a release from it`)
    appendFileSync(process.env.GITHUB_OUTPUT, 'synced=true\n')
    process.exit(0)
  }
  // Conflicts land on a human: publish the upstream tip as a branch and carry a pull request for it.
  git('merge', '--abort')
  git('push', '--force', 'origin', `refs/remotes/upstream/${BRANCH}:refs/heads/${CONFLICT_BRANCH}`)
  let open
  try { open = JSON.parse(gh(repository, token, 'pr', 'list', '--head', CONFLICT_BRANCH, '--state', 'open', '--json', 'number', '--limit', '1'))[0] }
  catch { open = undefined }
  if (open === undefined) {
    gh(repository, token, 'pr', 'create', '--head', CONFLICT_BRANCH, '--base', BRANCH,
      '--title', 'Sync upstream main', '--body', 'Upstream moved ahead with conflicting changes. Resolve in the pull request or locally, then merge.')
  }
  console.log(`upstream ${BRANCH} conflicts with fork ${BRANCH}; carried on branch ${CONFLICT_BRANCH} for manual resolution`)
  appendFileSync(process.env.GITHUB_OUTPUT, 'synced=false\n')
}