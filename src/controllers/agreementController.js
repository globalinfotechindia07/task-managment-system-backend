const Agreement = require('../models/Agreement');
const Company = require('../models/Company');
const User = require('../models/User');
const Notification = require('../models/Notification');
const { sendRealTimeNotification } = require('../utils/socketService');
const { logAudit } = require('../utils/auditLogger');

const getCompanyId = (req) => req.companyId || req.user?.company?._id || req.user?.company;

const isAgreementAdmin = (user) => {
  if (!user) return false;
  const r = (user.role || '').toLowerCase();
  if (['admin', 'super admin', 'cto', 'hr manager', 'hr'].includes(r)) return true;
  if (user.permissions?.agreements?.create || user.permissions?.agreements?.edit) return true;
  return false;
};

const notifyUser = async ({ userId, companyId, title, message, link }) => {
  if (!userId) return;
  try {
    const notif = await Notification.create({
      user: userId,
      company: companyId,
      title,
      message,
      type: 'system',
      link,
    });
    sendRealTimeNotification(userId, notif);
  } catch (err) {
    console.warn('Notification error (Agreement):', err.message);
  }
};

// Substitute simple employee placeholders in agreement HTML
const renderAgreementHtmlContent = (rawHtml, employeeUser, companyDoc) => {
  if (!rawHtml) return '';
  let html = String(rawHtml);
  const replacements = {
    employee_name: employeeUser?.name || '',
    employee_email: employeeUser?.email || '',
    employee_id: employeeUser?.employeeId || '',
    designation: employeeUser?.designation || employeeUser?.role || '',
    department: employeeUser?.department || '',
    company_name: companyDoc?.name || '',
    date: new Date().toLocaleDateString('en-IN', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    }),
  };

  Object.entries(replacements).forEach(([key, val]) => {
    const regex = new RegExp(`\\{\\{\\s*${key}\\s*\\}\\}`, 'gi');
    html = html.replace(regex, val);
  });
  return html;
};

