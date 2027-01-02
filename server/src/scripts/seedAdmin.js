import { hashPassword } from '../utils/passwords.js'
import { replacePassword } from '../services/session.service.js'
import env, { assertRequiredEnv } from '../config/env.js'
import { connectDb } from '../config/db.js'
import User from '../models/User.js'

async function seedAdmin() {
  assertRequiredEnv()
  await connectDb(env.mongodbUri)

  const adminEmail = process.env.ADMIN_EMAIL
  const adminPassword = process.env.ADMIN_PASSWORD
  const adminName = process.env.ADMIN_NAME || 'ResolveX Admin'

  if (!adminEmail || !adminPassword) {
    console.error('ADMIN_EMAIL and ADMIN_PASSWORD are required for seed:admin')
    process.exit(1)
  }

  const existing = await User.findOne({ email: adminEmail.toLowerCase() }).select('+passwordHash')
  if (existing) {
    await replacePassword(existing, await hashPassword(adminPassword), null, {
      role: 'admin',
      fullName: adminName,
    })

    console.log(`Updated existing admin user and reset password: ${existing.email}`)
    process.exit(0)
  }

  const passwordHash = await hashPassword(adminPassword)
  await User.create({
    email: adminEmail.toLowerCase(),
    fullName: adminName,
    passwordHash,
    role: 'admin',
  })

  console.log(`Created admin user: ${adminEmail.toLowerCase()}`)
  process.exit(0)
}

seedAdmin().catch((error) => {
  console.error('seed:admin failed', error.name)
  process.exit(1)
})
