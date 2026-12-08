const PlatformModule = require('../models/PlatformModule');
const {
  DEFAULT_PLATFORM_MODULES,
  ensurePlatformModules,
  calculateCustomModulesQuote,
} = require('../utils/defaultModulesSeed');
const { logAudit } = require('../utils/auditLogger');

// Sort helper ensuring module -> menu -> submenu order integrity
const sortModuleTree = (mod) => {
  const menus = [...(mod.menus || [])]
    .sort((a, b) => (a.order ?? 0) - (b.order ?? 0))
    .map((menu) => ({
      ...menu,
      submenus: [...(menu.submenus || [])].sort((a, b) => (a.order ?? 0) - (b.order ?? 0)),
    }));
  return { ...mod, menus };
};

// @desc    Public / Company Sidebar & Pricing Module Catalog
// @route   GET /api/modules/public
// @access  Public
const getPublicModules = async (req, res) => {
  try {
    const allModules = await ensurePlatformModules();
    const activeModules = allModules
      .filter((m) => m.isActive !== false)
      .sort((a, b) => (a.order ?? 0) - (b.order ?? 0))
      .map((mod) => {
        const sorted = sortModuleTree(mod);
        return {
          ...sorted,
          menus: sorted.menus
            .filter((mn) => mn.isEnabled !== false)
            .map((mn) => ({
              ...mn,
              submenus: mn.submenus.filter((sm) => sm.isEnabled !== false),
            }))
            .filter((mn) => mn.submenus.length > 0),
        };
      });

    res.json({
      success: true,
      modules: activeModules,
    });
  } catch (error) {
    console.error('Error loading public modules:', error);
    res.status(500).json({ message: 'Failed to load platform modules', error: error.message });
  }
};

// @desc    Super Admin gets complete module tree (including disabled items)
// @route   GET /api/modules
// @access  Private (Super Admin ONLY)
const getAllModulesForSuperAdmin = async (req, res) => {
  try {
    if (req.user.role !== 'Super Admin') {
      return res.status(403).json({ message: 'Only Super Admin can manage platform modules.' });
    }

    const modules = await ensurePlatformModules();
    const sorted = modules
      .sort((a, b) => (a.order ?? 0) - (b.order ?? 0))
      .map(sortModuleTree);

    res.json({
      success: true,
      modules: sorted,
    });
  } catch (error) {
    console.error('Error fetching super admin modules:', error);
    res.status(500).json({ message: 'Failed to fetch modules', error: error.message });
  }
};

