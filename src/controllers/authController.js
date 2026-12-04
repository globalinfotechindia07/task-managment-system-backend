const User = require('../models/User');
const jwt = require('jsonwebtoken');
const { getUserPermissions } = require('../utils/roleDefaults');
const { logAudit } = require('../utils/auditLogger');
const { DEMO_ACCOUNTS_META, DEMO_COMPANY_CODE } = require('../services/demoService');

// Generate JWT (Persistent enterprise session - 365 days)
const generateToken = (id) => {
  return jwt.sign({ id }, process.env.JWT_SECRET || 'secret123', {
    expiresIn: '365d',
  });
};

// @desc    Auth user & get token
// @route   POST /api/auth/login
// @access  Public
const authUser = async (req, res) => {
  const email = (req.body.email || '').trim().toLowerCase();
  const password = (req.body.password || '').trim();
  
  console.log(`\n--- Login Attempt ---`);
  console.log(`Email provided: ${email}`);

  try {
    const user = await User.findOne({ 
      email: { $regex: new RegExp(`^${email}$`, 'i') } 
    }).populate('company');
    console.log(`User found in DB: ${user ? 'Yes' : 'No'}`);

    if (user && (await user.matchPassword(password))) {
      console.log(`Password matched for user: ${email}`);
      
      // Check if user status is inactive
      if (user.status === 'Inactive') {
        return res.status(403).json({ message: 'Your account is currently inactive. Please contact support.' });
      }

      // Check if company is suspended
      if (user.role !== 'Super Admin' && user.company && user.company.status === 'Suspended') {
        return res.status(403).json({ message: 'Your company/office account has been suspended. Please contact the platform admin.' });
      }

      const permissions = await getUserPermissions(user);

      // Record successful user login audit
      logAudit({
        user,
        company: user.company,
        action: 'USER_LOGIN',
        category: 'AUTH',
        status: 'SUCCESS',
        details: { email: user.email, role: user.role, name: user.name },
        req,
      });

      res.json({
        _id: user._id,
        name: user.name,
        email: user.email,
        role: user.role,
        designation: user.designation,
        company: user.company,
        profilePicture: user.profilePicture,
        requiresPasswordChange: user.requiresPasswordChange,
        permissions,
        token: generateToken(user._id),
      });
    } else {
      console.log(`Password match failed or user not found`);

      // Record failed login audit
      logAudit({
        action: 'LOGIN_FAILED',
        category: 'AUTH',
        status: 'WARNING',
        statusCode: 401,
        details: { email, reason: 'Invalid email or password' },
        req,
      });

      res.status(401).json({ message: 'Invalid email or password' });
    }
  } catch (error) {
    console.error(`Error during login:`, error);
    res.status(500).json({ message: 'Server error during login' });
  }
};

// @desc    Get user profile
// @route   GET /api/auth/profile
// @access  Private
const getUserProfile = async (req, res) => {
  const user = await User.findById(req.user._id).populate('company');

  if (user) {
    const permissions = await getUserPermissions(user);
    res.json({
      _id: user._id,
      name: user.name,
      email: user.email,
      role: user.role,
      designation: user.designation,
      phone: user.phone,
      company: user.company,
      profilePicture: user.profilePicture,
      requiresPasswordChange: user.requiresPasswordChange,
      permissions,
    });
  } else {
    res.status(404).json({ message: 'User not found' });
  }
};

// @desc    Force password change
// @route   PUT /api/auth/force-password-change
// @access  Private
const forcePasswordChange = async (req, res) => {
  const user = await User.findById(req.user._id);

  if (user) {
    if (user.isDemo) {
      return res.status(403).json({ message: 'Password changes are disabled on public demo sandbox accounts.' });
    }
    if (req.body.password) {
      user.password = req.body.password;
      user.requiresPasswordChange = false;
      const updatedUser = await user.save();
      
      res.json({
        _id: updatedUser._id,
        name: updatedUser.name,
        email: updatedUser.email,
        role: updatedUser.role,
        designation: updatedUser.designation,
        profilePicture: updatedUser.profilePicture,
        requiresPasswordChange: updatedUser.requiresPasswordChange,
        token: generateToken(updatedUser._id),
      });
    } else {
      res.status(400).json({ message: 'Please provide a new password' });
    }
  } else {
    res.status(404).json({ message: 'User not found' });
  }
};

// @desc    Update user profile
// @route   PUT /api/auth/profile
// @access  Private
const updateUserProfile = async (req, res) => {
  const user = await User.findById(req.user._id);

  if (user) {
    user.name = req.body.name || user.name;
    user.phone = req.body.phone || user.phone;
    
    if (req.body.password) {
      if (user.isDemo) {
        return res.status(403).json({ message: 'Password changes are disabled on public demo sandbox accounts.' });
      }
      if (!req.body.oldPassword) {
         return res.status(400).json({ message: 'Please provide current password to change it' });
      }
      const isMatch = await user.matchPassword(req.body.oldPassword);
      if (!isMatch) {
         return res.status(401).json({ message: 'Invalid current password' });
      }
      user.password = req.body.password;
    }

    if (req.file) {
      user.profilePicture = `/uploads/${req.file.filename}`;
    }

    const updatedUser = await user.save();

    res.json({
      _id: updatedUser._id,
      name: updatedUser.name,
      email: updatedUser.email,
      role: updatedUser.role,
      designation: updatedUser.designation,
      phone: updatedUser.phone,
      profilePicture: updatedUser.profilePicture,
      requiresPasswordChange: updatedUser.requiresPasswordChange,
      token: generateToken(updatedUser._id),
    });
  } else {
    res.status(404).json({ message: 'User not found' });
  }
};

// @desc    Get public demo sandbox credentials
// @route   GET /api/auth/demo-credentials
// @access  Public
const getDemoCredentials = async (req, res) => {
  try {
    res.json({
      success: true,
      companyCode: DEMO_COMPANY_CODE,
      message: 'Demo credentials for public sandbox. All visitor-created data automatically purges after 24 hours.',
      accounts: DEMO_ACCOUNTS_META,
    });
  } catch (error) {
    res.status(500).json({ message: 'Error fetching demo credentials', error: error.message });
  }
};

module.exports = { authUser, getUserProfile, forcePasswordChange, updateUserProfile, getDemoCredentials };
