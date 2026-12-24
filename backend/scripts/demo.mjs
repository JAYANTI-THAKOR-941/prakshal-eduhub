import { randomBytes } from 'node:crypto'
import { MongoMemoryReplSet } from 'mongodb-memory-server-core'
import mongoose from 'mongoose'

process.env.EDUHUB_DEMO='true'
process.env.JWT_SECRET=randomBytes(48).toString('base64url')
for (const key of ['SMTP_URL','MAIL_FROM','CLOUDINARY_API_KEY','OPENAI_API_KEY']) process.env[key]=''
const mongo=await MongoMemoryReplSet.create({
  binary:{version:process.env.MONGOMS_VERSION||'8.0.12'},
  replSet:{count:1,storageEngine:'wiredTiger'},
})
const {connect,start}=await import('../src/server.mjs')
const {seedDemo}=await import('./seed.mjs')
let io
try{
  await connect(mongo.getUri('eduhub_demo'))
  await seedDemo()
  ;({io}=await start({host:'localhost'}))
}catch(error){
  await mongoose.disconnect()
  await mongo.stop()
  throw error
}
const stop=async()=>{await io.close();await mongoose.disconnect();await mongo.stop()}
process.once('SIGINT',stop)
process.once('SIGTERM',stop)

