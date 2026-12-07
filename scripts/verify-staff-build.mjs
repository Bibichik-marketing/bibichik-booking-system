import {readFileSync,readdirSync} from 'node:fs';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';

// webpack's app route output must include the reviewed summary implementation.
export function verifyStaffBuild(directory){
 const root=directory instanceof URL?fileURLToPath(directory):directory;
 const prerender=JSON.parse(readFileSync(join(root,'prerender-manifest.json'),'utf8'));
 if(Object.hasOwn(prerender.routes,'/staff'))throw Error('Staff shell must not be prerendered');
 const route=join(root,'static','chunks','app','staff');
 const bundles=readdirSync(route).filter(name=>/^page-[a-f0-9]+\.js$/.test(name));
 if(bundles.length!==1)throw Error('Missing or ambiguous Staff route output');
 const source=readFileSync(join(route,bundles[0]),'utf8');
 if(!source.includes('staff-stats-single'))throw Error('Outdated Staff summary output');
 return bundles[0];
}