// @desc    Create a new top-level Module with per-employee pricing
// @route   POST /api/modules
// @access  Private (Super Admin ONLY)
const createModule = async (req, res) => {
  try {
    if (req.user.role !== 'Super Admin') {
      return res.status(403).json({ message: 'Only Super Admin can create modules.' });
    }

    await ensurePlatformModules();

    const {
      name,
      key,
      description = '',
      icon = 'HiOutlineSquares2X2',
      order,
      isActive = true,
      isCore = false,
      pricePerEmployee = 0,
      discountPercent = 0,
      yearlyDiscountPercent = 20,
      starterMenuName,
      starterSubmenuName,
      starterSubmenuPath,
    } = req.body;

    if (!name || !name.trim()) {
      return res.status(400).json({ message: 'Module name is required.' });
    }

    const cleanKey = (key || name)
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '');

    if (!cleanKey) {
      return res.status(400).json({ message: 'Valid module key could not be derived.' });
    }

    const exists = await PlatformModule.findOne({ key: cleanKey });
    if (exists) {
      return res.status(400).json({ message: `A module with key "${cleanKey}" already exists.` });
    }

    const maxOrderDoc = await PlatformModule.findOne().sort({ order: -1 }).select('order').lean();
    const resolvedOrder = order !== undefined && order !== '' ? Number(order) : (maxOrderDoc?.order || 0) + 1;

    const initialMenus = [];
    if (starterMenuName && starterMenuName.trim()) {
      const mId = `${cleanKey}_menu_1`;
      const sId = `${cleanKey}_sub_1`;
      const sPath = (starterSubmenuPath || `/module/${cleanKey}`).trim();
      initialMenus.push({
        id: mId,
        name: starterMenuName.trim(),
        icon,
        order: 1,
        isEnabled: true,
        submenus: [
          {
            id: sId,
            name: (starterSubmenuName || `${name.trim()} Overview`).trim(),
            path: sPath.startsWith('/') ? sPath : `/${sPath}`,
            icon: 'HiOutlineSquares2X2',
            order: 1,
            isEnabled: true,
            defaultPermissionRule: 'all_staff',
          },
        ],
      });
    } else {
      initialMenus.push({
        id: `${cleanKey}_menu_1`,
        name: name.trim(),
        icon,
        order: 1,
        isEnabled: true,
        submenus: [
          {
            id: `${cleanKey}_home`,
            name: `${name.trim()} Workspace`,
            path: `/module/${cleanKey}`,
            icon,
            order: 1,
            isEnabled: true,
            defaultPermissionRule: 'all_staff',
          },
        ],
      });
    }

    const created = await PlatformModule.create({
      key: cleanKey,
      name: name.trim(),
      description: String(description || '').trim(),
      icon,
      order: resolvedOrder,
      isActive: Boolean(isActive),
      isCore: Boolean(isCore),
      isSystemDefault: false,
      pricePerEmployee: Math.max(0, Number(pricePerEmployee) || 0),
      discountPercent: Math.min(95, Math.max(0, Number(discountPercent) || 0)),
      yearlyDiscountPercent: Math.min(95, Math.max(0, Number(yearlyDiscountPercent ?? 20))),
      menus: initialMenus,
    });

    await logAudit({
      req,
      action: 'PLATFORM_MODULE_CREATED',
      category: 'SYSTEM',
      status: 'SUCCESS',
      details: { key: created.key, name: created.name, pricePerEmployee: created.pricePerEmployee },
    });

    res.status(201).json({
      success: true,
      message: `Module "${created.name}" created cleanly.`,
      module: created,
    });
  } catch (error) {
    console.error('Error creating module:', error);
    res.status(500).json({ message: 'Failed to create module', error: error.message });
  }
};

// @desc    Reorder top-level modules
// @route   PUT /api/modules/reorder
// @access  Private (Super Admin ONLY)
const reorderModules = async (req, res) => {
  try {
    if (req.user.role !== 'Super Admin') {
      return res.status(403).json({ message: 'Only Super Admin can reorder modules.' });
    }

    const { orderedKeys } = req.body;
    if (!Array.isArray(orderedKeys) || orderedKeys.length === 0) {
      return res.status(400).json({ message: 'orderedKeys array is required.' });
    }

    await Promise.all(
      orderedKeys.map((key, idx) =>
        PlatformModule.updateOne({ key }, { $set: { order: idx + 1 } })
      )
    );

    const updated = await PlatformModule.find().sort({ order: 1 }).lean();
    res.json({ success: true, message: 'Module positions saved.', modules: updated.map(sortModuleTree) });
  } catch (error) {
    res.status(500).json({ message: 'Failed to reorder modules', error: error.message });
  }
};

