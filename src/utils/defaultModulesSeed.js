const PlatformModule = require('../models/PlatformModule');

const DEFAULT_PLATFORM_MODULES = [
  {
    key: 'work_operations',
    name: 'Work & Operations',
    description: 'Projects, agile sprints, daily tasks, CRM & sales pipeline, e-agreements, and time tracking.',
    icon: 'HiOutlineFolder',
    order: 1,
    isActive: true,
    isCore: false,
    isSystemDefault: true,
    pricePerEmployee: 49,
    discountPercent: 0,
    yearlyDiscountPercent: 20,
    menus: [
      {
        id: 'work-projects',
        name: 'Work & Projects',
        icon: 'HiOutlineFolder',
        order: 1,
        isEnabled: true,
        submenus: [
          { id: 'work_projects', name: 'Projects', path: '/admin/projects', icon: 'HiOutlineFolder', order: 1, isEnabled: true, defaultPermissionRule: 'perm_projects_or_staff' },
          { id: 'work_sprints', name: 'Sprints & Roadmap', path: '/admin/sprints', icon: 'HiOutlineRocketLaunch', order: 2, isEnabled: true, defaultPermissionRule: 'perm_sprints' },
          { id: 'work_tasks', name: 'Daily Tasks', path: '/admin/tasks', icon: 'HiOutlineClipboardDocumentList', order: 3, isEnabled: true, badgeKey: 'tasks', defaultPermissionRule: 'perm_tasks' },
          { id: 'work_project_problems', name: 'Problems & Features', path: '/admin/project-problems', icon: 'HiOutlineBugAnt', order: 4, isEnabled: true, defaultPermissionRule: 'perm_projects_or_staff' },
          { id: 'work_task_reports', name: 'Task Progress Reports', path: '/admin/reports', icon: 'HiOutlineDocumentText', order: 5, isEnabled: true, defaultPermissionRule: 'perm_reports' },
        ],
      },
      {
        id: 'time-productivity',
        name: 'Time & Productivity',
        icon: 'HiOutlineClock',
        order: 2,
        isEnabled: true,
        submenus: [
          { id: 'work_time_tracker', name: 'Work Timer & Stopwatch', path: '/time-tracker', icon: 'HiOutlineClock', order: 1, isEnabled: true, defaultPermissionRule: 'all_staff' },
          { id: 'self_punch', name: 'Daily Punch In / Out', path: '/punch-in', icon: 'HiOutlineFingerPrint', order: 2, isEnabled: true, defaultPermissionRule: 'all_staff' },
          { id: 'self_sticky_notes', name: 'Sticky Notes & Reminders', path: '/sticky-notes', icon: 'HiOutlineBookmark', order: 3, isEnabled: true, defaultPermissionRule: 'all_staff' },
        ],
      },
      {
        id: 'crm-sales',
        name: 'CRM & Sales',
        icon: 'HiOutlineBriefcase',
        order: 3,
        isEnabled: true,
        submenus: [
          { id: 'crm_overview', name: 'Sales CRM Overview', path: '/admin/crm', icon: 'HiOutlineChartBarSquare', order: 1, isEnabled: true, defaultPermissionRule: 'perm_crm' },
          { id: 'crm_leads', name: 'Leads & Inquiries', path: '/admin/crm/leads', icon: 'HiOutlineUserGroup', order: 2, isEnabled: true, defaultPermissionRule: 'perm_crm' },
          { id: 'crm_deals', name: 'Deals & Pipeline', path: '/admin/crm/deals', icon: 'HiOutlineBriefcase', order: 3, isEnabled: true, defaultPermissionRule: 'perm_crm' },
          { id: 'crm_customers', name: 'Customer Accounts', path: '/admin/crm/customers', icon: 'HiOutlineBuildingStorefront', order: 4, isEnabled: true, defaultPermissionRule: 'perm_crm' },
        ],
      },
      {
        id: 'e-agreements',
        name: 'E-Agreements Hub',
        icon: 'HiOutlineDocumentCheck',
        order: 4,
        isEnabled: true,
        submenus: [
          { id: 'e_agreements_dashboard', name: 'Agreement Studio & Contracts', path: '/admin/e-agreements', icon: 'HiOutlineDocumentCheck', order: 1, isEnabled: true, defaultPermissionRule: 'perm_agreements' },
        ],
      },
    ],
  },
  {
    key: 'people_finance',
    name: 'People & Finance',
    description: 'HR staff directory, attendance & leaves, client invoicing, GST ledgers, payroll processing, and analytics.',
    icon: 'HiOutlineUsers',
    order: 2,
    isActive: true,
    isCore: false,
    isSystemDefault: true,
    pricePerEmployee: 79,
    discountPercent: 0,
    yearlyDiscountPercent: 20,
    menus: [
      {
        id: 'team-hr',
        name: 'Human Resources',
        icon: 'HiOutlineUsers',
        order: 1,
        isEnabled: true,
        submenus: [
          { id: 'hr_users', name: 'Users & Staff Directory', path: '/admin/users', icon: 'HiOutlineUsers', order: 1, isEnabled: true, defaultPermissionRule: 'perm_users' },
          { id: 'hr_offer_letters', name: 'Staff Offer Letters', path: '/admin/offer-letters', icon: 'HiOutlineDocumentText', order: 2, isEnabled: true, defaultPermissionRule: 'perm_offer_letters' },
          { id: 'hr_documents', name: 'Employee KYC Documents', path: '/admin/documents', icon: 'HiOutlineFolderArrowDown', order: 3, isEnabled: true, defaultPermissionRule: 'perm_documents' },
          { id: 'hr_announcements', name: 'Company Announcements', path: '/admin/announcements', icon: 'HiOutlineMegaphone', order: 4, isEnabled: true, defaultPermissionRule: 'perm_announcements' },
        ],
      },
      {
        id: 'attendance-leaves',
        name: 'Attendance & Leaves',
        icon: 'HiOutlineCalendarDays',
        order: 2,
        isEnabled: true,
        submenus: [
          { id: 'hr_attendance', name: 'Daily Attendance & Regularization', path: '/admin/attendance', icon: 'HiOutlineCalendarDays', order: 1, isEnabled: true, defaultPermissionRule: 'perm_attendance' },
          { id: 'hr_leaves', name: 'Leave Requests & Holidays', path: '/admin/leaves', icon: 'HiOutlineCalendarDays', order: 2, isEnabled: true, defaultPermissionRule: 'perm_leaves' },
          { id: 'hr_attendance_settings', name: 'Shift & Geofence Policy', path: '/admin/attendance-settings', icon: 'HiOutlineClock', order: 3, isEnabled: true, defaultPermissionRule: 'perm_attendance' },
        ],
      },
      {
        id: 'finance-billing',
        name: 'Finance & Billing',
        icon: 'HiOutlineBanknotes',
        order: 3,
        isEnabled: true,
        submenus: [
          { id: 'payroll_billing', name: 'Client Invoicing & Billing', path: '/accountant/billing', icon: 'HiOutlineBanknotes', order: 1, isEnabled: true, defaultPermissionRule: 'perm_payroll' },
          { id: 'payroll_billing_invoices', name: 'Client Invoices', path: '/accountant/billing?tab=invoices', icon: 'HiOutlineDocumentText', order: 2, isEnabled: true, defaultPermissionRule: 'perm_payroll' },
          { id: 'payroll_billing_payments', name: 'Receipts & Vouchers', path: '/accountant/billing?tab=payments', icon: 'HiOutlineCreditCard', order: 3, isEnabled: true, defaultPermissionRule: 'perm_payroll' },
          { id: 'payroll_billing_ledger', name: 'Customer Ledgers', path: '/accountant/billing?tab=ledger', icon: 'HiOutlineClipboardDocumentList', order: 4, isEnabled: true, defaultPermissionRule: 'perm_payroll' },
          { id: 'payroll_billing_gst', name: 'GST & Tax Reports', path: '/accountant/billing?tab=gst', icon: 'HiOutlineDocumentChartBar', order: 5, isEnabled: true, defaultPermissionRule: 'perm_payroll' },
          { id: 'work_client_portal', name: 'Client Portal & Deliverables', path: '/admin/client-portal', icon: 'HiOutlineBuildingStorefront', order: 6, isEnabled: true, defaultPermissionRule: 'perm_client_portal' },
        ],
      },
      {
        id: 'payroll-management',
        name: 'Payroll Management',
        icon: 'HiOutlineCreditCard',
        order: 4,
        isEnabled: true,
        submenus: [
          { id: 'payroll_salary_process', name: 'Salary Process & Status', path: '/salary-process', icon: 'HiOutlineBanknotes', order: 1, isEnabled: true, defaultPermissionRule: 'perm_payroll' },
          { id: 'payroll_salary_management', name: 'Salary Structure Management', path: '/admin/salary-management', icon: 'HiOutlineCreditCard', order: 2, isEnabled: true, defaultPermissionRule: 'perm_payroll' },
          { id: 'payroll_settings', name: 'Payroll Settings Formula', path: '/admin/payroll-settings', icon: 'HiOutlineCog6Tooth', order: 3, isEnabled: true, defaultPermissionRule: 'perm_payroll' },
        ],
      },
      {
        id: 'reports-analytics',
        name: 'Reports & Analytics Hub',
        icon: 'HiOutlineDocumentArrowDown',
        order: 5,
        isEnabled: true,
        submenus: [
          { id: 'work_reports_center', name: 'Central Reports & Export Hub', path: '/admin/reports-center', icon: 'HiOutlineDocumentArrowDown', order: 1, isEnabled: true, defaultPermissionRule: 'perm_reports' },
          { id: 'work_performance', name: 'Team Performance Analysis', path: '/admin/performance', icon: 'HiOutlineChartBar', order: 2, isEnabled: true, defaultPermissionRule: 'perm_performance' },
          { id: 'work_task_reports_analytics', name: 'Task Completion Reports', path: '/admin/reports', icon: 'HiOutlineDocumentText', order: 3, isEnabled: true, defaultPermissionRule: 'perm_reports' },
        ],
      },
    ],
  },
  {
    key: 'collaboration_personal',
    name: 'Collaboration & Personal',
    description: 'Team chat channels, HD video meetings, personal attendance history, payslips, KYC & self-service tools.',
    icon: 'HiOutlineChatBubbleLeftRight',
    order: 3,
    isActive: true,
    isCore: false,
    isSystemDefault: true,
    pricePerEmployee: 29,
    discountPercent: 0,
    yearlyDiscountPercent: 20,
    menus: [
      {
        id: 'communication',
        name: 'Collaboration',
        icon: 'HiOutlineChatBubbleLeftRight',
        order: 1,
        isEnabled: true,
        submenus: [
          { id: 'collab_chat', name: 'Team Chat', path: '/admin/chat', icon: 'HiOutlineChatBubbleLeftRight', order: 1, isEnabled: true, badgeKey: 'chat', defaultPermissionRule: 'perm_chat' },
          { id: 'collab_meeting', name: 'Team Video Meeting', path: '/team-meeting', icon: 'HiOutlineVideoCamera', order: 2, isEnabled: true, badgeKey: 'meetings', defaultPermissionRule: 'perm_chat' },
        ],
      },
      {
        id: 'self-service',
        name: 'My Self-Service',
        icon: 'HiOutlineFingerPrint',
        order: 2,
        isEnabled: true,
        submenus: [
          { id: 'self_punch', name: 'Punch In / Out', path: '/punch-in', icon: 'HiOutlineFingerPrint', order: 1, isEnabled: true, defaultPermissionRule: 'all_staff' },
          { id: 'self_attendance', name: 'My Attendance History', path: '/my-attendance', icon: 'HiOutlineCalendarDays', order: 2, isEnabled: true, defaultPermissionRule: 'all_staff' },
          { id: 'self_leaves', name: 'My Leaves & Apply', path: '/my-leaves', icon: 'HiOutlineCalendarDays', order: 3, isEnabled: true, defaultPermissionRule: 'all_staff' },
          { id: 'self_salary_slips', name: 'My Salary Slips', path: '/my-salary-slips', icon: 'HiOutlineDocumentCheck', order: 4, isEnabled: true, defaultPermissionRule: 'all_staff' },
          { id: 'self_documents', name: 'My Documents & KYC', path: '/my-documents', icon: 'HiOutlineFolderArrowDown', order: 5, isEnabled: true, defaultPermissionRule: 'all_staff' },
          { id: 'self_agreements', name: 'My Agreements & Sign', path: '/my-agreements', icon: 'HiOutlineDocumentCheck', order: 6, isEnabled: true, defaultPermissionRule: 'all_staff' },
          { id: 'self_sticky_notes', name: 'Sticky Notes & Reminders', path: '/sticky-notes', icon: 'HiOutlineBookmark', order: 7, isEnabled: true, defaultPermissionRule: 'all_staff' },
          { id: 'self_time_tracker', name: 'Work Timer & Tracker', path: '/time-tracker', icon: 'HiOutlineClock', order: 8, isEnabled: true, defaultPermissionRule: 'all_staff' },
          { id: 'self_profile', name: 'My Profile', path: '/admin/profile', icon: 'HiOutlineUser', order: 9, isEnabled: true, defaultPermissionRule: 'all_staff' },
        ],
      },
    ],
  },
  {
    key: 'system_support',
    name: 'System & Support',
    description: 'Website webhooks, RBAC roles, SMTP settings, subscription billing, helpdesk ticketing & compliance circulars.',
    icon: 'HiOutlineCog6Tooth',
    order: 4,
    isActive: true,
    isCore: true,
    isSystemDefault: true,
    pricePerEmployee: 0,
    discountPercent: 0,
    yearlyDiscountPercent: 20,
    menus: [
      {
        id: 'configurations',
        name: 'Website & Integrations',
        icon: 'HiOutlineGlobeAlt',
        order: 1,
        isEnabled: true,
        submenus: [
          { id: 'config_website_feeds', name: 'Website Feeds & Webhooks', path: '/admin/integrations', icon: 'HiOutlineGlobeAlt', order: 1, isEnabled: true, defaultPermissionRule: 'perm_integrations' },
          { id: 'config_contacts', name: 'Contact Form Enquiries', path: '/admin/integrations?tab=contacts', icon: 'HiOutlineEnvelope', order: 2, isEnabled: true, defaultPermissionRule: 'perm_integrations' },
          { id: 'config_appointments', name: 'Demo & Appointments', path: '/admin/integrations?tab=appointments', icon: 'HiOutlineCalendarDays', order: 3, isEnabled: true, defaultPermissionRule: 'perm_integrations' },
          { id: 'config_careers', name: 'Career Applications', path: '/admin/integrations?tab=careers', icon: 'HiOutlineBriefcase', order: 4, isEnabled: true, defaultPermissionRule: 'perm_integrations' },
          { id: 'config_api_endpoints', name: 'API Endpoints Setup', path: '/admin/integrations?tab=config', icon: 'HiOutlineCog6Tooth', order: 5, isEnabled: true, defaultPermissionRule: 'perm_integrations' },
          { id: 'config_integration_docs', name: 'Integration Docs', path: '/admin/integrations?tab=docs', icon: 'HiOutlineCommandLine', order: 6, isEnabled: true, defaultPermissionRule: 'perm_integrations' },
        ],
      },
      {
        id: 'administration',
        name: 'System Admin',
        icon: 'HiOutlineCog6Tooth',
        order: 2,
        isEnabled: true,
        submenus: [
          { id: 'admin_roles', name: 'Roles & User Permissions', path: '/admin/roles', icon: 'HiOutlineShieldCheck', order: 1, isEnabled: true, defaultPermissionRule: 'perm_settings' },
          { id: 'admin_settings_org', name: 'Office Settings & Profile', path: '/admin/settings?tab=org', icon: 'HiOutlineCog6Tooth', order: 2, isEnabled: true, defaultPermissionRule: 'perm_settings' },
          { id: 'admin_settings_email', name: 'Company SMTP & Mail', path: '/admin/settings?tab=email', icon: 'HiOutlineEnvelope', order: 3, isEnabled: true, defaultPermissionRule: 'perm_settings' },
          { id: 'admin_billing', name: 'Subscription & Billing', path: '/admin/billing', icon: 'HiOutlineCreditCard', order: 4, isEnabled: true, defaultPermissionRule: 'admin_only' },
          { id: 'admin_backup', name: 'Data Backup & Restore', path: '/admin/backup', icon: 'HiOutlineServer', order: 5, isEnabled: true, defaultPermissionRule: 'perm_settings' },
        ],
      },
      {
        id: 'support-help',
        name: 'Help & Support',
        icon: 'HiOutlineLifebuoy',
        order: 3,
        isEnabled: true,
        submenus: [
          { id: 'ticket_solver_dashboard', name: 'Ticket Solver Desk & Access', path: '/ticket-solver', icon: 'HiOutlineShieldCheck', order: 1, isEnabled: true, defaultPermissionRule: 'ticket_solver' },
          { id: 'self_user_manual', name: 'User Manual & Operating Guide', path: '/user-manual', icon: 'HiOutlineBookOpen', order: 2, isEnabled: true, defaultPermissionRule: 'all_staff' },
          { id: 'support_company', name: 'Company Support Desk', path: '/company-support', icon: 'HiOutlineBuildingOffice2', order: 3, isEnabled: true, defaultPermissionRule: 'all_staff' },
          { id: 'support_software', name: 'Software Tech Support', path: '/software-support', icon: 'HiOutlineComputerDesktop', order: 4, isEnabled: true, defaultPermissionRule: 'all_staff' },
          { id: 'support_system', name: 'System Support Desk', path: '/support-tickets', icon: 'HiOutlineLifebuoy', order: 5, isEnabled: true, defaultPermissionRule: 'all_staff' },
          { id: 'gov_updates', name: 'Govt Rules & Compliance', path: '/government-updates', icon: 'HiOutlineScale', order: 6, isEnabled: true, defaultPermissionRule: 'all_staff' },
        ],
      },
    ],
  },
];

