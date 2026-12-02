const mongoose = require('mongoose');

const DEFAULT_LEAD_FIELDS = [
  {
    key: 'name',
    label: 'Contact Person Name',
    type: 'text',
    placeholder: 'e.g. Rahul Sharma',
    required: true,
    enabled: true,
    colSpan: 'half',
    options: [],
    isSystem: true,
    order: 0,
  },
  {
    key: 'companyName',
    label: 'Organization / Company',
    type: 'text',
    placeholder: 'e.g. Apex Tech Solutions',
    required: false,
    enabled: true,
    colSpan: 'half',
    options: [],
    isSystem: true,
    order: 1,
  },
  {
    key: 'email',
    label: 'Email Address',
    type: 'email',
    placeholder: 'client@company.com',
    required: false,
    enabled: true,
    colSpan: 'half',
    options: [],
    isSystem: true,
    order: 2,
  },
  {
    key: 'phone',
    label: 'Phone Number',
    type: 'tel',
    placeholder: '+91 98765 43210',
    required: false,
    enabled: true,
    colSpan: 'half',
    options: [],
    isSystem: true,
    order: 3,
  },
  {
    key: 'title',
    label: 'Inquiry Title / Requirement',
    type: 'text',
    placeholder: 'e.g. Enterprise Cloud ERP Setup for 50 Users',
    required: false,
    enabled: true,
    colSpan: 'full',
    options: [],
    isSystem: true,
    order: 4,
  },
  {
    key: 'value',
    label: 'Estimated Value (₹)',
    type: 'number',
    placeholder: '0',
    required: false,
    enabled: true,
    colSpan: 'third',
    options: [],
    isSystem: true,
    order: 5,
  },
  {
    key: 'source',
    label: 'Lead Channel',
    type: 'select',
    placeholder: 'Select channel',
    required: false,
    enabled: true,
    colSpan: 'third',
    options: [
      'Website',
      'LinkedIn',
      'Referral',
      'Cold Call',
      'Google Ads',
      'Social Media',
      'Email Campaign',
      'Walk-In',
      'Other',
    ],
    isSystem: true,
    order: 6,
  },
  {
    key: 'priority',
    label: 'Priority',
    type: 'select',
    placeholder: 'Select priority',
    required: false,
    enabled: true,
    colSpan: 'third',
    options: ['Low', 'Medium', 'High', 'Urgent'],
    isSystem: true,
    order: 7,
  },
  {
    key: 'notes',
    label: 'Internal Notes',
    type: 'textarea',
    placeholder: 'Additional context about client requirement, timeline, or decision maker...',
    required: false,
    enabled: true,
    colSpan: 'full',
    options: [],
    isSystem: true,
    order: 8,
  },
];

const leadFieldItemSchema = new mongoose.Schema(
  {
    key: { type: String, required: true, trim: true },
    label: { type: String, required: true, trim: true },
    type: {
      type: String,
      enum: ['text', 'email', 'tel', 'number', 'select', 'textarea', 'date'],
      default: 'text',
    },
    placeholder: { type: String, default: '', trim: true },
    required: { type: Boolean, default: false },
    enabled: { type: Boolean, default: true },
    colSpan: { type: String, enum: ['half', 'third', 'full'], default: 'half' },
    options: { type: [String], default: [] },
    isSystem: { type: Boolean, default: false },
    order: { type: Number, default: 0 },
  },
  { _id: false }
);

const leadFieldConfigSchema = new mongoose.Schema(
  {
    company: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Company',
      required: true,
      unique: true,
      index: true,
    },
    fields: {
      type: [leadFieldItemSchema],
      default: () => DEFAULT_LEAD_FIELDS.map((f) => ({ ...f })),
    },
    updatedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
    },
  },
  { timestamps: true }
);

leadFieldConfigSchema.statics.getDefaultFields = () =>
  DEFAULT_LEAD_FIELDS.map((f) => ({ ...f, options: [...(f.options || [])] }));

module.exports = mongoose.model('LeadFieldConfig', leadFieldConfigSchema);

