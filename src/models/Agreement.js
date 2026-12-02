const mongoose = require('mongoose');

const signatureCoordinateSchema = new mongoose.Schema(
  {
    x: { type: Number, default: 10, min: 0, max: 95 },
    y: { type: Number, default: 76, min: 0, max: 95 },
    width: { type: Number, default: 30, min: 10, max: 60 },
    height: { type: Number, default: 12, min: 5, max: 35 },
    label: { type: String, trim: true, default: '' },
  },
  { _id: false }
);

const signatureRecordSchema = new mongoose.Schema(
  {
    signedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    signerName: {
      type: String,
      trim: true,
      default: '',
    },
    signatureData: {
      type: String,
      default: '',
    },
    signedAt: {
      type: Date,
      default: null,
    },
    ipAddress: {
      type: String,
      default: '',
    },
    isLocked: {
      type: Boolean,
      default: false,
    },
  },
  { _id: false }
);

const objectionSchema = new mongoose.Schema(
  {
    message: {
      type: String,
      required: true,
      trim: true,
    },
    raisedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    raisedByName: {
      type: String,
      default: '',
    },
    raisedAt: {
      type: Date,
      default: Date.now,
    },
    status: {
      type: String,
      enum: ['Open', 'Resolved'],
      default: 'Open',
    },
    adminReply: {
      type: String,
      default: '',
      trim: true,
    },
    resolvedAt: {
      type: Date,
      default: null,
    },
  },
  { _id: true }
);

const agreementSchema = new mongoose.Schema(
  {
    company: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Company',
      required: true,
      index: true,
    },
    agreementCode: {
      type: String,
      required: true,
      unique: true,
      trim: true,
      uppercase: true,
      index: true,
    },
    title: {
      type: String,
      required: [true, 'Agreement title is required'],
      trim: true,
    },
    content: {
      type: String,
      default: '<p>Enter your agreement terms and conditions here.</p>',
    },
    // Background Company Letterhead Settings
    letterheadUrl: {
      type: String,
      default: '',
    },
    letterheadOpacity: {
      type: Number,
      default: 1,
      min: 0.1,
      max: 1,
    },
    contentPaddingTop: {
      type: Number,
      default: 130,
      min: 20,
      max: 400,
    },
    contentPaddingBottom: {
      type: Number,
      default: 80,
      min: 20,
      max: 350,
    },
    contentPaddingX: {
      type: Number,
      default: 48,
      min: 16,
      max: 120,
    },
    // 2 Signature Coordinates on A4 Sheet (% relative to document container)
    adminSignatureCoord: {
      type: signatureCoordinateSchema,
      default: () => ({
        x: 8,
        y: 78,
        width: 32,
        height: 13,
        label: 'Admin / Authorized Signatory',
      }),
    },
    employeeSignatureCoord: {
      type: signatureCoordinateSchema,
      default: () => ({
        x: 60,
        y: 78,
        width: 32,
        height: 13,
        label: 'Employee Signature',
      }),
    },
    // Actual Signatures
    adminSignature: {
      type: signatureRecordSchema,
      default: () => ({}),
    },
    employeeSignature: {
      type: signatureRecordSchema,
      default: () => ({}),
    },
    // Target Employee receiving the agreement
    employee: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'Target employee is required'],
      index: true,
    },
    employeeName: {
      type: String,
      default: '',
      trim: true,
    },
    employeeEmail: {
      type: String,
      default: '',
      trim: true,
    },
    // Admin who created / sent it
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    createdByName: {
      type: String,
      default: '',
    },
    status: {
      type: String,
      enum: ['Draft', 'Pending Employee Sign', 'Objection Raised', 'Signed'],
      default: 'Draft',
      index: true,
    },
    sentAt: {
      type: Date,
      default: null,
    },
    objections: {
      type: [objectionSchema],
      default: [],
    },
  },
  {
    timestamps: true,
  }
);

module.exports = mongoose.model('Agreement', agreementSchema);
