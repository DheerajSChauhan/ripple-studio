const fs=require('fs'),esbuild=require('esbuild')
const root=__dirname+'/';
const bundle=esbuild.buildSync({entryPoints:[root+'motion.js'],bundle:true,format:'iife',write:false,minify:true,nodePaths:[require('path').dirname(require.resolve('three'))+'/../..']})
fs.writeFileSync(root+'../app.js',fs.readFileSync(root+'editor.js','utf8')+'\n;'+bundle.outputFiles[0].text)
