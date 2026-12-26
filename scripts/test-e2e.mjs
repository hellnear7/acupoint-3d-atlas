// PC 幅とスマホ幅のテストを、別々のプロセスで同時に走らせる。引数はそのまま playwright に渡す。
import { spawn } from 'node:child_process';
const run = (project, port) => new Promise(done => {
  let out = '';
  const p = spawn('npx', ['playwright', 'test', `--project=${project}`, `--output=test-results/${project}`, ...process.argv.slice(2)], { env: { ...process.env, E2E_PORT: String(port), FORCE_COLOR: '0' } });
  p.stdout.on('data', d => { out += d; });
  p.stderr.on('data', d => { out += d; });
  p.on('close', code => { process.stdout.write(out); done(code); });
});
const codes = await Promise.all([run('pc', 8131), run('phone', 8132)]);
process.exit(codes.some(Boolean) ? 1 : 0);
