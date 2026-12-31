// Export reusable library records from a Supabase project to a PRIVATE local archive.
// These records can contain unpublished characters, prompts, project identifiers and URLs.
// Never commit the resulting file. This is supplementary to the SQL and storage backups.
import { createClient } from '@supabase/supabase-js';
import { createHash } from 'node:crypto';
import { mkdir, realpath, writeFile } from 'node:fs/promises';
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const output = process.argv[2];
const url = process.env.SUPABASE_URL;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!output || !isAbsolute(output) || !url || !key) {
  console.error('Usage: set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY locally; node scripts/export-reusable-library.mjs <absolute-private-directory>');
  process.exit(1);
}
const parsed = new URL(url);
if (parsed.protocol !== 'https:' || parsed.username || parsed.password) throw new Error('Expected an HTTPS project URL');
const root = await realpath(fileURLToPath(new URL('../', import.meta.url)));
const dest = join(await realpath(dirname(resolve(output))), basename(resolve(output)));
const rel = relative(root, dest);
if (!rel || (!isAbsolute(rel) && rel !== '..' && !rel.startsWith('..' + sep))) throw new Error('Output must be outside the repository');
process.umask(0o077);
const client = createClient(url, key, {auth: {persistSession: false, autoRefreshToken: false}});
const arr = value => Array.isArray(value) ? value : [];
async function rows(table, columns) {
  let result = [];
  for (let offset=0;;offset+=100) {
    const {data,error} = await client.from(table).select(columns).order('id').range(offset,offset+99);
    if (error || !Array.isArray(data)) throw new Error('Unable to read ' + table);
    result.push(...data);
    if (data.length<100) break;
  }
  return result;
}
try {
  const profiles = await rows('profiles','id,settings');
  const projects = await rows('studio_projects','id,user_id,payload');
  const exportData = {
    format: 'tube-miner-private-library-archive/v1',
    createdAt: new Date().toISOString(),
    profiles: profiles.map(p=>({
      ownerId:p.id,
      customVectorAssets:arr(p.settings?.customVectorAssets),
      mediaVaultAssets:arr(p.settings?.mediaVaultAssets),
      defaults:p.settings?.defaults??null,
    })),
    projects: projects.map(p=>({
      projectId:p.id, ownerId:p.user_id,
      characters:arr(p.payload?.characters), props:arr(p.payload?.props),
      customVectorAssets:arr(p.payload?.customVectorAssets),
      vectorEpisodeAssets:p.payload?.vectorEpisodeAssets??null,
    })),
  };
  const counts = {
    profiles:exportData.profiles.length, projects:exportData.projects.length,
    vaultAssets:exportData.profiles.reduce((n,p)=>n+p.mediaVaultAssets.length,0),
    profileVectors:exportData.profiles.reduce((n,p)=>n+p.customVectorAssets.length,0),
    characters:exportData.projects.reduce((n,p)=>n+p.characters.length,0),
    props:exportData.projects.reduce((n,p)=>n+p.props.length,0),
    episodeVectors:exportData.projects.reduce((n,p)=>n+p.customVectorAssets.length,0),
  };
  const data = JSON.stringify(exportData,null,2);
  await mkdir(dest,{mode:0o700});
  await writeFile(join(dest,'private-library.json'),data,{flag:'wx',mode:0o600});
  await writeFile(join(dest,'manifest.json'),JSON.stringify({counts,sha256:createHash('sha256').update(data).digest('hex')},null,2),{flag:'wx',mode:0o600});
  console.log('Private library metadata exported. Media bytes and SQL must be backed up separately.',counts);
} catch {
  console.error('Private library export failed. Do not retire the source.');
  process.exitCode=1;
}
