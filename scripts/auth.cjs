const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
process.chdir(path.resolve(__dirname,'..'));
const api=require('node:module').createRequire(path.resolve('api/package.json'));
const {Client}=api('pg'),{parse}=api('dotenv');
function ensure(file,entries){
 const current=fs.existsSync(file)?parse(fs.readFileSync(file)):{};
 const lines=[];
 for(const [key,value] of Object.entries(entries)){
 if(current[key]&&current[key]!==value)throw Error('Confira a configuração existente em '+file+' para '+key);
 if(!current[key])lines.push(key+'='+value)
 }
 if(lines.length)fs.appendFileSync(file,'\n'+lines.join('\n')+'\n',{mode:0o600});
}
async function prepare(){
 const env=parse(fs.readFileSync('.env'));
 if(!env.POSTGRES_PASSWORD)throw Error('Execute npm run db:setup primeiro.');
 const secret=()=>crypto.randomBytes(32).toString('hex');
 const pass=env.ROTA_AUTH_PASSWORD||secret(),jwt=env.ROTA_AUTH_SECRET||secret();
 if(![pass,jwt].every(v=>/^[a-f0-9]{64}$/.test(v)))throw Error('Formato de segredo inesperado.');
 ensure('.env',{ROTA_AUTH_PASSWORD:pass,ROTA_AUTH_SECRET:jwt});
 const config={host:'127.0.0.1',port:5432,user:'rota',password:env.POSTGRES_PASSWORD,database:'rota',connectionTimeoutMillis:7000};
 const db=new Client(config);
 await db.connect();
 try{
 const role=(await db.query("SELECT rolsuper,rolcreatedb,rolcreaterole FROM pg_roles WHERE rolname='rota_auth_admin'")).rows[0];
 if(!role)await db.query("CREATE ROLE rota_auth_admin LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE PASSWORD '"+pass+"'");
 else if(role.rolsuper||role.rolcreatedb||role.rolcreaterole)throw Error('Permissões inesperadas no usuário de autenticação.');
 if(!(await db.query("SELECT 1 FROM pg_database WHERE datname='rota_auth'")).rowCount)await db.query('CREATE DATABASE rota_auth');
 }finally{await db.end()}
 const setup=new Client({...config,database:'rota_auth'});
 await setup.connect();
 try{
 // GoTrue grants SELECT to postgres during its 20240612 migration.
 // This Docker cluster uses rota as its bootstrap administrator.
 const pgRole=(await setup.query("SELECT rolcanlogin,rolsuper FROM pg_roles WHERE rolname='postgres'")).rows[0];
 if(!pgRole)await setup.query("CREATE ROLE postgres NOLOGIN NOSUPERUSER");
 else if(pgRole.rolcanlogin && !pgRole.rolsuper)throw Error('Confira as permissões do papel postgres antes da migração.');
 await setup.query("REVOKE CONNECT ON DATABASE rota_auth FROM PUBLIC; GRANT CONNECT ON DATABASE rota_auth TO rota_auth_admin; CREATE SCHEMA IF NOT EXISTS auth AUTHORIZATION rota_auth_admin; ALTER ROLE rota_auth_admin IN DATABASE rota_auth SET search_path TO auth,public");
 }finally{await setup.end()}
 const check=new Client({...config,database:'rota_auth',user:'rota_auth_admin',password:pass});
 await check.connect();
 try{if((await check.query('SELECT current_schema() AS name')).rows[0].name!=='auth')throw Error('Schema auth indisponível.')}finally{await check.end()}
 ensure('api/.env',{LOCAL_AUTH_URL:'http://127.0.0.1:9999'});
 ensure('web/.env.local',{NEXT_PUBLIC_LOCAL_AUTH_URL:'http://127.0.0.1:9999',NEXT_PUBLIC_API:'http://127.0.0.1:3001'});
 console.log('Banco rota_auth e schema auth preparados. Acesso ao banco confirmado.');
}
prepare().catch(e=>{console.error(e.code||e.message);process.exitCode=1});
