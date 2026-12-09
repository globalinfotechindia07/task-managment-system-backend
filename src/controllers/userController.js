const User = require('../models/User');
const Company = require('../models/Company');
const Role = require('../models/Role');
const StaffAsset = require('../models/StaffAsset');
const EmployeeDocument = require('../models/EmployeeDocument');
const UserSalary = require('../models/UserSalary');
const Attendance = require('../models/Attendance');
const { sendWelcomeUserEmail } = require('../utils/emailService');
const { getUserPermissions, ALL_SUBMENUS } = require('../utils/roleDefaults');
const { logAudit } = require('../utils/auditLogger');

const parseJsonArray = (val, fallback = []) => {
  if (Array.isArray(val)) return val;
  if (typeof val === 'string' && val.trim()) {
    try {
      const parsed = JSON.parse(val);
      return Array.isArray(parsed) ? parsed : fallback;
    } catch {
      return fallback;
    }
  }
  return fallback;
};

const normalizeEducation = (raw) =>
  parseJsonArray(raw, [])
    .filter((item) => item && (String(item.degree || '').trim() || String(item.institution || '').trim()))
    .map((item) => ({
      degree: String(item.degree || '').trim(),
      institution: String(item.institution || '').trim(),
      year: String(item.year || '').trim(),
      grade: String(item.grade || '').trim(),
    }));

const normalizeExperience = (raw) =>
  parseJsonArray(raw, [])
    .filter((item) => item && (String(item.company || '').trim() || String(item.role || '').trim()))
    .map((item) => ({
      company: String(item.company || '').trim(),
      role: String(item.role || '').trim(),
      duration: String(item.duration || '').trim(),
      description: String(item.description || '').trim(),
    }));

const normalizeSkills = (raw) => {
  if (Array.isArray(raw)) {
    return raw.map((s) => String(s).trim()).filter(Boolean);
  }
  if (typeof raw === 'string' && raw.trim()) {
    try {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed.map((s) => String(s).trim()).filter(Boolean);
    } catch {
      // comma-separated fallback
    }
    return raw.split(',').map((s) => s.trim()).filter(Boolean);
  }
  return [];
};

const ensureStaffManagementAccess = (req, targetUser, requireEdit = false) => {
  const currentCompanyId = (req.companyId || req.user.company?._id || req.user.company || '').toString();
  const userCompanyId = (targetUser.company?._id || targetUser.company || '').toString();

  if (req.user.role !== 'Super Admin') {
    if (userCompanyId !== currentCompanyId) {
      return { status: 403, message: 'Not authorized to access a user from another office' };
    }
    if (requireEdit && ['Admin', 'Super Admin'].includes(targetUser.role)) {
      return { status: 403, message: 'Cannot modify Office Admin or Super Admin' };
    }
  }

  if (
    requireEdit &&
    req.user.role === 'Team Head' &&
    targetUser.teamHead?.toString() !== req.user._id.toString()
  ) {
    return { status: 403, message: 'Not authorized to modify this user' };
  }

  return null;
};

