const mongoose = require('mongoose');

const acknowledgmentSchema = new mongoose.Schema(
  {
    company: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Company',
      default: null,
    },
    companyName: {
      type: String,
      default: '',
    },
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    userName: {
      type: String,
      default: '',
    },
    acknowledgedAt: {
      type: Date,
      default: Date.now,
    },
  },
  { _id: false }
);

const governmentUpdateSchema = new mongoose.Schema(
  {
    title: {
      type: String,
      required: [true, 'Rule / Update title is required'],
      trim: true,
    },
    moduleKey: {
      type: String,
      enum: [
        'payroll',
        'attendance',
        'billing',
        'documents',
        'agreements',
        'users',
        'tasks',
        'crm',
        'general',
      ],
      required: true,
      index: true,
    },
    moduleLabel: {
      type: String,
      required: true,
      trim: true,
    },
    ruleNumber: {
      type: String,
      default: '',
      trim: true,
    },
    authority: {
      type: String,
      default: 'Government of India / Regulatory Body',
      trim: true,
    },
    priority: {
      type: String,
      enum: ['Mandatory / Urgent', 'Important', 'Advisory'],
      default: 'Important',
      index: true,
    },
    summary: {
      type: String,
      required: [true, 'Government rule summary is required'],
      trim: true,
    },
    actionRequired: {
      type: String,
      default: '',
      trim: true,
    },
    effectiveDate: {
      type: Date,
      default: null,
    },
    complianceDeadline: {
      type: Date,
      default: null,
    },
    referenceUrl: {
      type: String,
      default: '',
      trim: true,
    },
    targetScope: {
      type: String,
      enum: ['all', 'specific'],
      default: 'all',
    },
    targetCompanies: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Company',
      },
    ],
    isActive: {
      type: Boolean,
      default: true,
      index: true,
    },
    acknowledgedBy: [acknowledgmentSchema],
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    createdByName: {
      type: String,
      default: 'Super Admin',
    },
  },
  { timestamps: true }
);

governmentUpdateSchema.index({ createdAt: -1 });
governmentUpdateSchema.index({ moduleKey: 1, isActive: 1, createdAt: -1 });

module.exports = mongoose.model('GovernmentUpdate', governmentUpdateSchema);