// @desc    Get company employees list for Admin / Super Admin to select recipient
// @route   GET /api/agreements/employees
// @access  Private (Admin / Super Admin / Agreement Creators)
const getAgreementEmployees = async (req, res) => {
  try {
    const isSuperAdmin = req.user?.role === 'Super Admin';

    if (isSuperAdmin) {
      const userFilter = { role: { $ne: 'Super Admin' }, status: { $ne: 'Inactive' } };
      if (req.query.companyId && req.query.companyId !== 'all') {
        userFilter.company = req.query.companyId;
      }

      const [users, companies] = await Promise.all([
        User.find(userFilter)
          .select('name email phone role designation department employeeId avatar company')
          .populate('company', 'name companyCode letterhead')
          .sort({ name: 1 })
          .lean(),
        Company.find({ status: { $ne: 'Suspended' } })
          .select('name companyCode letterhead')
          .sort({ name: 1 })
          .lean(),
      ]);

      return res.json({
        success: true,
        isSuperAdmin: true,
        data: users,
        companies,
        companyLetterhead: '',
        companyName: 'Platform Super Admin',
      });
    }

    const companyId = getCompanyId(req);
    const [users, company] = await Promise.all([
      User.find({ company: companyId, status: { $ne: 'Inactive' } })
        .select('name email phone role designation department employeeId avatar')
        .sort({ name: 1 })
        .lean(),
      Company.findById(companyId).select('name letterhead').lean(),
    ]);

    res.json({
      success: true,
      data: users,
      companyLetterhead: company?.letterhead?.url || '',
      companyName: company?.name || '',
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

// @desc    Upload custom company letterhead background image for agreements
// @route   POST /api/agreements/upload-letterhead
// @access  Private (Admin / Agreement Creators)
const uploadAgreementLetterhead = async (req, res) => {
  try {
    if (!isAgreementAdmin(req.user)) {
      return res.status(403).json({
        success: false,
        message: 'Only Admins can upload agreement letterheads.',
      });
    }

    if (!req.file) {
      return res.status(400).json({
        success: false,
        message: 'Please select a letterhead image file (PNG, JPG, WEBP).',
      });
    }

    const fileUrl = `/uploads/${req.file.filename}`;

    // Optionally save as company default letterhead if saveAsCompanyDefault is passed
    if (req.body.saveAsCompanyDefault === 'true') {
      const companyId = req.body.companyId || getCompanyId(req);
      if (companyId) {
        await Company.findByIdAndUpdate(companyId, {
          'letterhead.url': fileUrl,
        });
      }
    }

    res.json({
      success: true,
      message: 'Letterhead background uploaded successfully!',
      url: fileUrl,
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

// @desc    Get all agreements (Super Admin sees platform/company agreements; Admin sees company agreements; Employee sees ONLY agreements sent to them)
// @route   GET /api/agreements
// @access  Private
const getAgreements = async (req, res) => {
  try {
    const isSuperAdmin = req.user?.role === 'Super Admin';
    const companyId = getCompanyId(req);
    const { status, employeeId, search, scope, companyFilter } = req.query;
    const adminAccess = isAgreementAdmin(req.user);

    const query = {};
    if (isSuperAdmin) {
      if (companyFilter && companyFilter !== 'all') {
        query.company = companyFilter;
      }
    } else {
      query.company = companyId;
    }

    if (!adminAccess || scope === 'mine') {
      query.employee = req.user._id;
      query.status = { $ne: 'Draft' };
    } else {
      if (employeeId && employeeId !== 'all') {
        query.employee = employeeId;
      }
    }

    if (status && status !== 'all') {
      if (!adminAccess || scope === 'mine') {
        if (status !== 'Draft') {
          query.status = status;
        }
      } else {
        query.status = status;
      }
    }

    if (search && search.trim()) {
      const reg = { $regex: search.trim(), $options: 'i' };
      query.$or = [
        { title: reg },
        { agreementCode: reg },
        { employeeName: reg },
        { employeeEmail: reg },
      ];
    }

    const agreements = await Agreement.find(query)
      .populate('company', 'name companyCode')
      .populate('employee', 'name email role designation department employeeId avatar')
      .populate('createdBy', 'name email role')
      .sort({ updatedAt: -1, createdAt: -1 })
      .lean();

    res.json({
      success: true,
      isAdmin: adminAccess,
      data: agreements,
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

// @desc    Get agreements assigned to the logged-in employee
// @route   GET /api/agreements/my
// @access  Private
const getMyAgreements = async (req, res) => {
  try {
    const companyId = getCompanyId(req);
    const agreements = await Agreement.find({
      company: companyId,
      employee: req.user._id,
      status: { $ne: 'Draft' },
    })
      .populate('createdBy', 'name email role')
      .populate('employee', 'name email role designation department employeeId')
      .sort({ updatedAt: -1, createdAt: -1 })
      .lean();

    res.json({
      success: true,
      data: agreements,
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

// @desc    Get single agreement by ID
// @route   GET /api/agreements/:id
// @access  Private
const getAgreementById = async (req, res) => {
  try {
    const isSuperAdmin = req.user?.role === 'Super Admin';
    const companyId = getCompanyId(req);
    const findQuery = isSuperAdmin
      ? { _id: req.params.id }
      : { _id: req.params.id, company: companyId };

    const agreement = await Agreement.findOne(findQuery)
      .populate('company', 'name companyCode')
      .populate('employee', 'name email role designation department employeeId avatar')
      .populate('createdBy', 'name email role');

    if (!agreement) {
      return res.status(404).json({ success: false, message: 'Agreement not found' });
    }

    const adminAccess = isAgreementAdmin(req.user);
    const isTargetEmployee = String(agreement.employee?._id || agreement.employee) === String(req.user._id);

    if (!adminAccess && (!isTargetEmployee || agreement.status === 'Draft')) {
      return res.status(403).json({ success: false, message: 'Access denied to this agreement.' });
    }

    res.json({ success: true, data: agreement });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

// @desc    Create a new agreement (Admin / Super Admin sets letterhead, content, 2 signature coordinates, signs & sends)
// @route   POST /api/agreements
// @access  Private (Admin / Super Admin / Agreement Creators only)
const createAgreement = async (req, res) => {
  try {
    if (!isAgreementAdmin(req.user)) {
      return res.status(403).json({
        success: false,
        message: 'Access Denied: Employees cannot create or edit agreements.',
      });
    }

    const isSuperAdmin = req.user?.role === 'Super Admin';
    let companyId = getCompanyId(req);
    const {
      title,
      content,
      employeeId,
      companyId: bodyCompanyId,
      letterheadUrl = '',
      letterheadOpacity = 1,
      contentPaddingTop = 130,
      contentPaddingBottom = 80,
      contentPaddingX = 48,
      adminSignatureCoord,
      employeeSignatureCoord,
      adminSignatureData = '',
      action = 'draft', // 'draft' or 'send'
    } = req.body;

    if (!title || !title.trim()) {
      return res.status(400).json({ success: false, message: 'Agreement title is required' });
    }

    if (!employeeId) {
      return res.status(400).json({ success: false, message: 'Please select a recipient for this agreement' });
    }

    const targetEmployee = isSuperAdmin
      ? await User.findById(employeeId).select('name email role designation department employeeId company')
      : await User.findOne({ _id: employeeId, company: companyId }).select('name email role designation department employeeId company');

    if (!targetEmployee) {
      return res.status(404).json({ success: false, message: 'Selected recipient not found' });
    }

    if (isSuperAdmin) {
      companyId = bodyCompanyId || targetEmployee.company;
    }

    if (!companyId) {
      return res.status(400).json({ success: false, message: 'Recipient must belong to a company to associate agreement' });
    }

    const companyDoc = await Company.findById(companyId).select('name letterhead');

    if (action === 'send' && (!adminSignatureData || !adminSignatureData.trim())) {
      return res.status(400).json({
        success: false,
        message: 'Admin signature is required before sending the agreement to the employee.',
      });
    }

    const count = await Agreement.countDocuments({ company: companyId });
    const year = new Date().getFullYear();
    const randomCode = Math.floor(100 + Math.random() * 900);
    const agreementCode = `AGR-${year}-${String(count + 1).padStart(4, '0')}-${randomCode}`;

    const renderedContent = renderAgreementHtmlContent(content, targetEmployee, companyDoc);

    const hasAdminSigned = Boolean(adminSignatureData && adminSignatureData.trim());
    const finalStatus = action === 'send' ? 'Pending Employee Sign' : 'Draft';

    const newAgreement = await Agreement.create({
      company: companyId,
      agreementCode,
      title: title.trim(),
      content: renderedContent,
      letterheadUrl: letterheadUrl || '',
      letterheadOpacity: Number(letterheadOpacity) || 1,
      contentPaddingTop: Number(contentPaddingTop) || 130,
      contentPaddingBottom: Number(contentPaddingBottom) || 80,
      contentPaddingX: Number(contentPaddingX) || 48,
      adminSignatureCoord: adminSignatureCoord || {
        x: 8,
        y: 78,
        width: 32,
        height: 13,
        label: 'Admin / Authorized Signatory',
      },
      employeeSignatureCoord: employeeSignatureCoord || {
        x: 60,
        y: 78,
        width: 32,
        height: 13,
        label: targetEmployee.name || 'Employee Signature',
      },
      adminSignature: hasAdminSigned
        ? {
            signedBy: req.user._id,
            signerName: req.user.name,
            signatureData: adminSignatureData,
            signedAt: new Date(),
            ipAddress: req.ip || '',
            isLocked: action === 'send',
          }
        : {},
      employeeSignature: {},
      employee: targetEmployee._id,
      employeeName: targetEmployee.name,
      employeeEmail: targetEmployee.email,
      createdBy: req.user._id,
      createdByName: req.user.name,
      status: finalStatus,
      sentAt: action === 'send' ? new Date() : null,
    });

    if (action === 'send') {
      await notifyUser({
        userId: targetEmployee._id,
        companyId,
        title: `New Agreement for Signature: ${newAgreement.title}`,
        message: `${req.user.name} has signed and sent "${newAgreement.title}" (${agreementCode}) for your review and one-time signature.`,
        link: '/my-agreements',
      });
    }

    logAudit({
      req,
      action: action === 'send' ? 'AGREEMENT_SENT' : 'AGREEMENT_CREATED',
      category: 'HR',
      status: 'SUCCESS',
      details: { agreementCode, employee: targetEmployee.name, status: finalStatus },
    });

    const populated = await Agreement.findById(newAgreement._id)
      .populate('employee', 'name email role designation department employeeId avatar')
      .populate('createdBy', 'name email role');

    res.status(201).json({
      success: true,
      message:
        action === 'send'
          ? `Agreement signed by Admin and sent to ${targetEmployee.name}!`
          : 'Agreement saved as draft.',
      data: populated,
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

// @desc    Update agreement (Admin / Super Admin ONLY; blocked if already signed)
// @route   PUT /api/agreements/:id
// @access  Private (Admin / Super Admin / Agreement Creators only)
const updateAgreement = async (req, res) => {
  try {
    if (!isAgreementAdmin(req.user)) {
      return res.status(403).json({
        success: false,
        message: 'Access Denied: Employees cannot edit agreements. You may raise an objection instead.',
      });
    }

    const isSuperAdmin = req.user?.role === 'Super Admin';
    const companyId = getCompanyId(req);
    const agreement = await Agreement.findOne(
      isSuperAdmin ? { _id: req.params.id } : { _id: req.params.id, company: companyId }
    ).populate('createdBy', 'role');

    if (!agreement) {
      return res.status(404).json({ success: false, message: 'Agreement not found' });
    }

    if (!isSuperAdmin && agreement.createdBy?.role === 'Super Admin') {
      return res.status(403).json({
        success: false,
        message: 'Platform agreements sent by Super Admin cannot be modified. You may sign or raise an objection instead.',
      });
    }

    if (agreement.status === 'Signed' || agreement.employeeSignature?.isLocked) {
      return res.status(400).json({
        success: false,
        message: 'Agreement has already been signed by the employee and is permanently locked.',
      });
    }

    const resolvedCompanyId = agreement.company;

    const {
      title,
      content,
      employeeId,
      letterheadUrl,
      letterheadOpacity,
      contentPaddingTop,
      contentPaddingBottom,
      contentPaddingX,
      adminSignatureCoord,
      employeeSignatureCoord,
      adminSignatureData,
      adminReply,
      action = 'save', // 'save' or 'send'
    } = req.body;

    let targetEmployee = null;
    if (employeeId && String(employeeId) !== String(agreement.employee)) {
      targetEmployee = isSuperAdmin
        ? await User.findById(employeeId).select('name email role designation department employeeId company')
        : await User.findOne({ _id: employeeId, company: resolvedCompanyId }).select(
            'name email role designation department employeeId company'
          );
      if (!targetEmployee) {
        return res.status(404).json({ success: false, message: 'Selected recipient not found' });
      }
      agreement.employee = targetEmployee._id;
      agreement.employeeName = targetEmployee.name;
      agreement.employeeEmail = targetEmployee.email;
      if (isSuperAdmin && targetEmployee.company) {
        agreement.company = targetEmployee.company;
      }
    } else {
      targetEmployee = await User.findById(agreement.employee).select(
        'name email role designation department employeeId'
      );
    }

    const companyDoc = await Company.findById(agreement.company).select('name');

    if (title !== undefined) agreement.title = title.trim();
    if (content !== undefined) {
      agreement.content = renderAgreementHtmlContent(content, targetEmployee, companyDoc);
    }
    if (letterheadUrl !== undefined) agreement.letterheadUrl = letterheadUrl;
    if (letterheadOpacity !== undefined) agreement.letterheadOpacity = Number(letterheadOpacity) || 1;
    if (contentPaddingTop !== undefined) agreement.contentPaddingTop = Number(contentPaddingTop) || 130;
    if (contentPaddingBottom !== undefined) agreement.contentPaddingBottom = Number(contentPaddingBottom) || 80;
    if (contentPaddingX !== undefined) agreement.contentPaddingX = Number(contentPaddingX) || 48;
    if (adminSignatureCoord) agreement.adminSignatureCoord = adminSignatureCoord;
    if (employeeSignatureCoord) agreement.employeeSignatureCoord = employeeSignatureCoord;

    if (adminSignatureData !== undefined) {
      if (adminSignatureData && adminSignatureData.trim()) {
        agreement.adminSignature = {
          signedBy: req.user._id,
          signerName: req.user.name,
          signatureData: adminSignatureData,
          signedAt: new Date(),
          ipAddress: req.ip || '',
          isLocked: action === 'send',
        };
      } else {
        agreement.adminSignature = {};
      }
    }

    // Resolve open objections if Admin is updating / replying
    if (agreement.objections && agreement.objections.length > 0 && (action === 'send' || adminReply)) {
      agreement.objections.forEach((obj) => {
        if (obj.status === 'Open') {
          obj.status = 'Resolved';
          if (adminReply) obj.adminReply = adminReply.trim();
          obj.resolvedAt = new Date();
        }
      });
    }

    if (action === 'send') {
      if (!agreement.adminSignature?.signatureData) {
        return res.status(400).json({
          success: false,
          message: 'Admin signature is required before sending the agreement to the employee.',
        });
      }
      agreement.status = 'Pending Employee Sign';
      agreement.sentAt = new Date();
      agreement.adminSignature.isLocked = true;
    }

    await agreement.save();

    if (action === 'send') {
      await notifyUser({
        userId: agreement.employee,
        companyId: agreement.company,
        title: `Agreement Ready for Signature: ${agreement.title}`,
        message: adminReply
          ? `${req.user.name} resolved your objection and re-sent "${agreement.title}" for your one-time signature.`
          : `${req.user.name} has signed and sent "${agreement.title}" (${agreement.agreementCode}) for your signature.`,
        link: '/my-agreements',
      });
    }

    const populated = await Agreement.findById(agreement._id)
      .populate('employee', 'name email role designation department employeeId avatar')
      .populate('createdBy', 'name email role');

    res.json({
      success: true,
      message:
        action === 'send'
          ? `Agreement updated, signed, and sent to ${agreement.employeeName}!`
          : 'Agreement updated successfully.',
      data: populated,
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

// @desc    Delete agreement (Admin / Super Admin ONLY; signed agreements cannot be deleted)
// @route   DELETE /api/agreements/:id
// @access  Private (Admin / Super Admin / Agreement Creators only)
const deleteAgreement = async (req, res) => {
  try {
    if (!isAgreementAdmin(req.user)) {
      return res.status(403).json({ success: false, message: 'Only Admins can delete agreements.' });
    }

    const isSuperAdmin = req.user?.role === 'Super Admin';
    const companyId = getCompanyId(req);
    const agreement = await Agreement.findOne(
      isSuperAdmin ? { _id: req.params.id } : { _id: req.params.id, company: companyId }
    ).populate('createdBy', 'role');

    if (!agreement) {
      return res.status(404).json({ success: false, message: 'Agreement not found' });
    }

    if (!isSuperAdmin && agreement.createdBy?.role === 'Super Admin') {
      return res.status(403).json({
        success: false,
        message: 'Platform agreements sent by Super Admin cannot be deleted by Company Admin.',
      });
    }

    if (agreement.status === 'Signed' || agreement.employeeSignature?.isLocked) {
      return res.status(400).json({
        success: false,
        message: 'Permanently signed agreements cannot be deleted.',
      });
    }

    await Agreement.deleteOne({ _id: agreement._id });

    res.json({ success: true, message: 'Agreement deleted successfully.' });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

// @desc    Employee signs agreement ONCE (Strict one-time lock; cannot edit or re-sign)
// @route   POST /api/agreements/:id/sign
// @access  Private (Target Employee ONLY)
const signAgreementByEmployee = async (req, res) => {
  try {
    const companyId = getCompanyId(req);
    const { signatureData } = req.body;

    const agreement = await Agreement.findOne({ _id: req.params.id, company: companyId });
    if (!agreement) {
      return res.status(404).json({ success: false, message: 'Agreement not found' });
    }

    if (String(agreement.employee) !== String(req.user._id)) {
      return res.status(403).json({
        success: false,
        message: 'Only the assigned employee can sign this agreement.',
      });
    }

    if (agreement.status === 'Draft') {
      return res.status(400).json({
        success: false,
        message: 'This agreement is still a draft and has not been sent by Admin yet.',
      });
    }

    // Strict One-Time Signing Enforcement
    if (
      agreement.status === 'Signed' ||
      agreement.employeeSignature?.isLocked ||
      agreement.employeeSignature?.signedAt
    ) {
      return res.status(400).json({
        success: false,
        message: 'You have already signed this agreement. One-time signature is permanently locked.',
      });
    }

    if (!agreement.adminSignature?.signatureData) {
      return res.status(400).json({
        success: false,
        message: 'Admin signature is missing on this agreement.',
      });
    }

    if (!signatureData || !String(signatureData).trim()) {
      return res.status(400).json({
        success: false,
        message: 'Please draw or provide your signature before submitting.',
      });
    }

    agreement.employeeSignature = {
      signedBy: req.user._id,
      signerName: req.user.name,
      signatureData: String(signatureData),
      signedAt: new Date(),
      ipAddress: req.ip || '',
      isLocked: true,
    };
    agreement.status = 'Signed';

    // Close any open objections upon signing
    if (agreement.objections && agreement.objections.length > 0) {
      agreement.objections.forEach((obj) => {
        if (obj.status === 'Open') {
          obj.status = 'Resolved';
          obj.resolvedAt = new Date();
        }
      });
    }

    await agreement.save();

    if (agreement.createdBy) {
      await notifyUser({
        userId: agreement.createdBy,
        companyId,
        title: `Agreement Signed: ${agreement.title}`,
        message: `${req.user.name} has completed their one-time signature on "${agreement.title}" (${agreement.agreementCode}).`,
        link: '/admin/e-agreements',
      });
    }

    logAudit({
      req,
      action: 'AGREEMENT_SIGNED_BY_EMPLOYEE',
      category: 'HR',
      status: 'SUCCESS',
      details: { agreementCode: agreement.agreementCode, signer: req.user.name },
    });

    const populated = await Agreement.findById(agreement._id)
      .populate('employee', 'name email role designation department employeeId avatar')
      .populate('createdBy', 'name email role');

    res.json({
      success: true,
      message: 'Agreement signed successfully! Your one-time signature is now permanently locked.',
      data: populated,
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

// @desc    Employee sends an objection / query to Admin before signing
// @route   POST /api/agreements/:id/objection
// @access  Private (Target Employee ONLY)
const raiseAgreementObjection = async (req, res) => {
  try {
    const companyId = getCompanyId(req);
    const { message } = req.body;

    const agreement = await Agreement.findOne({ _id: req.params.id, company: companyId });
    if (!agreement) {
      return res.status(404).json({ success: false, message: 'Agreement not found' });
    }

    if (String(agreement.employee) !== String(req.user._id)) {
      return res.status(403).json({
        success: false,
        message: 'Only the assigned employee can raise an objection on this agreement.',
      });
    }

    if (
      agreement.status === 'Signed' ||
      agreement.employeeSignature?.isLocked ||
      agreement.employeeSignature?.signedAt
    ) {
      return res.status(400).json({
        success: false,
        message: 'Cannot raise an objection because this agreement is already signed and locked.',
      });
    }

    if (!message || !String(message).trim()) {
      return res.status(400).json({
        success: false,
        message: 'Please enter your objection details to send to Admin.',
      });
    }

    agreement.objections.push({
      message: String(message).trim(),
      raisedBy: req.user._id,
      raisedByName: req.user.name,
      raisedAt: new Date(),
      status: 'Open',
    });
    agreement.status = 'Objection Raised';

    await agreement.save();

    // Notify Admin who created it + company Admins
    const adminIds = new Set();
    if (agreement.createdBy) adminIds.add(String(agreement.createdBy));
    const admins = await User.find({
      company: companyId,
      role: { $in: ['Admin', 'CTO'] },
      isActive: { $ne: false },
    })
      .select('_id')
      .lean();
    admins.forEach((a) => adminIds.add(String(a._id)));

    await Promise.all(
      Array.from(adminIds).map((aId) =>
        notifyUser({
          userId: aId,
          companyId,
          title: `Objection Raised on Agreement: ${agreement.title}`,
          message: `${req.user.name} raised an objection on "${agreement.title}" (${agreement.agreementCode}): "${String(message).trim().slice(0, 120)}"`,
          link: '/admin/e-agreements',
        })
      )
    );

    logAudit({
      req,
      action: 'AGREEMENT_OBJECTION_RAISED',
      category: 'HR',
      status: 'SUCCESS',
      details: { agreementCode: agreement.agreementCode, employee: req.user.name },
    });

    const populated = await Agreement.findById(agreement._id)
      .populate('employee', 'name email role designation department employeeId avatar')
      .populate('createdBy', 'name email role');

    res.json({
      success: true,
      message: 'Your objection has been sent to the Admin for review.',
      data: populated,
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

// @desc    Render printable A4 HTML view with background letterhead & 2 coordinate signatures
// @route   GET /api/agreements/:id/view
// @access  Public / Direct Browser Print View
const renderAgreementPrintableView = async (req, res) => {
  try {
    const shouldPrint = req.query.print === 'true';
    const agreement = await Agreement.findById(req.params.id)
      .populate('company', 'name address phone contactEmail')
      .populate('employee', 'name email designation employeeId')
      .populate('createdBy', 'name email');

    if (!agreement) {
      return res.status(404).send('<h2 style="font-family:sans-serif;text-align:center;margin-top:40px;">Agreement Not Found</h2>');
    }

    const adminCoord = agreement.adminSignatureCoord || { x: 8, y: 78, width: 32, height: 13, label: 'Admin Signature' };
    const empCoord = agreement.employeeSignatureCoord || { x: 60, y: 78, width: 32, height: 13, label: 'Employee Signature' };

    const adminSignedDate = agreement.adminSignature?.signedAt
      ? new Date(agreement.adminSignature.signedAt).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })
      : '';
    const empSignedDate = agreement.employeeSignature?.signedAt
      ? new Date(agreement.employeeSignature.signedAt).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })
      : '';

    const letterheadBgStyle = agreement.letterheadUrl
      ? `background-image: url('${agreement.letterheadUrl}'); background-size: 100% 100%; background-repeat: no-repeat; background-position: center;`
      : 'background: #ffffff;';

    const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${agreement.title} - ${agreement.agreementCode}</title>
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
    body {
      font-family: 'Georgia', 'Times New Roman', serif;
      background: #e2e8f0;
      color: #0f172a;
      padding: 20px;
    }
    .toolbar {
      max-width: 794px;
      margin: 0 auto 16px auto;
      background: #0f172a;
      color: #fff;
      padding: 12px 18px;
      border-radius: 12px;
      display: flex;
      align-items: center;
      justify-content: space-between;
      font-family: system-ui, sans-serif;
    }
    .toolbar button {
      background: #4f46e5;
      color: #fff;
      border: none;
      padding: 8px 16px;
      border-radius: 8px;
      font-weight: 700;
      font-size: 13px;
      cursor: pointer;
    }
    .a4-sheet {
      width: 794px;
      min-height: 1123px;
      margin: 0 auto;
      position: relative;
      background-color: #ffffff;
      ${letterheadBgStyle}
      box-shadow: 0 10px 30px rgba(0,0,0,0.15);
      overflow: hidden;
    }
    .content-layer {
      position: relative;
      z-index: 2;
      padding-top: ${agreement.contentPaddingTop || 130}px;
      padding-bottom: ${agreement.contentPaddingBottom || 80}px;
      padding-left: ${agreement.contentPaddingX || 48}px;
      padding-right: ${agreement.contentPaddingX || 48}px;
    }
    .doc-title {
      font-size: 20px;
      font-weight: 800;
      text-align: center;
      text-transform: uppercase;
      margin-bottom: 6px;
      color: #0f172a;
    }
    .doc-meta {
      font-family: system-ui, sans-serif;
      font-size: 11px;
      text-align: center;
      color: #475569;
      margin-bottom: 20px;
      padding-bottom: 10px;
      border-bottom: 1px solid rgba(15, 23, 42, 0.15);
    }
    .doc-body {
      font-size: 13.5px;
      line-height: 1.7;
      text-align: justify;
    }
    .doc-body p { margin-bottom: 10px; }
    .doc-body table { width: 100%; border-collapse: collapse; margin: 12px 0; font-size: 12px; }
    .doc-body th, .doc-body td { border: 1px solid #94a3b8; padding: 6px 8px; }
    .sig-box {
      position: absolute;
      z-index: 5;
      display: flex;
      flex-direction: column;
      justify-content: flex-end;
      padding: 6px 8px;
      font-family: system-ui, sans-serif;
    }
    .sig-box img {
      max-height: 64px;
      max-width: 100%;
      object-fit: contain;
      object-position: left bottom;
      margin-bottom: 4px;
    }
    .sig-line {
      border-top: 1px solid #334155;
      padding-top: 4px;
      font-size: 10px;
      font-weight: 700;
      color: #0f172a;
    }
    .sig-sub {
      font-size: 9px;
      color: #475569;
    }
    @media print {
      body { background: #fff !important; padding: 0 !important; }
      .toolbar { display: none !important; }
      .a4-sheet {
        box-shadow: none !important;
        margin: 0 !important;
        width: 210mm;
        height: 297mm;
        page-break-after: avoid;
      }
      @page {
        size: A4;
        margin: 0;
      }
    }
  </style>
</head>
<body>
  <div class="toolbar">
    <div>
      <strong style="font-size:14px;">${agreement.title}</strong>
      <div style="font-size:11px;opacity:0.8;">Code: ${agreement.agreementCode} • Status: ${agreement.status}</div>
    </div>
    <button onclick="window.print()">Print / Download PDF</button>
  </div>

  <div class="a4-sheet">
    <div class="content-layer">
      <div class="doc-title">${agreement.title}</div>
      <div class="doc-meta">
        Agreement ID: <strong>${agreement.agreementCode}</strong> • Prepared for: <strong>${agreement.employeeName}</strong> • Status: <strong>${agreement.status}</strong>
      </div>
      <div class="doc-body">${agreement.content || ''}</div>
    </div>

    <!-- Coordinate 1: Admin Signature -->
    <div class="sig-box" style="left:${adminCoord.x}%; top:${adminCoord.y}%; width:${adminCoord.width}%; height:${adminCoord.height}%;">
      ${
        agreement.adminSignature?.signatureData
          ? `<img src="${agreement.adminSignature.signatureData}" alt="Admin Signature" />`
          : `<div style="font-size:10px;color:#94a3b8;font-style:italic;">Pending Admin Signature</div>`
      }
      <div class="sig-line">${adminCoord.label || 'Admin / Authorized Signatory'}</div>
      <div class="sig-sub">${agreement.adminSignature?.signerName || agreement.createdByName || 'Admin'}${adminSignedDate ? ' • ' + adminSignedDate : ''}</div>
    </div>

    <!-- Coordinate 2: Employee Signature -->
    <div class="sig-box" style="left:${empCoord.x}%; top:${empCoord.y}%; width:${empCoord.width}%; height:${empCoord.height}%;">
      ${
        agreement.employeeSignature?.signatureData
          ? `<img src="${agreement.employeeSignature.signatureData}" alt="Employee Signature" />`
          : `<div style="font-size:10px;color:#94a3b8;font-style:italic;">Pending Employee Signature</div>`
      }
      <div class="sig-line">${empCoord.label || 'Employee Signature'}</div>
      <div class="sig-sub">${agreement.employeeSignature?.signerName || agreement.employeeName || 'Employee'}${empSignedDate ? ' • ' + empSignedDate : ''}</div>
    </div>
  </div>
  ${shouldPrint ? '<script>window.onload = function() { setTimeout(function() { window.print(); }, 350); };</script>' : ''}
</body>
</html>`;

    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.send(html);
  } catch (err) {
    res.status(500).send(`<h3>Error rendering agreement:</h3><p>${err.message}</p>`);
  }
};

module.exports = {
  getAgreementEmployees,
  uploadAgreementLetterhead,
  getAgreements,
  getMyAgreements,
  getAgreementById,
  createAgreement,
  updateAgreement,
  deleteAgreement,
  signAgreementByEmployee,
  raiseAgreementObjection,
  renderAgreementPrintableView,
};
