import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const rootDir = path.dirname(path.dirname(fileURLToPath(import.meta.url)));

function getNpmInvocation(args) {
  const npmExecPath = process.env.npm_execpath;
  if (npmExecPath && fs.existsSync(npmExecPath)) {
    return {
      cmd: process.execPath,
      argv: [npmExecPath, ...args]
    };
  }
  if (process.platform === 'win32') {
    return {
      cmd: process.env.ComSpec || 'cmd.exe',
      argv: ['/d', '/s', '/c', 'npm', ...args]
    };
  }
  return {
    cmd: 'npm',
    argv: args
  };
}

function ensureInstalled(workspace) {
  const dir = path.join(rootDir, workspace);
  const nodeModules = path.join(dir, 'node_modules');
  if (fs.existsSync(nodeModules)) {
    return;
  }
  console.log(`[Keyspex] Installing ${workspace} dependencies (first run)...`);
  const { cmd, argv } = getNpmInvocation(['--prefix', workspace, 'install']);
  const res = spawnSync(cmd, argv, {
    cwd: rootDir,
    stdio: 'inherit'
  });
  if (res.status !== 0) {
    process.exit(res.status ?? 1);
  }
}

function runSyncNpm(workspace, args) {
  ensureInstalled(workspace);
  const { cmd, argv } = getNpmInvocation(['--prefix', workspace, ...args]);
  const res = spawnSync(cmd, argv, {
    cwd: rootDir,
    stdio: 'inherit'
  });
  if (res.status !== 0) {
    process.exit(res.status ?? 1);
  }
}

function runStreamingNpm(workspace, scriptName) {
  ensureInstalled(workspace);
  const { cmd, argv } = getNpmInvocation(['--prefix', workspace, 'run', scriptName]);
  const child = spawn(cmd, argv, {
    cwd: rootDir,
    stdio: 'inherit'
  });

  const forwardSignal = (signal) => {
    if (!child.killed) {
      child.kill(signal);
    }
  };
  process.on('SIGINT', () => forwardSignal('SIGINT'));
  process.on('SIGTERM', () => forwardSignal('SIGTERM'));

  child.on('exit', (code) => {
    process.exit(code ?? 0);
  });
}

const command = process.argv[2];

switch (command) {
  case 'setup':
    ensureInstalled('server');
    ensureInstalled('mobile');
    break;
  case 'dev:memory':
    runStreamingNpm('server', 'dev:memory');
    break;
  case 'dev':
    runStreamingNpm('server', 'dev');
    break;
  case 'web':
    runStreamingNpm('mobile', 'web');
    break;
  case 'start':
    runStreamingNpm('mobile', 'start');
    break;
  case 'android':
    runStreamingNpm('mobile', 'android');
    break;
  case 'ios':
    runStreamingNpm('mobile', 'ios');
    break;
  case 'typecheck':
    runSyncNpm('server', ['run', 'typecheck']);
    runSyncNpm('mobile', ['run', 'typecheck']);
    break;
  case 'lint':
    runSyncNpm('server', ['run', 'lint']);
    runSyncNpm('mobile', ['run', 'lint']);
    break;
  case 'test':
    runSyncNpm('server', ['test']);
    runSyncNpm('mobile', ['test']);
    break;
  case 'build':
    runSyncNpm('server', ['run', 'build']);
    break;
  default:
    console.error(`Unknown workspace command: ${command ?? '(none)'}`);
    process.exit(1);
}
