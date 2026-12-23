const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');

const modules = new Map();
function load(name) {
  if (modules.has(name)) return modules.get(name);
  if (!name.startsWith('@/')) return require(name);
  const filename = path.join(__dirname, '..', name.slice(2) + '.ts');
  const { outputText } = ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, esModuleInterop: true },
  });
  const exports = {};
  modules.set(name, exports);
  const local = id => id.startsWith('.') ? load(path.posix.join(path.posix.dirname(name), id)) : load(id);
  new Function('exports', 'require', outputText)(exports, local);
  return exports;
}

module.exports = load;
module.exports.modules = modules;
