// Run production TypeScript modules without a Worker or a running web server.
// Only runtime boundaries are substituted; authorization and SQL remain real.
const fs = require('node:fs');
const path = require('node:path');
const { Module, createRequire } = require('node:module');
const ts = require('typescript');
const root = path.resolve(__dirname, '../..');
const externalRequire = createRequire(path.join(root, 'package.json'));

exports.createLoader = function createLoader(mocks = {}) {
  const cache = new Map();
  function load(specifier, parent = path.join(root, 'entry.cjs')) {
    if (Object.hasOwn(mocks, specifier)) return mocks[specifier];
    if (!specifier.startsWith('@/') && !specifier.startsWith('.')) return externalRequire(specifier);
    const base = specifier.startsWith('@/') ? path.join(root, specifier.slice(2)) : path.resolve(path.dirname(parent), specifier);
    const filename = [base, `${base}.ts`, `${base}.tsx`, path.join(base, 'index.ts')]
      .find(file => fs.existsSync(file) && fs.statSync(file).isFile());
    if (!filename) throw new Error(`Cannot resolve ${specifier}`);
    if (cache.has(filename)) return cache.get(filename).exports;
    const compiled = ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
      fileName: filename,
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true },
    }).outputText;
    const module = new Module(filename);
    cache.set(filename, module);
    module.filename = filename;
    module.require = name => load(name, filename);
    module._compile(compiled, filename);
    return module.exports;
  }
  return load;
};

exports.root = root;
