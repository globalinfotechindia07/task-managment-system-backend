const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');

const userSchema = mongoose.Schema({
  name: {
    type: String,
    required: true,
  },
  email: {
    type: String,
    required: true,
    unique: true,
  },
  password: {
    type: String,
    required: true,
  },
  role: {
    type: String,
    required: true,
    default: 'User',
  },
  roleRef: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Role'
  },
  company: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Company',
    required: function() {
      return this.role !== 'Super Admin';
    }
  },
  createdBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User'
  },
  designation: {
    type: String,
    default: 'Staff',
  },
  status: {
    type: String,
    enum: ['Active', 'Inactive'],
    default: 'Active',
  },
  department: {
    type: String,
    default: 'General'
  },
  teamHead: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User'
  },
    pushSubscriptions: {
      type: Array,
      default: []
    },
    requiresPasswordChange: {
      type: Boolean,
      default: true
    },
    phone: {
      type: String
    },
    profilePicture: {
      type: String,
      default: ''
    },
    totalExperienceYears: {
      type: String,
      default: '',
      trim: true
    },
    skills: {
      type: [String],
      default: []
    },
    education: [
      {
        degree: { type: String, trim: true, default: '' },
        institution: { type: String, trim: true, default: '' },
        year: { type: String, trim: true, default: '' },
        grade: { type: String, trim: true, default: '' },
      }
    ],
    experience: [
      {
        company: { type: String, trim: true, default: '' },
        role: { type: String, trim: true, default: '' },
        duration: { type: String, trim: true, default: '' },
        description: { type: String, trim: true, default: '' },
      }
    ],
    isDemo: {
      type: Boolean,
      default: false
    },
    customPermissions: {
      type: mongoose.Schema.Types.Mixed,
      default: null
    },
    inactivationClearance: {
      deactivatedAt: { type: Date, default: null },
      deactivatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
      reason: { type: String, default: '' },
      clearanceStatus: {
        type: String,
        enum: ['', 'Cleared', 'Pending Recovery'],
        default: '',
      },
      assetChecklistSnapshot: {
        type: Array,
        default: [],
      },
    }
}, { timestamps: true });

// Hash password before saving
userSchema.pre('save', async function () {
  if (!this.isModified('password')) {
    return;
  }
  const salt = await bcrypt.genSalt(10);
  this.password = await bcrypt.hash(this.password, salt);
});

// Match user entered password to hashed password in database
userSchema.methods.matchPassword = async function (enteredPassword) {
  return await bcrypt.compare(enteredPassword, this.password);
};

module.exports = mongoose.model('User', userSchema);
