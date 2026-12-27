import mongoose from 'mongoose';

const ballSchema = new mongoose.Schema(
  {
    matchId: { type: String, required: true, index: true },
    matchCycle: { type: Number, default: 1 },
    seq: { type: Number, required: true },
    innings: { type: Number, required: true },
    over: { type: Number, required: true },
    legalBallInOver: { type: Number, required: true },
    isLegal: { type: Boolean, required: true },
    runs: { type: Number, required: true, default: 0 },
    extras: { type: Number, required: true, default: 0 },
    extraType: {
      type: String,
      default: null,
    },
    isWicket: { type: Boolean, default: false },
    wicketType: { type: String, default: null },
    fielder: { type: String, default: null },
    batsman: { type: String, required: true },
    bowler: { type: String, required: true },
    nonStriker: { type: String, default: '' },
    commentary: { type: String, default: null },
    scoreboard: {
      runs: Number,
      wickets: Number,
      legalBalls: Number,
      overs: String,
      runRate: Number,
      innings: Number,
      matchCycle: Number,
      battingTeam: String,
      bowlingTeam: String,
      striker: String,
      nonStriker: String,
      bowler: String,
      target: { type: Number, default: null },
    },
  },
  { timestamps: true }
);

ballSchema.index({ matchId: 1, seq: 1 }, { unique: true });
ballSchema.index({ matchId: 1, innings: 1, over: 1, seq: 1 });
ballSchema.index({ matchId: 1, matchCycle: 1, innings: 1, seq: 1 });
ballSchema.index({ createdAt: 1 }, { expireAfterSeconds: 86400 });

export default mongoose.model('Ball', ballSchema);
