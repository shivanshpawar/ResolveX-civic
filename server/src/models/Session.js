import mongoose from 'mongoose'

const sessionSchema = new mongoose.Schema(
  {
    _id: String,
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    version: { type: Number, required: true },
    refreshHash: { type: String, required: true, select: false },
    previousHash: { type: String, select: false },
    rotatedAt: Date,
    revokedAt: { type: Date, default: null },
    expiresAt: { type: Date, required: true, expires: 0 },
  },
  { timestamps: true },
)

export default mongoose.model('Session', sessionSchema)
