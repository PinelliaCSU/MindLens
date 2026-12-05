import {build} from 'esbuild';
import {mkdir,readFile,readdir,writeFile,copyFile} from 'node:fs/promises';
import {join,extname,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';

const root = fileURLToPath(new URL('../',import.meta.url));
const buildRoot = process.argv[2] ? resolve(process.argv[2]) : root;
const site = join(root,'.local/sites-mindlens');
const sourceManifest = join(root,'.openai/hosting.json');
const manifest = join(site,'.openai/hosting.json');
const declared = JSON.parse(await readFile(sourceManifest,'utf8'));
if (!declared.project_id || declared.static) throw new Error('缺少服务端 Site 绑定。');
await mkdir(join(site,'.openai'),{recursive:true});
try {
  const linked = JSON.parse(await readFile(manifest,'utf8'));
  if (linked.project_id !== declared.project_id) throw new Error('发布目录绑定了另一个 Site。');
} catch (error) {
  if (error.code !== 'ENOENT') throw error;
  await copyFile(sourceManifest,manifest);
}
const assets = {};
const types = {'.html':'text/html; charset=utf-8','.js':'application/javascript; charset=utf-8',
  '.css':'text/css; charset=utf-8','.svg':'image/svg+xml','.ico':'image/x-icon','.png':'image/png',
  '.webp':'image/webp','.jpg':'image/jpeg','.woff2':'font/woff2'};

async function add(filename,pathname) {
  const suffix = extname(filename);
  const mime = types[suffix];
  if (!mime) return;
  const binary = !['.html','.js','.css','.svg'].includes(suffix);
  const bytes = await readFile(filename);
  assets[pathname] = {mime,binary,content:bytes.toString(binary ? 'base64' : 'utf8')};
}
async function tree(folder,prefix) {
  for (const entry of await readdir(folder,{withFileTypes:true})) {
    if (entry.name.startsWith('.') || entry.isSymbolicLink()) continue;
    const pathname = prefix + '/' + entry.name;
    const target = join(folder,entry.name);
    if (entry.isDirectory()) await tree(target,pathname);
    if (entry.isFile()) await add(target,pathname);
  }
}

// Only the built homepage, browser assets and explicit public assets are inputs.
await add(join(buildRoot,'.next/server/app/index.html'),'/');
await tree(join(buildRoot,'.next/static'),'/_next/static');
await tree(join(buildRoot,'public'),'');
for (const [,url] of assets['/'].content.matchAll(/(?:src|href)="(\/[^"]+)"/g)) {
  if (!assets[url]) throw new Error('首页引用了发布包内不存在的资源：' + url);
}
await mkdir(join(site,'worker'),{recursive:true});
await mkdir(join(site,'dist/server'),{recursive:true});
await mkdir(join(site,'dist/.openai'),{recursive:true});
const worker = join(site,'worker/index.js');
await build({entryPoints:[join(root,'scripts/sites-worker.mjs')],outfile:worker,platform:'browser',
  format:'esm',target:'es2022',bundle:true,charset:'utf8',minify:true,legalComments:'inline',
  define:{'process.env.NODE_ENV':'"production"','process.env.ZHIHU_ACCESS_SECRET':'undefined'},
  plugins:[{name:'public-browser-assets',setup(builder) {
    builder.onResolve({filter:/^sites:assets$/},() => ({path:'embedded-assets',namespace:'public-assets'}));
    builder.onLoad({filter:/.*/,namespace:'public-assets'},() => ({contents:JSON.stringify(assets),loader:'json'}));
  }}]});

// Keep the synchronized Site source independently rebuildable without any project credential.
const command = "import {mkdir,copyFile} from 'node:fs/promises';\nfor(const dir of ['dist/server','dist/.openai']) await mkdir(dir,{recursive:true});\nawait copyFile('worker/index.js','dist/server/index.js');\nawait copyFile('.openai/hosting.json','dist/.openai/hosting.json');\n";
await writeFile(join(site,'build.mjs'),command);
await writeFile(join(site,'package.json'),JSON.stringify({name:'mindlens-worker',private:true,type:'module',scripts:{build:'node build.mjs'}},null,2)+'\n');
await writeFile(join(site,'.gitignore'),'dist/\nnode_modules/\n.env\n.env.*\n');
const config = JSON.parse(await readFile(manifest,'utf8'));
if (!config.project_id || config.static) throw new Error('发布目录需要关联真实的 Worker Site。');
await copyFile(worker,join(site,'dist/server/index.js'));
await copyFile(manifest,join(site,'dist/.openai/hosting.json'));
console.log('Sites Worker 已构建。内嵌首页与公开资源数：' + Object.keys(assets).length);
