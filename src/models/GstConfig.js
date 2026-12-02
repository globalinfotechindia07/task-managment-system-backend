const mongoose = require('mongoose');

const taxComponentSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: [true, 'Tax component name is required'],
      trim: true,
    },
    rate: {
      type: Number,
      required: [true, 'Tax percentage is required'],
      min: 0,
      max: 100,
    },
  },
  { _id: false }
);

const gstSlabSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: [true, 'GST Rule / Slab name is required'],
      trim: true,
    },
    code: {
      type: String,
      trim: true,
      uppercase: true,
      default: 'GST_CUSTOM',
    },
    sacHsnCode: {
      type: String,
      trim: true,
      default: '998314',
    },
    description: {
      type: String,
      trim: true,
      default: '',
    },
    isDefault: {
      type: Boolean,
      default: false,
    },
    isActive: {
      type: Boolean,
      default: true,
    },
    // Dynamic tax components for Intra-State / Local billing (e.g., CGST 9% + SGST 9%, or custom names & %)
    intraStateComponents: {
      type: [taxComponentSchema],
      default: [
        { name: 'CGST', rate: 9 },
        { name: 'SGST', rate: 9 },
      ],
    },
    // Dynamic tax components for Inter-State billing (e.g., IGST 18%, or custom names & %)
    interStateComponents: {
      type: [taxComponentSchema],
      default: [{ name: 'IGST', rate: 18 }],
    },
  },
  { timestamps: true }
);

const gstConfigSchema = new mongoose.Schema(
  {
    company: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Company',
      required: true,
      unique: true,
      index: true,
    },
    intraStateLabel: {
      type: String,
      trim: true,
      default: 'Intra-State (Same State)',
    },
    interStateLabel: {
      type: String,
      trim: true,
      default: 'Inter-State (Other State)',
    },
    taxSlabs: {
      type: [gstSlabSchema],
      default: () => [
        {
          name: 'Standard GST (18%)',
          code: 'GST_18',
          sacHsnCode: '998314',
          description: 'Standard GST slab for IT, Software & Professional Services',
          isDefault: true,
          isActive: true,
          intraStateComponents: [
            { name: 'CGST', rate: 9 },
            { name: 'SGST', rate: 9 },
          ],
          interStateComponents: [{ name: 'IGST', rate: 18 }],
        },
        {
          name: 'Reduced GST (12%)',
          code: 'GST_12',
          sacHsnCode: '998314',
          description: '12% GST slab with split CGST & SGST',
          isDefault: false,
          isActive: true,
          intraStateComponents: [
            { name: 'CGST', rate: 6 },
            { name: 'SGST', rate: 6 },
          ],
          interStateComponents: [{ name: 'IGST', rate: 12 }],
        },
        {
          name: 'Basic GST (5%)',
          code: 'GST_5',
          sacHsnCode: '998314',
          description: '5% GST slab for essential goods & services',
          isDefault: false,
          isActive: true,
          intraStateComponents: [
            { name: 'CGST', rate: 2.5 },
            { name: 'SGST', rate: 2.5 },
          ],
          interStateComponents: [{ name: 'IGST', rate: 5 }],
        },
        {
          name: 'Zero Rated / Exempt (0%)',
          code: 'GST_0',
          sacHsnCode: '998314',
          description: 'Tax-exempt or zero-rated export supply',
          isDefault: false,
          isActive: true,
          intraStateComponents: [
            { name: 'CGST', rate: 0 },
            { name: 'SGST', rate: 0 },
          ],
          interStateComponents: [{ name: 'IGST', rate: 0 }],
        },
      ],
    },
  },
  { timestamps: true }
);

module.exports = mongoose.model('GstConfig', gstConfigSchema);

