'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { buildStaticSite } = require('./export-static');

const DIST_DIR = path.join(__dirname, 'dist');

function git(args, cwd = __dirname) {
  return execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
}

function getOriginUrl() {
  const idx = process.argv.indexOf('--remote');
  const remoteName = idx >= 0 && idx + 1 < process.argv.length ? process.argv[idx + 1] : 'origin';
  return git(['remote', 'get-url', remoteName]);
}

function deployPages() {
  const originUrl = getOriginUrl();
  const buildInfo = buildStaticSite();
  const distGit = path.join(DIST_DIR, '.git');
  fs.rmSync(distGit, { recursive: true, force: true });

  try {
    git(['init', '-b', 'gh-pages'], DIST_DIR);
    git(['add', '-A'], DIST_DIR);
    git(['commit', '-m', `Deploy CASNHub 2026 snapshot (${buildInfo.rows} rows)`], DIST_DIR);
    git(['push', '--force', originUrl, 'gh-pages:gh-pages'], DIST_DIR);
    console.log(`[CASNHub Deploy] Pushed dist/ to ${originUrl} (branch: gh-pages)`);
  } finally {
    fs.rmSync(distGit, { recursive: true, force: true });
  }
}

if (require.main === module) {
  deployPages();
}

module.exports = { deployPages };
