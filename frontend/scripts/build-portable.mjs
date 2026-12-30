import {copyFile,mkdir,readFile,writeFile} from 'node:fs/promises';
import {resolve,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {execFileSync} from 'node:child_process';
const frontend=resolve(dirname(fileURLToPath(import.meta.url)),'..');
const temporary=resolve(frontend,'../.portable-cache/build-temp');
await mkdir(temporary,{recursive:true});
process.env.TEMP=temporary;
process.env.TMP=temporary;
process.env.VITE_API_BASE='__SAME_ORIGIN__';
execFileSync(process.execPath,['node_modules/typescript/bin/tsc','-b'],{cwd:frontend,stdio:'inherit',windowsHide:true});
const {build}=await import('vite');
await build({root:frontend,build:{outDir:'dist-portable',emptyOutDir:true}});
await writeFile(resolve(frontend,'dist-portable/phase5.ready'),'Phase 5\n');

// The account bootstrap must select the local profile before React reads storage.
const web = resolve(frontend, 'dist-portable');
await mkdir(resolve(web, 'vendor'), { recursive: true });
await copyFile(resolve(frontend, 'node_modules/katex/dist/katex.min.js'), resolve(web, 'vendor/katex.min.js'));
const index = resolve(web, 'index.html');
const html = await readFile(index, 'utf8');
await writeFile(index, html.replace('  </head>', `    <link rel="stylesheet" href="/enhance/axiom.css">
    <script src="/enhance/axiom-boot.js"></script>
    <script defer src="/vendor/katex.min.js"></script>
    <script defer src="/enhance/axiom-account.js"></script>
    <script defer src="/enhance/axiom-formula.js"></script>
  </head>`));
