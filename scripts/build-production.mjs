// GoDaddy may invoke its Preview entrypoint with NODE_ENV=development.
// Always compile ahead of startup; never run a runtime watch compiler.
import {spawn} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {rmSync} from 'node:fs';
import {verifyStaffBuild} from './verify-staff-build.mjs';
// Build only from this checkout; never reuse imported/generated route artifacts.
rmSync(new URL('../.next',import.meta.url),{recursive:true,force:true});
const child=spawn(process.execPath,[fileURLToPath(new URL('../node_modules/next/dist/bin/next',import.meta.url)),'build','--webpack'],{cwd:fileURLToPath(new URL('../',import.meta.url)),env:{...process.env,NODE_ENV:'production'},stdio:'inherit'});
for(const signal of ['SIGINT','SIGTERM'])process.on(signal,()=>child.kill(signal));
child.on('error',()=>{console.error('Unable to start production build.');process.exitCode=1});child.on('exit',code=>{
 if(code!==0){process.exitCode=code??1;return}
 try{verifyStaffBuild(new URL('../.next/',import.meta.url));console.log('Staff summary build verification passed.')}
 catch{console.error('Staff summary build verification failed. Do not publish this build.');process.exitCode=1}
});
