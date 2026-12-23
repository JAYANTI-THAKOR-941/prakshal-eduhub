import mongoose from 'mongoose'
import bcrypt from 'bcryptjs'
import { z } from 'zod'
import { connect } from '../src/server.mjs'
import { Branch, User } from '../src/models.mjs'
import { accountCode, emailSchema, passwordSchema } from '../src/auth.mjs'

const email=emailSchema.parse(process.env.BOOTSTRAP_EMAIL)
const password=passwordSchema.parse(process.env.BOOTSTRAP_PASSWORD)
const name=z.string().min(2).max(120).parse(process.env.BOOTSTRAP_NAME)
await connect()
try {
  if(await User.exists({role:'superAdmin'})) throw new Error('A super administrator already exists.')
  const branch=await Branch.findOneAndUpdate({code:'GNR'},{$setOnInsert:{name:'Gandhinagar Campus',city:'Gandhinagar'}},{upsert:true,returnDocument:'after'})
  await User.create({email,name,password:await bcrypt.hash(password,12),role:'superAdmin',code:accountCode('superAdmin'),branch:branch._id})
  console.log('Created the initial super administrator.')
} finally { await mongoose.disconnect() }

