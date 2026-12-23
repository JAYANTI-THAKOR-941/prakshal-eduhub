import 'dotenv/config'
import { existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const envFile=fileURLToPath(new URL('../../.env',import.meta.url))
if(existsSync(envFile))process.loadEnvFile(envFile)

if(process.env.MONGODB_URI){
  const {connect,start}=await import('../src/server.mjs')
  await connect()
  const {io}=await start()
  const stop=async()=>{await io.close();const {default:mongoose}=await import('mongoose');await mongoose.disconnect()}
  process.once('SIGTERM',stop)
  process.once('SIGINT',stop)
}else{
  await import('./demo.mjs')
}

