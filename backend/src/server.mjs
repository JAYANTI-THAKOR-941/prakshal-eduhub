import { createServer } from 'node:http'
import { pathToFileURL } from 'node:url'
import mongoose from 'mongoose'
import { Server } from 'socket.io'
import { origins, production } from './config.mjs'
import { createApp } from './app.mjs'
import { tokenUser } from './auth.mjs'
import { Batch, Enrollment, Branch } from './models.mjs'

export async function connect(uri = process.env.MONGODB_URI) {
  if (!uri) throw new Error('Set MONGODB_URI before starting EduHub.')
  if (!process.env.JWT_SECRET || process.env.JWT_SECRET.length < 32) throw new Error('Set JWT_SECRET to a random secret with at least 32 characters.')
  if (production && (!process.env.APP_ORIGINS || origins.some(origin => !origin.startsWith('https://')))) throw new Error('Configure the production HTTPS frontend origins.')
  await mongoose.connect(uri, { maxPoolSize: 30, serverSelectionTimeoutMS: 10000 })
  await Promise.all(Object.values(mongoose.models).map(model => model.init()))
}
export async function start({ host = '0.0.0.0' } = {}) {
  const app = createApp()
  const server = createServer(app)
  const io = new Server(server, { path:'/api/live', cors:{ origin:origins, credentials:true }, allowRequest:(req,callback)=>callback(null,!req.headers.origin || origins.includes(req.headers.origin)), maxHttpBufferSize: 1e4 })
  io.use(async (socket,next) => {
    try {
      const cookie = socket.request.headers.cookie?.split(';').map(part=>part.trim()).find(part=>part.startsWith('edu_access='))?.slice(11)
      const auth = await tokenUser(cookie)
      if (!auth || !await Branch.exists({_id:auth.user.branch,active:true})) return next(new Error('Sign in to receive updates.'))
      socket.data.user = auth.user
      next()
    } catch { next(new Error('Updates unavailable.')) }
  })
  io.on('connection',async socket => {
    const { _id, branch, role } = socket.data.user
    try {
      await socket.join('branch:'+branch)
      if(role==='superAdmin'||role==='branchAdmin') await socket.join('admins:'+branch)
      let batches= []
      if(role==='student') batches=await Enrollment.distinct('batch',{branch,student:_id,status:{$ne:'withdrawn'}})
      if(role==='faculty') batches=await Batch.distinct('_id',{branch,faculty:_id})
      for(const batch of batches) await socket.join('batch:'+batch)
    } catch { socket.disconnect(true) }
    const timer=setTimeout(()=>socket.disconnect(true), 15*60*1000)
    socket.on('disconnect',()=>clearTimeout(timer))
  })
  app.locals.io = io
  await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(Number(process.env.PORT||4100),host,resolve)})
  console.log('EduHub API listening on port '+server.address().port)
  return {server,io}
}
if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) {
  await connect()
  const { io } = await start()
  const stop = async () => { await io.close(); await mongoose.disconnect() }
  process.once('SIGINT',stop)
  process.once('SIGTERM',stop)
}