// @desc    Update a module (name, pricing, discounts, menus, submenus, positions)
// @route   PUT /api/modules/:key
// @access  Private (Super Admin ONLY)
const updateModule = async (req, res) => {
  try {
    if (req.user.role !== 'Super Admin') {
      return res.status(403).json({ message: 'Only Super Admin can edit modules.' });
    }

    const doc = await PlatformModule.findOne({ key: req.params.key });
    if (!doc) {
      return res.status(404).json({ message: 'Module not found.' });
    }

    const {
      name,
      description,
      icon,
      order,
      isActive,
      isCore,
      pricePerEmployee,
      discountPercent,
      yearlyDiscountPercent,
      menus,
    } = req.body;

    if (name !== undefined && name.trim()) doc.name = name.trim();
    if (description !== undefined) doc.description = String(description).trim();
    if (icon !== undefined) doc.icon = icon;
    if (order !== undefined) doc.order = Number(order);
    if (isActive !== undefined) doc.isActive = Boolean(isActive);
    if (isCore !== undefined) doc.isCore = Boolean(isCore);
    if (pricePerEmployee !== undefined) doc.pricePerEmployee = Math.max(0, Number(pricePerEmployee) || 0);
    if (discountPercent !== undefined) doc.discountPercent = Math.min(95, Math.max(0, Number(discountPercent) || 0));
    if (yearlyDiscountPercent !== undefined) {
      doc.yearlyDiscountPercent = Math.min(95, Math.max(0, Number(yearlyDiscountPercent) || 0));
    }

    if (Array.isArray(menus)) {
      doc.menus = menus.map((mn, mIdx) => ({
        id: mn.id || `${doc.key}_menu_${mIdx + 1}`,
        name: (mn.name || 'Menu').trim(),
        icon: mn.icon || 'HiOutlineFolder',
        order: mn.order !== undefined ? Number(mn.order) : mIdx + 1,
        isEnabled: mn.isEnabled !== false,
        submenus: Array.isArray(mn.submenus)
          ? mn.submenus.map((sm, sIdx) => ({
              id: sm.id || `${mn.id || doc.key}_sub_${sIdx + 1}`,
              name: (sm.name || 'Item').trim(),
              path: (sm.path || `/module/${doc.key}`).trim(),
              icon: sm.icon || 'HiOutlineDocumentText',
              order: sm.order !== undefined ? Number(sm.order) : sIdx + 1,
              isEnabled: sm.isEnabled !== false,
              badgeKey: sm.badgeKey || '',
              defaultPermissionRule: sm.defaultPermissionRule || 'all_staff',
            }))
          : [],
      }));
    }

    await doc.save();

    res.json({
      success: true,
      message: `Module "${doc.name}" updated successfully.`,
      module: sortModuleTree(doc.toObject()),
    });
  } catch (error) {
    console.error('Error updating module:', error);
    res.status(500).json({ message: 'Failed to update module', error: error.message });
  }
};

// @desc    Delete a custom module
// @route   DELETE /api/modules/:key
// @access  Private (Super Admin ONLY)
const deleteModule = async (req, res) => {
  try {
    if (req.user.role !== 'Super Admin') {
      return res.status(403).json({ message: 'Only Super Admin can delete modules.' });
    }

    const doc = await PlatformModule.findOne({ key: req.params.key });
    if (!doc) {
      return res.status(404).json({ message: 'Module not found.' });
    }
    if (doc.isSystemDefault) {
      return res.status(400).json({
        message: 'Default ERP modules cannot be deleted permanently. You can disable or customize them instead.',
      });
    }

    await doc.deleteOne();
    res.json({ success: true, message: `Module "${doc.name}" deleted.` });
  } catch (error) {
    res.status(500).json({ message: 'Failed to delete module', error: error.message });
  }
};

// @desc    Reset default navigation structure (keeps pricing optional or restores defaults)
// @route   POST /api/modules/reset-defaults
// @access  Private (Super Admin ONLY)
const resetDefaultModules = async (req, res) => {
  try {
    if (req.user.role !== 'Super Admin') {
      return res.status(403).json({ message: 'Only Super Admin can reset module catalog.' });
    }

    await PlatformModule.deleteMany({ isSystemDefault: true });
    await PlatformModule.insertMany(DEFAULT_PLATFORM_MODULES);
    const modules = await PlatformModule.find().sort({ order: 1 }).lean();

    res.json({
      success: true,
      message: 'Default ERP modules & sidebar structure restored.',
      modules: modules.map(sortModuleTree),
    });
  } catch (error) {
    res.status(500).json({ message: 'Failed to reset modules', error: error.message });
  }
};

// @desc    Calculate itemized per-employee subscription quote for selected modules (Monthly / Yearly + Off%)
// @route   POST /api/modules/quote
// @access  Public / Private
const getCustomModulesQuote = async (req, res) => {
  try {
    const {
      selectedModuleKeys = [],
      seatsCount = 15,
      billingCycle = 'Monthly',
      extraDiscountPercent = 0,
    } = req.body;

    const modules = await ensurePlatformModules();
    const quote = calculateCustomModulesQuote({
      modules,
      selectedModuleKeys,
      seatsCount,
      billingCycle,
      extraDiscountPercent,
    });

    res.json({ success: true, quote });
  } catch (error) {
    res.status(500).json({ message: 'Failed to compute module pricing quote', error: error.message });
  }
};

module.exports = {
  getPublicModules,
  getAllModulesForSuperAdmin,
  createModule,
  reorderModules,
  updateModule,
  deleteModule,
  resetDefaultModules,
  getCustomModulesQuote,
};
