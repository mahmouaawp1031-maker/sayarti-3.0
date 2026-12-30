const { spawn } = require('child_process');
const path = require('path');

const root = path.resolve(__dirname, '..');
const server = spawn('npm', ['--prefix', 'server', 'run', 'dev'], { cwd: root, stdio: 'inherit', shell: true });
const client = spawn('npm', ['--prefix', 'client', 'run', 'dev'], { cwd: root, stdio: 'inherit', shell: true });

function shutdown() {
  server.kill('SIGTERM');
  client.kill('SIGTERM');
  process.exit(0);
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