const ensurePlatformModules = async () => {
  const count = await PlatformModule.countDocuments();
  if (count === 0) {
    await PlatformModule.insertMany(DEFAULT_PLATFORM_MODULES);
  } else {
    // Ensure new Work & Projects submenu ('work_project_problems') is present on existing seeded workspaces
    const workMod = await PlatformModule.findOne({ key: 'work_operations' });
    if (workMod) {
      const alreadyHas = (workMod.menus || []).some((m) =>
        (m.submenus || []).some((s) => s.id === 'work_project_problems' || s.path === '/admin/project-problems')
      );
      if (!alreadyHas) {
        const workMenu = (workMod.menus || []).find((m) => m.id === 'work-projects') || workMod.menus?.[0];
        if (workMenu) {
          workMenu.submenus = workMenu.submenus || [];
          workMenu.submenus.push({
            id: 'work_project_problems',
            name: 'Problems & Features',
            path: '/admin/project-problems',
            icon: 'HiOutlineBugAnt',
            order: workMenu.submenus.length + 1,
            isEnabled: true,
            defaultPermissionRule: 'perm_projects_or_staff',
          });
          await workMod.save();
        }
      }
    }
  }
  return PlatformModule.find().sort({ order: 1, createdAt: 1 }).lean();
};

const calculateCustomModulesQuote = ({
  modules = [],
  selectedModuleKeys = [],
  seatsCount = 15,
  billingCycle = 'Monthly',
  extraDiscountPercent = 0,
}) => {
  const seats = Math.max(1, Number(seatsCount) || 1);
  const isYearly = String(billingCycle || '').toLowerCase() === 'yearly';
  const months = isYearly ? 12 : 1;
  const keySet = new Set(Array.isArray(selectedModuleKeys) ? selectedModuleKeys.map((k) => String(k).toLowerCase()) : []);

  const includedModules = modules.filter(
    (m) => m.isActive !== false && (m.isCore || keySet.has(String(m.key).toLowerCase()))
  );

  let perEmployeeMonthlyBeforeDiscount = 0;
  let perEmployeeMonthlyAfterModuleDiscount = 0;
  let totalBeforeAnyDiscount = 0;
  let totalAfterModuleDiscount = 0;
  let totalAfterCycleDiscount = 0;

  const breakdown = includedModules.map((mod) => {
    const rate = Math.max(0, Number(mod.pricePerEmployee) || 0);
    const modOff = Math.min(95, Math.max(0, Number(mod.discountPercent) || 0));
    const yrOff = isYearly ? Math.min(95, Math.max(0, Number(mod.yearlyDiscountPercent ?? 20))) : 0;

    const rateAfterModOff = rate * (1 - modOff / 100);
    const grossForPeriod = rate * seats * months;
    const afterModForPeriod = rateAfterModOff * seats * months;
    const afterYrForPeriod = afterModForPeriod * (1 - yrOff / 100);

    perEmployeeMonthlyBeforeDiscount += rate;
    perEmployeeMonthlyAfterModuleDiscount += rateAfterModOff;
    totalBeforeAnyDiscount += grossForPeriod;
    totalAfterModuleDiscount += afterModForPeriod;
    totalAfterCycleDiscount += afterYrForPeriod;

    return {
      key: mod.key,
      name: mod.name,
      isCore: Boolean(mod.isCore),
      pricePerEmployeeMonthly: rate,
      moduleDiscountPercent: modOff,
      yearlyDiscountPercent: yrOff,
      effectivePerEmployeeMonthly: Number((afterYrForPeriod / seats / months).toFixed(2)),
      lineTotal: Math.round(afterYrForPeriod),
    };
  });

  const extraOff = Math.min(95, Math.max(0, Number(extraDiscountPercent) || 0));
  const netBasePrice = Math.max(0, Math.round(totalAfterCycleDiscount * (1 - extraOff / 100)));
  const grossSubtotal = Math.round(totalBeforeAnyDiscount);
  const totalDiscountAmount = Math.max(0, grossSubtotal - netBasePrice);
  const gstAmount = Math.round(netBasePrice * 0.18);
  const totalPayable = netBasePrice + gstAmount;

  return {
    billingCycle: isYearly ? 'Yearly' : 'Monthly',
    durationDays: isYearly ? 365 : 30,
    months,
    seats,
    perEmployeeMonthlyBase: Math.round(perEmployeeMonthlyBeforeDiscount),
    perEmployeeMonthlyEffective: Math.round(perEmployeeMonthlyAfterModuleDiscount),
    grossSubtotal,
    totalDiscountAmount,
    extraDiscountPercent: extraOff,
    basePrice: netBasePrice,
    gstAmount,
    totalAmount: totalPayable,
    selectedModuleKeys: includedModules.map((m) => m.key),
    breakdown,
  };
};

module.exports = {
  DEFAULT_PLATFORM_MODULES,
  ensurePlatformModules,
  calculateCustomModulesQuote,
};
