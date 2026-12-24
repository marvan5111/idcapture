import { build } from 'esbuild'
import fs from 'node:fs'
fs.mkdirSync('dist', { recursive: true })
await build({ entryPoints: ['src/index.ts'], bundle: true, format: 'iife', globalName: 'IdCapture', outfile: 'dist/idcapture.iife.js', target: 'es2020', minify: true })
await build({ entryPoints: ['src/index.ts'], bundle: true, format: 'esm', outfile: 'dist/idcapture.esm.js', target: 'es2020', minify: true })
await build({ entryPoints: ['demo/react-demo.tsx'], bundle: true, format: 'iife', outfile: 'dist/react-demo.js', target: 'es2020', jsx: 'automatic', define: { 'process.env.NODE_ENV': '"production"' }, minify: true })
for (const f of fs.readdirSync('dist')) console.log(f, fs.statSync('dist/' + f).size, 'bytes')
