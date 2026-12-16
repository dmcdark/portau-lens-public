'use strict';
const fs=require('node:fs'),path=require('node:path');
const root=path.resolve(__dirname,'..');
const suffix=process.argv.includes('--versioned')?' '+require('../package.json').version:'';
const dest=path.join(root,'out','Portau Lens'+suffix);
if(process.platform!=='win32')throw Error('Build on Windows');
if(fs.existsSync(dest))throw Error('Build output already exists: move it before building again.');
fs.cpSync(path.dirname(require('electron')),dest,{recursive:true});
fs.copyFileSync(path.join(dest,'electron.exe'),path.join(dest,'Portau Lens.exe'));
fs.unlinkSync(path.join(dest,'electron.exe'));
const app=path.join(dest,'resources','app');
for(const dir of ['desktop','dist'])fs.mkdirSync(path.join(app,dir),{recursive:true});
for(const name of ["desktop/main.cjs", "desktop/preload.cjs", "dist/app.js", "dist/cnn.js", "dist/cnn-worker.js", "dist/cnn-data.js", "dist/capture.js", "dist/court-refs.js", "dist/fan.svg", "dist/discard.js", "dist/forecast.js", "dist/hud.js", "dist/index.html", "dist/log.js", "dist/mark.svg", "dist/model.js", "dist/observed-dealer.js", "dist/ranks.js", "dist/rules.js", "dist/scores.js", "dist/sequence.js", "dist/sequence-policy.js", "dist/solver.js", "dist/style.css", "dist/vision.js"]){
 fs.copyFileSync(path.join(root,name),path.join(app,name));
}
fs.copyFileSync(path.join(root,'package.json'),path.join(app,'package.json'));
console.log(path.join(dest,'Portau Lens.exe'));
