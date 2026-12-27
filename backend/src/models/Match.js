import mongoose from 'mongoose';

const matchSchema = new mongoose.Schema(
  {
    _id: { type: String, required: true },
    title: { type: String, required: true },
    teamA: { type: String, required: true },
    teamB: { type: String, required: true },
    battingTeam: { type: String, required: true },
    bowlingTeam: { type: String, required: true },
    status: { type: String, enum: ['live', 'completed'], default: 'live' },
    matchCycle: { type: Number, default: 1 },
    innings: { type: Number, default: 1 },
    runs: { type: Number, default: 0 },
    wickets: { type: Number, default: 0 },
    inningsLegalBalls: { type: Number, default: 0 },
    firstInningsRuns: { type: Number, default: null },
    target: { type: Number, default: null },
    nextSeq: { type: Number, default: 0 },
    scriptIndex: { type: Number, default: 0 },
    striker: { type: String, default: 'Rohit Sharma' },
    nonStriker: { type: String, default: 'Shubman Gill' },
    nextBatterIdx: { type: Number, default: 2 },
    currentBowlerIdx: { type: Number, default: 0 },
    maxOvers: { type: Number, default: 20 },
  },
  { timestamps: true }
);

matchSchema.index({ status: 1 });

export default mongoose.model('Match', matchSchema);
