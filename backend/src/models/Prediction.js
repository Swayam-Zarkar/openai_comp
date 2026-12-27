import mongoose from 'mongoose';

const BUCKETS = ['0-5', '6-10', '11+'];

const predictionSchema = new mongoose.Schema(
  {
    matchId: { type: String, required: true },
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    innings: { type: Number, required: true },
    over: { type: Number, required: true },
    bucket: { type: String, enum: BUCKETS, required: true },
    points: { type: Number, default: null },
    scored: { type: Boolean, default: false },
    actualRuns: { type: Number, default: null },
    actualBucket: { type: String, default: null },
  },
  { timestamps: true }
);

predictionSchema.index({ matchId: 1, userId: 1, innings: 1, over: 1 }, { unique: true });
predictionSchema.index({ matchId: 1, points: -1 });

export { BUCKETS };
export default mongoose.model('Prediction', predictionSchema);
