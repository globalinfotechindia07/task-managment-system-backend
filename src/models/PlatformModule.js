const mongoose = require('mongoose');

const submenuItemSchema = new mongoose.Schema(
  {
    id: {
      type: String,
      required: true,
      trim: true,
    },
    name: {
      type: String,
      required: true,
      trim: true,
    },
    path: {
      type: String,
      required: true,
      trim: true,
    },
    icon: {
      type: String,
      default: 'HiOutlineDocumentText',
    },
    order: {
      type: Number,
      default: 0,
    },
    isEnabled: {
      type: Boolean,
      default: true,
    },
    badgeKey: {
      type: String,
      enum: ['', 'tasks', 'chat', 'meetings'],
      default: '',
    },
    defaultPermissionRule: {
      type: String,
      default: 'standard',
    },
  },
  { _id: false }
);

const menuGroupSchema = new mongoose.Schema(
  {
    id: {
      type: String,
      required: true,
      trim: true,
    },
    name: {
      type: String,
      required: true,
      trim: true,
    },
    icon: {
      type: String,
      default: 'HiOutlineFolder',
    },
    order: {
      type: Number,
      default: 0,
    },
    isEnabled: {
      type: Boolean,
      default: true,
    },
    submenus: {
      type: [submenuItemSchema],
      default: [],
    },
  },
  { _id: false }
);

const platformModuleSchema = new mongoose.Schema(
  {
    key: {
      type: String,
      required: true,
      unique: true,
      trim: true,
      lowercase: true,
    },
    name: {
      type: String,
      required: true,
      trim: true,
    },
    description: {
      type: String,
      default: '',
      trim: true,
    },
    icon: {
      type: String,
      default: 'HiOutlineSquares2X2',
    },
    order: {
      type: Number,
      default: 0,
      index: true,
    },
    isActive: {
      type: Boolean,
      default: true,
    },
    isCore: {
      type: Boolean,
      default: false,
    },
    isSystemDefault: {
      type: Boolean,
      default: false,
    },
    // Per-employee monthly base price in INR
    pricePerEmployee: {
      type: Number,
      default: 0,
      min: 0,
    },
    // Promotional % Off applied specifically on this module
    discountPercent: {
      type: Number,
      default: 0,
      min: 0,
      max: 95,
    },
    // % Off applied when billing cycle is Yearly
    yearlyDiscountPercent: {
      type: Number,
      default: 20,
      min: 0,
      max: 95,
    },
    menus: {
      type: [menuGroupSchema],
      default: [],
    },
  },
  { timestamps: true }
);

module.exports = mongoose.model('PlatformModule', platformModuleSchema);
