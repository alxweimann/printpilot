import {build} from 'esbuild';
import {mkdir,copyFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
const root=fileURLToPath(new URL('.',import.meta.url));
const dir=root+'dist/matrix-assets';
await mkdir(dir+'/pkg',{recursive:true});
await build({entryPoints:[root+'browser-entry.mjs'],bundle:true,format:'esm',platform:'browser',target:['safari17','chrome120'],minify:true,outfile:dir+'/app.js',legalComments:'inline',logLevel:'warning'});
await copyFile(root+'node_modules/@matrix-org/matrix-sdk-crypto-wasm/pkg/matrix_sdk_crypto_wasm_bg.wasm',dir+'/pkg/matrix_sdk_crypto_wasm_bg.wasm');
console.log('Matrix browser bundle + WASM built.');