// @desc    Get all users (Scoped to tenant office, or all if Super Admin)
// @route   GET /api/users
// @access  Private
const getUsers = async (req, res) => {
  try {
    const filter = {};

    // 1. Strict Multi-Tenant Scoping:
    // If not Super Admin, strictly filter by logged-in user's company
    if (req.user.role !== 'Super Admin') {
      const companyId = req.companyId || req.user.company?._id || req.user.company;
      if (!companyId) {
        return res.json([]);
      }
      filter.company = companyId;

      // 2. Role-specific scoping inside the office:
      const roleLower = (req.user.role || '').toLowerCase();
      if (roleLower === 'admin' || roleLower === 'cto') {
        // Office Admin manages all staff positions in their company
        if (req.query.role && !['Admin', 'Super Admin'].includes(req.query.role)) {
          filter.role = req.query.role;
        } else {
          // Exclude other platform/office admins from employee list
          filter.role = { $nin: ['Admin', 'Super Admin'] };
        }
      } else if (roleLower === 'hr manager' || roleLower === 'hr' || roleLower.includes('human resource')) {
        // HR only monitors staff under their office. Admins are strictly excluded
        if (req.query.role && !['Admin', 'Super Admin'].includes(req.query.role)) {
          filter.role = req.query.role;
        } else {
          filter.role = { $nin: ['Admin', 'Super Admin'] };
        }
      } else if (roleLower === 'team head' || roleLower === 'team lead' || roleLower.includes('lead') || roleLower.includes('head')) {
        filter.$or = [
          { teamHead: req.user._id },
          { _id: req.user._id }
        ];
      } else if (roleLower === 'user' || roleLower === 'employee' || roleLower.includes('staff')) {
        filter._id = req.user._id;
      } else {
        // Custom roles with 'users.view' permission
        filter.role = { $nin: ['Admin', 'Super Admin'] };
      }
    } else if (req.query.company) {
      // Super Admin can filter by specific company if requested
      filter.company = req.query.company;
      if (req.query.role) filter.role = req.query.role;
    } else if (req.query.role) {
      filter.role = req.query.role;
    }

    const users = await User.find(filter)
      .select('-password')
      .populate('teamHead', 'name email')
      .populate('company', 'name companyCode status')
      .populate('roleRef', 'name displayName permissions')
      .populate('inactivationClearance.deactivatedBy', 'name email')
      .lean();

    const userIds = users.map((u) => u._id);
    const assetStatsMap = {};
    if (userIds.length > 0) {
      const stats = await StaffAsset.aggregate([
        { $match: { user: { $in: userIds } } },
        {
          $group: {
            _id: '$user',
            totalAssetsCount: { $sum: 1 },
            activeAssetsCount: {
              $sum: { $cond: [{ $eq: ['$status', 'Assigned'] }, 1, 0] },
            },
            pendingRecoveryCount: {
              $sum: {
                $cond: [{ $in: ['$status', ['Not Returned / Pending', 'Lost']] }, 1, 0],
              },
            },
          },
        },
      ]);
      stats.forEach((s) => {
        assetStatsMap[s._id.toString()] = s;
      });
    }

    const enrichedUsers = users.map((u) => {
      const st = assetStatsMap[u._id.toString()] || {};
      return {
        ...u,
        totalAssetsCount: st.totalAssetsCount || 0,
        activeAssetsCount: st.activeAssetsCount || 0,
        pendingRecoveryCount: st.pendingRecoveryCount || 0,
      };
    });

    res.json(enrichedUsers);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

// @desc    Register a new user (Scoped to company + Employee Limit check)
// @route   POST /api/users
// @access  Private/Admin
const createUser = async (req, res) => {
  const { name, email, password, confirmPassword, role, designation, status, department, teamHead, companyId, phone, totalExperienceYears } = req.body;

  try {
    if (!password) {
      return res.status(400).json({ message: 'Password is required' });
    }
    if (confirmPassword !== undefined && confirmPassword !== password) {
      return res.status(400).json({ message: 'Password and Confirm Password do not match' });
    }

    const userExists = await User.findOne({ email });
    if (userExists) {
      return res.status(400).json({ message: 'User with this email already exists' });
    }

    // Role validation: Non-Super Admin cannot create another Admin or Super Admin
    if (req.user.role !== 'Super Admin') {
      if (['Admin', 'Super Admin'].includes(role)) {
        return res.status(403).json({ message: 'Cannot create Administrator or Super Admin accounts' });
      }
    }

    // Determine target company:
    const targetCompanyId = req.user.role === 'Super Admin' 
      ? (companyId || req.companyId || req.user.company?._id || req.user.company) 
      : (req.companyId || req.user.company?._id || req.user.company);

    if (!targetCompanyId && req.user.role !== 'Super Admin') {
      return res.status(400).json({ message: 'User must belong to a company/office' });
    }

    // Check Company Subscription employee limit
    if (targetCompanyId) {
      const company = await Company.findById(targetCompanyId);
      if (!company) {
        return res.status(404).json({ message: 'Company not found' });
      }

      if (company.status === 'Suspended') {
        return res.status(403).json({ message: 'Company account is suspended' });
      }

      const currentCount = await User.countDocuments({ company: targetCompanyId });
      const baseLimit = company.subscription?.maxEmployees || 15;
      const extraUsers = company.subscription?.extraUsersCount || 0;
      const totalAllowed = baseLimit + extraUsers;

      if (totalAllowed > 0 && currentCount >= totalAllowed) {
        const canAddMoreAddons = extraUsers < 5;
        const remainingAddons = 5 - extraUsers;

        const message = canAddMoreAddons
          ? `User limit reached (${currentCount}/${totalAllowed}). Your plan allows ${baseLimit} users (${extraUsers} add-on active). You can add up to ${remainingAddons} more user seat(s) from Billing & Invoices or upgrade your plan.`
          : `Maximum user limit reached (${currentCount}/${totalAllowed}) including all 5 add-on seats. To add more users, please upgrade your subscription plan from Billing & Invoices.`;

        return res.status(403).json({
          message,
          limitReached: true,
          currentCount,
          totalAllowed,
          baseLimit,
          extraUsers,
          remainingAddons,
        });
      }
    }

    // Find matching role document to attach roleRef
    let roleRefId = req.body.roleRef;
    if (!roleRefId && role && targetCompanyId) {
      const foundRole = await Role.findOne({
        company: targetCompanyId,
        $or: [{ name: role }, { displayName: role }]
      });
      if (foundRole) {
        roleRefId = foundRole._id;
      }
    }

    const profilePicture = req.file ? `/uploads/${req.file.filename}` : '';
    const education = normalizeEducation(req.body.education);
    const experience = normalizeExperience(req.body.experience);
    const skills = normalizeSkills(req.body.skills);

    const user = await User.create({
      name,
      email,
      password,
      role,
      roleRef: roleRefId,
      designation: designation || 'Staff',
      status: status || 'Active',
      company: targetCompanyId,
      createdBy: req.user._id,
      department: department || undefined,
      teamHead: teamHead ? (typeof teamHead === 'object' ? teamHead._id : teamHead) : (req.user.role === 'Team Head' ? req.user._id : undefined),
      phone: phone || '',
      profilePicture,
      totalExperienceYears: totalExperienceYears || '',
      skills,
      education,
      experience,
    });

    if (user) {
      // Fire-and-forget sending welcome email with credentials via company's configured SMTP
      if (password && user.email) {
        sendWelcomeUserEmail(user, password, targetCompanyId).catch((err) => {
          console.error('Failed to dispatch welcome email via company SMTP:', err.message);
        });
      }

      res.status(201).json({
        _id: user._id,
        name: user.name,
        email: user.email,
        role: user.role,
        roleRef: user.roleRef,
        designation: user.designation,
        status: user.status,
        company: user.company,
        department: user.department,
        teamHead: user.teamHead,
        phone: user.phone,
        profilePicture: user.profilePicture,
        totalExperienceYears: user.totalExperienceYears,
        skills: user.skills,
        education: user.education,
        experience: user.experience,
      });
    } else {
      res.status(400).json({ message: 'Invalid user data' });
    }
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

// @desc    Update user
// @route   PUT /api/users/:id
// @access  Private/Admin
const updateUser = async (req, res) => {
  try {
    const user = await User.findById(req.params.id);

    if (!user) {
      return res.status(404).json({ message: 'User not found' });
    }

    // Ensure non-super admin cannot edit users of another company
    const currentCompanyId = (req.companyId || req.user.company?._id || req.user.company || '').toString();
    const userCompanyId = (user.company?._id || user.company || '').toString();

    if (req.user.role !== 'Super Admin') {
      if (userCompanyId !== currentCompanyId) {
        return res.status(403).json({ message: 'Not authorized to edit a user from another office' });
      }

      // Non-Super Admin cannot elevate any user to Admin or Super Admin
      if (['Admin', 'Super Admin', 'CTO'].includes(req.body.role)) {
        return res.status(403).json({ message: 'Not authorized to set this administrative role' });
      }

      // Non-Super Admin cannot modify an Admin user
      if (['Admin', 'Super Admin'].includes(user.role)) {
        return res.status(403).json({ message: 'Cannot edit Office Admin or Super Admin' });
      }
    }

    // Check if Team Head is updating someone else's user
    if (req.user.role === 'Team Head' && user.teamHead?.toString() !== req.user._id.toString()) {
      return res.status(403).json({ message: 'Not authorized to update this user' });
    }

    user.name = req.body.name || user.name;
    user.email = req.body.email || user.email;
    if (req.body.password) {
      if (req.body.confirmPassword !== undefined && req.body.confirmPassword !== req.body.password) {
        return res.status(400).json({ message: 'Password and Confirm Password do not match' });
      }
      user.password = req.body.password;
    }
    if (req.file) {
      user.profilePicture = `/uploads/${req.file.filename}`;
    } else if (req.body.removeProfilePicture === 'true') {
      user.profilePicture = '';
    }
    if (req.body.phone !== undefined) user.phone = req.body.phone;
    if (req.body.totalExperienceYears !== undefined) {
      user.totalExperienceYears = String(req.body.totalExperienceYears || '').trim();
    }
    if (req.body.skills !== undefined) {
      user.skills = normalizeSkills(req.body.skills);
    }
    if (req.body.education !== undefined) {
      user.education = normalizeEducation(req.body.education);
    }
    if (req.body.experience !== undefined) {
      user.experience = normalizeExperience(req.body.experience);
    }

    if (req.body.role) {
      user.role = req.body.role;
      if (req.body.roleRef) {
        user.roleRef = req.body.roleRef;
      } else {
        const foundRole = await Role.findOne({
          company: user.company,
          $or: [{ name: req.body.role }, { displayName: req.body.role }]
        });
        if (foundRole) {
          user.roleRef = foundRole._id;
        }
      }
    }

    if (req.body.status === 'Inactive' && user.status !== 'Inactive') {
      const assignedAssetsCount = await StaffAsset.countDocuments({
        user: user._id,
        status: 'Assigned',
      });
      if (assignedAssetsCount > 0) {
        return res.status(400).json({
          message: `This employee holds ${assignedAssetsCount} assigned company asset(s). Please complete the Asset Recovery checklist before marking them Inactive.`,
          requiresAssetClearance: true,
        });
      }
    }

    user.designation = req.body.designation || user.designation;
    user.status = req.body.status || user.status;

    if (req.body.department !== undefined) {
      user.department = req.body.department;
    }
    if (req.body.teamHead !== undefined) {
      let th = req.body.teamHead;
      if (th && typeof th === 'object' && th._id) {
        th = th._id;
      }
      user.teamHead = th || undefined;
    }

    const updatedUser = await user.save();
    res.json({
      _id: updatedUser._id,
      name: updatedUser.name,
      email: updatedUser.email,
      role: updatedUser.role,
      designation: updatedUser.designation,
      status: updatedUser.status,
      company: updatedUser.company,
      department: updatedUser.department,
      teamHead: updatedUser.teamHead,
      phone: updatedUser.phone,
      profilePicture: updatedUser.profilePicture,
      totalExperienceYears: updatedUser.totalExperienceYears,
      skills: updatedUser.skills,
      education: updatedUser.education,
      experience: updatedUser.experience,
    });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

// @desc    Delete user
// @route   DELETE /api/users/:id
// @access  Private/Admin
const deleteUser = async (req, res) => {
  try {
    const user = await User.findById(req.params.id);

    if (!user) {
      return res.status(404).json({ message: 'User not found' });
    }

    const currentCompanyId = (req.companyId || req.user.company?._id || req.user.company || '').toString();
    const userCompanyId = (user.company?._id || user.company || '').toString();

    // Prevent non-super admin from deleting users of another company
    if (req.user.role !== 'Super Admin') {
      if (userCompanyId !== currentCompanyId) {
        return res.status(403).json({ message: 'Not authorized to delete a user from another office' });
      }

      if (['Admin', 'Super Admin'].includes(user.role)) {
        return res.status(403).json({ message: 'Only Super Admin can delete an Office Admin user' });
      }
    }

    await User.findByIdAndDelete(req.params.id);
    res.json({ message: 'User removed successfully' });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

// @desc    Get user's permissions and sub-menu access overrides
// @route   GET /api/users/:id/permissions
// @access  Private (Admin, HR with users.view)
const getUserPermissionsHandler = async (req, res) => {
  try {
    const user = await User.findById(req.params.id)
      .select('-password')
      .populate('roleRef', 'name displayName permissions');

    if (!user) {
      return res.status(404).json({ message: 'User not found' });
    }

    const currentCompanyId = (req.companyId || req.user.company?._id || req.user.company || '').toString();
    const userCompanyId = (user.company?._id || user.company || '').toString();

    if (req.user.role !== 'Super Admin' && userCompanyId !== currentCompanyId) {
      return res.status(403).json({ message: 'Not authorized to view permissions for another office' });
    }

    const effectivePermissions = await getUserPermissions(user);

    res.json({
      success: true,
      user: {
        _id: user._id,
        name: user.name,
        email: user.email,
        role: user.role,
        designation: user.designation,
        department: user.department,
        customPermissions: user.customPermissions || null,
      },
      submenusCatalog: ALL_SUBMENUS,
      effectivePermissions,
    });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

// @desc    Update user's custom sub-menu permissions
// @route   PUT /api/users/:id/permissions
// @access  Private (Admin, CTO, Super Admin)
const updateUserPermissionsHandler = async (req, res) => {
  try {
    const user = await User.findById(req.params.id);

    if (!user) {
      return res.status(404).json({ message: 'User not found' });
    }

    const currentCompanyId = (req.companyId || req.user.company?._id || req.user.company || '').toString();
    const userCompanyId = (user.company?._id || user.company || '').toString();

    if (req.user.role !== 'Super Admin') {
      if (userCompanyId !== currentCompanyId) {
        return res.status(403).json({ message: 'Not authorized to edit permissions of another office' });
      }

      if (['Admin', 'Super Admin'].includes(user.role)) {
        return res.status(403).json({ message: 'Cannot customize permissions for Administrator' });
      }
    }

    const { submenus, customModules } = req.body;

    // Ticket Solver accounts can only unlock extra non-ticket tasks/modules via Super Admin approval
    const isTargetTicketSolver = ['ticket solver', 'support agent'].includes(
      (user.role || '').trim().toLowerCase()
    );
    const BASE_TICKET_SUBMENUS = new Set([
      'ticket_solver_dashboard',
      'support_company',
      'support_software',
      'self_profile',
    ]);

    if (isTargetTicketSolver && req.user.role !== 'Super Admin') {
      const requestedNonTicketUnlock = Object.entries(submenus || {}).some(([subId, enabled]) => {
        if (!enabled) return false;
        if (BASE_TICKET_SUBMENUS.has(subId)) return false;
        // Allow preserving already Super-Admin-approved submenus, block granting new ones
        return !user.customPermissions?.submenus?.[subId];
      });
      if (requestedNonTicketUnlock) {
        return res.status(403).json({
          message:
            'Additional task or module permissions for Ticket Solver users require Super Admin approval.',
        });
      }
    }

    user.customPermissions = {
      ...(user.customPermissions || {}),
      submenus: submenus || {},
      ...(customModules ? { modules: customModules } : {}),
      customModules: customModules || user.customPermissions?.customModules || {},
    };

    user.markModified('customPermissions');
    await user.save();

    const effectivePermissions = await getUserPermissions(user);

    logAudit({
      user: req.user,
      company: user.company,
      action: 'UPDATE_USER_PERMISSIONS',
      category: 'AUTH',
      status: 'SUCCESS',
      details: {
        targetUserId: user._id,
        targetEmail: user.email,
        submenusCount: Object.keys(submenus || {}).length,
      },
      req,
    });

    res.json({
      success: true,
      message: `Permissions updated successfully for ${user.name}`,
      customPermissions: user.customPermissions,
      effectivePermissions,
    });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

// @desc    Get full particular information of a staff member (profile, assets, docs, salary, attendance)
// @route   GET /api/users/:id/details
// @access  Private (Admin / HR with users.view)
const getUserDetails = async (req, res) => {
  try {
    const user = await User.findById(req.params.id)
      .select('-password')
      .populate('teamHead', 'name email designation')
      .populate('company', 'name companyCode')
      .populate('roleRef', 'name displayName')
      .populate('inactivationClearance.deactivatedBy', 'name email');

    if (!user) {
      return res.status(404).json({ message: 'Staff member not found' });
    }

    const accessErr = ensureStaffManagementAccess(req, user, false);
    if (accessErr) {
      return res.status(accessErr.status).json({ message: accessErr.message });
    }

    const now = new Date();
    const pad2 = (n) => String(n).padStart(2, '0');
    const monthStart = `${now.getFullYear()}-${pad2(now.getMonth() + 1)}-01`;
    const monthEnd = `${now.getFullYear()}-${pad2(now.getMonth() + 1)}-${pad2(
      new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate()
    )}`;

    const [assets, documents, salary, monthAttendance] = await Promise.all([
      StaffAsset.find({ user: user._id })
        .populate('assignedBy', 'name email')
        .populate('receivedBy', 'name email')
        .sort({ createdAt: -1 }),
      EmployeeDocument.find({ user: user._id })
        .select('documentType customTitle documentNumber fileName status createdAt')
        .sort({ createdAt: -1 }),
      UserSalary.findOne({ user: user._id }).select('fixedCTC netMonthlyTakeHome').lean(),
      Attendance.find({ user: user._id, date: { $gte: monthStart, $lte: monthEnd } }).select('status lateByMinutes').lean(),
    ]);

    const assetSummary = {
      total: assets.length,
      assigned: assets.filter((a) => a.status === 'Assigned').length,
      returned: assets.filter((a) => a.status === 'Returned').length,
      pendingRecovery: assets.filter((a) =>
        ['Not Returned / Pending', 'Lost'].includes(a.status)
      ).length,
      damaged: assets.filter((a) => a.status === 'Damaged').length,
    };

    const attendanceSummary = {
      present: monthAttendance.filter((a) => a.status === 'Present').length,
      late: monthAttendance.filter((a) => a.status === 'Late').length,
      halfDay: monthAttendance.filter((a) => a.status === 'Half Day').length,
      absent: monthAttendance.filter((a) => a.status === 'Absent').length,
      onLeave: monthAttendance.filter((a) => a.status === 'On Leave').length,
    };

    res.json({
      success: true,
      user,
      assets,
      assetSummary,
      documents,
      salary: salary || null,
      attendanceSummary,
    });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

// @desc    Assign a company asset/equipment to a staff member
// @route   POST /api/users/:id/assets
// @access  Private (Admin / HR with users.edit)
const assignStaffAsset = async (req, res) => {
  try {
    const user = await User.findById(req.params.id);
    if (!user) {
      return res.status(404).json({ message: 'Staff member not found' });
    }

    const accessErr = ensureStaffManagementAccess(req, user, true);
    if (accessErr) {
      return res.status(accessErr.status).json({ message: accessErr.message });
    }

    const { assetName, category, assetTag, serialNumber, conditionOnIssue, assignedDate, notes } = req.body;
    if (!assetName || !assetName.trim()) {
      return res.status(400).json({ message: 'Asset name is required' });
    }

    const companyId = user.company?._id || user.company || req.companyId || req.user.company?._id || req.user.company;

    const asset = await StaffAsset.create({
      company: companyId,
      user: user._id,
      assetName: assetName.trim(),
      category: (category || '').trim() || 'General',
      assetTag: (assetTag || '').trim(),
      serialNumber: (serialNumber || '').trim(),
      conditionOnIssue: conditionOnIssue || 'Good',
      assignedDate: assignedDate ? new Date(assignedDate) : new Date(),
      assignedBy: req.user._id,
      notes: (notes || '').trim(),
      status: 'Assigned',
    });

    await asset.populate('assignedBy', 'name email');

    logAudit({
      user: req.user,
      company: companyId,
      action: 'STAFF_ASSET_ASSIGNED',
      category: 'HR',
      status: 'SUCCESS',
      details: {
        staffId: user._id,
        staffName: user.name,
        assetName: asset.assetName,
        category: asset.category,
        assetTag: asset.assetTag,
      },
      req,
    });

    res.status(201).json(asset);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

// @desc    Update asset details or record return / recovery condition
// @route   PUT /api/users/:id/assets/:assetId
// @access  Private (Admin / HR with users.edit)
const updateStaffAsset = async (req, res) => {
  try {
    const user = await User.findById(req.params.id);
    if (!user) {
      return res.status(404).json({ message: 'Staff member not found' });
    }

    const accessErr = ensureStaffManagementAccess(req, user, true);
    if (accessErr) {
      return res.status(accessErr.status).json({ message: accessErr.message });
    }

    const asset = await StaffAsset.findOne({ _id: req.params.assetId, user: user._id });
    if (!asset) {
      return res.status(404).json({ message: 'Assigned asset record not found' });
    }

    const {
      assetName,
      category,
      assetTag,
      serialNumber,
      conditionOnIssue,
      assignedDate,
      notes,
      status,
      conditionOnReturn,
      returnRemarks,
      returnedDate,
    } = req.body;

    if (assetName !== undefined && assetName.trim()) asset.assetName = assetName.trim();
    if (category !== undefined) asset.category = category;
    if (assetTag !== undefined) asset.assetTag = assetTag.trim();
    if (serialNumber !== undefined) asset.serialNumber = serialNumber.trim();
    if (conditionOnIssue !== undefined) asset.conditionOnIssue = conditionOnIssue;
    if (assignedDate) asset.assignedDate = new Date(assignedDate);
    if (notes !== undefined) asset.notes = notes.trim();
    if (conditionOnReturn !== undefined) asset.conditionOnReturn = conditionOnReturn.trim();
    if (returnRemarks !== undefined) asset.returnRemarks = returnRemarks.trim();

    if (status !== undefined) {
      asset.status = status;
      if (status === 'Returned') {
        asset.returnedDate = returnedDate ? new Date(returnedDate) : new Date();
        asset.receivedBy = req.user._id;
      } else if (status === 'Assigned') {
        asset.returnedDate = null;
        asset.receivedBy = null;
      }
    }

    await asset.save();
    await asset.populate('assignedBy', 'name email');
    await asset.populate('receivedBy', 'name email');

    // Sync user's clearance badge if already Inactive and recovery state changed
    if (user.status === 'Inactive' && user.inactivationClearance) {
      const remainingPending = await StaffAsset.countDocuments({
        user: user._id,
        status: { $in: ['Assigned', 'Not Returned / Pending', 'Lost'] },
      });
      user.inactivationClearance.clearanceStatus =
        remainingPending === 0 ? 'Cleared' : 'Pending Recovery';
      await user.save();
    }

    logAudit({
      user: req.user,
      company: asset.company,
      action: 'STAFF_ASSET_UPDATED',
      category: 'HR',
      status: 'SUCCESS',
      details: {
        staffId: user._id,
        staffName: user.name,
        assetName: asset.assetName,
        newStatus: asset.status,
        returnRemarks: asset.returnRemarks,
      },
      req,
    });

    res.json(asset);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

// @desc    Delete an asset entry from a staff member
// @route   DELETE /api/users/:id/assets/:assetId
// @access  Private (Admin / HR with users.edit)
const deleteStaffAsset = async (req, res) => {
  try {
    const user = await User.findById(req.params.id);
    if (!user) {
      return res.status(404).json({ message: 'Staff member not found' });
    }

    const accessErr = ensureStaffManagementAccess(req, user, true);
    if (accessErr) {
      return res.status(accessErr.status).json({ message: accessErr.message });
    }

    const asset = await StaffAsset.findOneAndDelete({ _id: req.params.assetId, user: user._id });
    if (!asset) {
      return res.status(404).json({ message: 'Asset record not found' });
    }

    res.json({ success: true, message: 'Asset record removed' });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

// @desc    Deactivate (make Inactive) a staff member with asset receipt clearance
// @route   POST /api/users/:id/deactivate
// @access  Private (Admin / HR with users.edit)
const deactivateUserWithClearance = async (req, res) => {
  try {
    const user = await User.findById(req.params.id);
    if (!user) {
      return res.status(404).json({ message: 'Staff member not found' });
    }

    const accessErr = ensureStaffManagementAccess(req, user, true);
    if (accessErr) {
      return res.status(accessErr.status).json({ message: accessErr.message });
    }

    const { reason = '', assetDecisions = [] } = req.body;

    // Fetch all open assets (currently Assigned or previously Pending Recovery)
    const openAssets = await StaffAsset.find({
      user: user._id,
      status: { $in: ['Assigned', 'Not Returned / Pending'] },
    });

    const decisionMap = {};
    (Array.isArray(assetDecisions) ? assetDecisions : []).forEach((d) => {
      if (d?.assetId) decisionMap[String(d.assetId)] = d;
    });

    // Require an explicit received/not-received decision for every open asset
    for (const asset of openAssets) {
      if (!decisionMap[asset._id.toString()]) {
        return res.status(400).json({
          message: `Please confirm whether "${asset.assetName}" was received back or not before deactivating.`,
          requiresAssetClearance: true,
        });
      }
    }

    const now = new Date();
    const snapshot = [];
    let hasUnreturned = false;

    for (const asset of openAssets) {
      const dec = decisionMap[asset._id.toString()];
      const isReceived = Boolean(dec.received);
      const outcomeStatus = isReceived
        ? dec.conditionOnReturn === 'Damaged'
          ? 'Damaged'
          : 'Returned'
        : dec.outcome === 'Lost'
        ? 'Lost'
        : 'Not Returned / Pending';

      if (!isReceived) hasUnreturned = true;

      asset.status = outcomeStatus;
      asset.conditionOnReturn = (dec.conditionOnReturn || (isReceived ? 'Good' : '')).trim();
      asset.returnRemarks = (dec.remarks || '').trim();
      if (isReceived) {
        asset.returnedDate = now;
        asset.receivedBy = req.user._id;
      } else {
        asset.returnedDate = null;
        asset.receivedBy = null;
      }
      await asset.save();

      snapshot.push({
        assetId: asset._id,
        assetName: asset.assetName,
        assetTag: asset.assetTag,
        category: asset.category,
        received: isReceived,
        outcome: outcomeStatus,
        conditionOnReturn: asset.conditionOnReturn,
        remarks: asset.returnRemarks,
      });
    }

    user.status = 'Inactive';
    user.inactivationClearance = {
      deactivatedAt: now,
      deactivatedBy: req.user._id,
      reason: String(reason || '').trim(),
      clearanceStatus: hasUnreturned ? 'Pending Recovery' : 'Cleared',
      assetChecklistSnapshot: snapshot,
    };
    await user.save();

    logAudit({
      user: req.user,
      company: user.company,
      action: 'STAFF_DEACTIVATED_WITH_ASSET_CHECK',
      category: 'HR',
      status: 'SUCCESS',
      details: {
        targetUserId: user._id,
        targetName: user.name,
        reason: user.inactivationClearance.reason,
        clearanceStatus: user.inactivationClearance.clearanceStatus,
        assetsChecked: snapshot.length,
        unreturnedCount: snapshot.filter((s) => !s.received).length,
      },
      req,
    });

    res.json({
      success: true,
      message: hasUnreturned
        ? `${user.name} marked Inactive with Pending Asset Recovery flag.`
        : `${user.name} marked Inactive & all assigned assets cleared.`,
      user,
      clearanceStatus: user.inactivationClearance.clearanceStatus,
    });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

module.exports = {
  getUsers,
  createUser,
  updateUser,
  deleteUser,
  getUserPermissionsHandler,
  updateUserPermissionsHandler,
  getUserDetails,
  assignStaffAsset,
  updateStaffAsset,
  deleteStaffAsset,
  deactivateUserWithClearance,
};
