import { createAuth } from './auth.js';

async function passwordPrompt(prompt) {
  const input = process.stdin;
  const output = process.stdout;
  if (!input.isTTY || !output.isTTY || typeof input.setRawMode !== 'function') {
    throw new Error('Open an interactive terminal to enter a password without echo.');
  }
  output.write(prompt);
  input.setEncoding('utf8');
  input.setRawMode(true);
  input.resume();
  return await new Promise((resolve, reject) => {
    let characters = [];
    function finish(error) {
      input.removeListener('data', read);
      input.removeListener('end', ended);
      input.removeListener('error', ended);
      input.setRawMode(false);
      input.pause();
      output.write('\n');
      if (error) reject(error);
      else resolve(characters.join(''));
      characters = [];
    }
    function ended() { finish(new Error('Password entry ended before completion.')); }
    function read(chunk) {
      for (const character of chunk) {
        if (character === '\u0003' || character === '\u0004' || character === '\u001b') {
          return finish(new Error('Password entry cancelled.'));
        }
        if (character === '\r' || character === '\n') return finish();
        if (character === '\b' || character === '\u007f') characters.pop();
        else if (character >= ' ' && characters.length <= 128) characters.push(character);
      }
    }
    input.on('data', read);
    input.once('end', ended);
    input.once('error', ended);
  });
}

async function main() {
  const [role, username, ...extra] = process.argv.slice(2);
  if (!['admin', 'employee'].includes(role) || !username || extra.length) {
    throw new Error('Usage: node create-staff.js admin|employee username');
  }
  const password = await passwordPrompt('New password (12–128 characters, hidden): ');
  if (password.length < 12 || password.length > 128) throw new Error('Use a password of 12–128 characters.');
  if (password !== await passwordPrompt('Confirm password (hidden): ')) {
    throw new Error('The passwords do not match.');
  }
  const account = await createAuth().register({ username, password, role });
  process.stdout.write('Created ' + account.role + ' account: ' + account.username + '\n');
}

main().catch(error => {
  process.stderr.write(error.message + '\n');
  process.exitCode = 1;
});
