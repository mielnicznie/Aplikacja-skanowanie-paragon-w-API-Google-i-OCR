// Buduje CSS (Tailwind) i podbija wersję service workera, żeby iPhone pobrał aktualizację.
const { execSync } = require('child_process');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
execSync('npx tailwindcss -c tailwind.config.js -i src/app.css -o web/css/app.css --minify', { cwd: root, stdio: 'inherit' });
const hash = crypto.createHash('sha1');
const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).forEach((f) => {
  const p = path.join(d, f.name);
  if (f.isDirectory()) walk(p); else if (f.name !== 'sw.js') hash.update(fs.readFileSync(p));
});
walk(path.join(root, 'web'));
const ver = hash.digest('hex').slice(0, 10);
const swPath = path.join(root, 'web', 'sw.js');
fs.writeFileSync(swPath, fs.readFileSync(swPath, 'utf8').replace(/const BUILD = '[^']*';/, `const BUILD = '${ver}';`));
console.log('Wersja service workera:', ver);
