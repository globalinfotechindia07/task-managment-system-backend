const fs = require('fs');
const path = require('path');
const puppeteer = require('puppeteer');
const { PDFDocument } = require('pdf-lib');

const UPLOADS_ROOT = path.join(__dirname, '../../uploads');

const escapeHtml = (str = '') =>
  String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

const resolveUploadPath = (urlPath) => {
  if (!urlPath || typeof urlPath !== 'string') return null;
  const clean = urlPath.split('?')[0].replace(/^\/+/, '');
  const rel = clean.startsWith('uploads/') ? clean.slice('uploads/'.length) : clean;
  const fullPath = path.resolve(UPLOADS_ROOT, rel);
  if (!fullPath.startsWith(path.resolve(UPLOADS_ROOT))) return null;
  return fs.existsSync(fullPath) ? fullPath : null;
};

const fileToDataUri = (filePath) => {
  if (!filePath || !fs.existsSync(filePath)) return '';
  const ext = path.extname(filePath).toLowerCase().replace('.', '');
  const mime =
    ext === 'jpg' || ext === 'jpeg'
      ? 'image/jpeg'
      : ext === 'webp'
      ? 'image/webp'
      : ext === 'gif'
      ? 'image/gif'
      : 'image/png';
  const buf = fs.readFileSync(filePath);
  return `data:${mime};base64,${buf.toString('base64')}`;
};

const splitContentPages = (html) => {
  if (!html || !String(html).trim()) return [''];
  const parts = String(html).split(/<hr[^>]*>/gi);
  return parts.length > 0 ? parts : [''];
};

const formatINR = (num) => (Number(num) || 0).toLocaleString('en-IN');

/**
 * Generates an A4 multi-page PDF Buffer for an OfferLetter matching the frontend A4 preview.
 * Supports both Image (PNG/JPG/WEBP) and PDF letterheads.
 */
async function generateOfferLetterPdf(offer) {
  const company = offer.company || {};
  const companyLetterhead = company.letterhead || {};
  const effectiveLetterheadUrl = offer.letterheadUrl || companyLetterhead.url || '';
  const letterheadDiskPath = offer.useLetterhead ? resolveUploadPath(effectiveLetterheadUrl) : null;
  const isPdfBackdrop = Boolean(letterheadDiskPath && /\.pdf$/i.test(letterheadDiskPath));
  const imageBackdropUri = !isPdfBackdrop && letterheadDiskPath ? fileToDataUri(letterheadDiskPath) : '';
  const hasBackdrop = Boolean(offer.useLetterhead && (isPdfBackdrop || imageBackdropUri));

  const headerHeight = Number(offer.letterheadHeaderHeight ?? companyLetterhead.headerHeight ?? 130);
  const footerHeight = Number(offer.letterheadFooterHeight ?? companyLetterhead.footerHeight ?? 80);

  const signatureUri = offer.includeSignAndSeal ? fileToDataUri(resolveUploadPath(companyLetterhead.signatureUrl)) : '';
  const sealUri = offer.includeSignAndSeal ? fileToDataUri(resolveUploadPath(companyLetterhead.sealUrl)) : '';

  const pages = splitContentPages(offer.customContent);
  const totalPages = pages.length;
  const companyName = company.name || 'GLOBAL INFOTECH INDIA';
  const companyAddress = company.address || 'Corporate Headquarters, IT Park';
  const companyGst = company.gstNumber || '27AABCU9603R1ZM';
  const companyCin = company.registrationNumber || 'U72900MH2026PTC123456';
  const initials = companyName.slice(0, 2).toUpperCase();

  const issueDateStr = new Date(offer.createdAt || Date.now()).toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'long',
    year: 'numeric',
  });
  const joiningDateStr = offer.joiningDate
    ? new Date(offer.joiningDate).toLocaleDateString('en-IN', {
        day: '2-digit',
        month: 'long',
        year: 'numeric',
      })
    : 'TBD';

  const salaryRowsHtml = (offer.salaryBreakup || [])
    .map(
      (b) => `
      <tr>
        <td style="padding:6px 10px;border-bottom:1px solid #e2e8f0;color:#1e293b;">
          ${escapeHtml(b.name)}
          ${b.type === 'Deduction' ? '<span style="font-size:10px;color:#e11d48;font-weight:600;"> (Deduction)</span>' : ''}
        </td>
        <td style="padding:6px 10px;border-bottom:1px solid #e2e8f0;text-align:right;font-family:monospace;font-weight:600;">₹${formatINR(b.monthlyAmount)}</td>
        <td style="padding:6px 10px;border-bottom:1px solid #e2e8f0;text-align:right;font-family:monospace;color:#475569;">₹${formatINR(b.annualAmount)}</td>
      </tr>`
    )
    .join('');

  const pageBlocksHtml = pages
    .map((pageHtml, idx) => {
      const pageNumber = idx + 1;
      const isFirst = idx === 0;
      const isLast = idx === totalPages - 1;
      const hasCustomHtml = Boolean(pageHtml && pageHtml.replace(/<[^>]*>/g, '').trim());

      const bodyHtml = hasCustomHtml
        ? `<div class="quill-body">${pageHtml}</div>`
        : isFirst
        ? `<div class="quill-body">
            <p>Dear <strong>${escapeHtml(offer.candidateName)}</strong>,</p>
            <p>We are delighted to offer you employment with <strong>${escapeHtml(companyName)}</strong> as <strong>${escapeHtml(offer.designation)}</strong> in the <strong>${escapeHtml(offer.department || 'General')}</strong> department. We believe that your skills and background make you a valuable addition to our team.</p>
            <p>Your scheduled date of joining will be <strong>${escapeHtml(joiningDateStr)}</strong>, and your working location will be <strong>${escapeHtml(offer.workLocation || 'Office - Headquarters')}</strong> on a <strong>${escapeHtml(offer.employmentType || 'Full-Time')}</strong> basis. You will undergo a probationary period of <strong>${offer.probationPeriodMonths || 3} months</strong>.</p>
          </div>`
        : '';

      const pageStyle = imageBackdropUri
        ? `background-image:url("${imageBackdropUri}");background-size:100% 100%;background-repeat:no-repeat;background-position:center;`
        : isPdfBackdrop
        ? 'background:transparent;'
        : 'background:#ffffff;';

      const topPad = hasBackdrop ? `${headerHeight}px` : '28px';
      const bottomPad = hasBackdrop ? `${footerHeight}px` : '28px';

      return `
      <div class="a4-page ${!isLast ? 'page-break' : ''}" style="${pageStyle}">
        ${
          !hasBackdrop
            ? `<div class="fallback-header">
                <div>
                  <h2 style="margin:0;font-size:22px;font-weight:900;color:#0f172a;">${escapeHtml(companyName)}</h2>
                  <p style="margin:4px 0 0;font-size:11px;color:#64748b;">${escapeHtml(companyAddress)}</p>
                  <p style="margin:2px 0 0;font-size:10px;color:#94a3b8;">GSTIN: ${escapeHtml(companyGst)} | CIN: ${escapeHtml(companyCin)}</p>
                </div>
                <div class="logo-box">${escapeHtml(initials)}</div>
              </div>`
            : ''
        }

        <div class="page-content" style="padding-top:${topPad};padding-bottom:${bottomPad};">
          <div>
            <div class="ref-row">
              <span><strong>Ref No:</strong> <span style="font-family:monospace;">${escapeHtml(offer.offerNumber)}</span></span>
              <span><strong>Date:</strong> ${escapeHtml(issueDateStr)}</span>
            </div>

            ${
              isFirst
                ? `<div style="margin-top:10px;font-size:12px;">
                    <div style="font-weight:700;font-size:14px;color:#0f172a;">${escapeHtml(offer.candidateName)}</div>
                    ${offer.candidateAddress ? `<div style="color:#475569;">${escapeHtml(offer.candidateAddress)}</div>` : ''}
                    <div style="color:#64748b;">${escapeHtml(offer.candidateEmail)}</div>
                    ${offer.candidatePhone ? `<div style="color:#64748b;">${escapeHtml(offer.candidatePhone)}</div>` : ''}
                  </div>
                  <div class="subject-line">
                    Subject: Formal Offer of Employment – ${escapeHtml(offer.designation)}
                  </div>`
                : ''
            }

            ${bodyHtml}

            ${
              isLast
                ? `<div style="margin-top:14px;">
                    <div style="font-size:11px;font-weight:700;text-transform:uppercase;color:#0f172a;margin-bottom:6px;">
                      Annexure A: Compensation & Benefits Structure
                    </div>
                    <table style="width:100%;border-collapse:collapse;border:1px solid #cbd5e1;font-size:11px;">
                      <thead>
                        <tr style="background:#f1f5f9;color:#334155;font-weight:700;">
                          <th style="padding:7px 10px;text-align:left;border-bottom:1px solid #cbd5e1;">Salary Component</th>
                          <th style="padding:7px 10px;text-align:right;border-bottom:1px solid #cbd5e1;">Monthly (₹)</th>
                          <th style="padding:7px 10px;text-align:right;border-bottom:1px solid #cbd5e1;">Annual (₹)</th>
                        </tr>
                      </thead>
                      <tbody>
                        ${salaryRowsHtml}
                        <tr style="background:#ecfdf5;font-weight:700;color:#064e3b;">
                          <td style="padding:7px 10px;border-top:2px solid #6ee7b7;">Gross Total CTC (Cost to Company)</td>
                          <td style="padding:7px 10px;border-top:2px solid #6ee7b7;text-align:right;font-family:monospace;">₹${formatINR(offer.monthlyGross)}</td>
                          <td style="padding:7px 10px;border-top:2px solid #6ee7b7;text-align:right;font-family:monospace;">₹${formatINR(offer.annualCTC)}</td>
                        </tr>
                        <tr style="background:#eef2ff;font-weight:600;color:#312e81;">
                          <td style="padding:6px 10px;">Estimated Net Monthly Payout</td>
                          <td style="padding:6px 10px;text-align:right;font-family:monospace;font-weight:700;">₹${formatINR(offer.netMonthlyTakeHome)}</td>
                          <td style="padding:6px 10px;text-align:right;font-family:monospace;">₹${formatINR((offer.netMonthlyTakeHome || 0) * 12)}</td>
                        </tr>
                      </tbody>
                    </table>
                  </div>
                  ${
                    offer.termsAndConditions
                      ? `<div style="margin-top:14px;">
                          <div style="font-size:11px;font-weight:700;text-transform:uppercase;color:#0f172a;margin-bottom:4px;">
                            Key Terms & Employment Conditions
                          </div>
                          <div style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:6px;padding:10px;font-size:10px;line-height:1.5;color:#475569;font-family:monospace;white-space:pre-line;">${escapeHtml(offer.termsAndConditions)}</div>
                        </div>`
                      : ''
                  }`
                : ''
            }
          </div>

          <div>
            ${
              isLast
                ? `<div style="margin-top:20px;padding-top:16px;border-top:1px solid #e2e8f0;display:flex;justify-content:space-between;align-items:flex-end;">
                    <div style="font-size:11px;">
                      <div style="font-weight:700;color:#0f172a;">Candidate Acceptance:</div>
                      <div style="color:#64748b;font-size:10px;">I accept the terms and conditions outlined above.</div>
                      <div style="width:170px;border-bottom:1px solid #94a3b8;height:28px;margin-top:6px;"></div>
                      <div style="font-size:10px;color:#64748b;margin-top:4px;">Signature & Date: _________________</div>
                    </div>
                    <div style="text-align:right;font-size:11px;">
                      <div style="color:#64748b;font-size:10px;margin-bottom:4px;">For <strong>${escapeHtml(companyName)}</strong></div>
                      <div style="display:flex;align-items:center;justify-content:flex-end;gap:8px;margin-bottom:4px;">
                        ${sealUri ? `<img src="${sealUri}" style="width:58px;height:58px;object-fit:contain;" />` : ''}
                        ${signatureUri ? `<img src="${signatureUri}" style="height:38px;object-fit:contain;" />` : ''}
                      </div>
                      <div style="font-weight:700;font-size:13px;color:#0f172a;">${escapeHtml(companyLetterhead.authorizedSignatoryName || 'Authorized Signatory')}</div>
                      <div style="font-size:10px;color:#64748b;">${escapeHtml(companyLetterhead.authorizedSignatoryDesignation || 'Human Resources Department')}</div>
                    </div>
                  </div>`
                : ''
            }
            ${
              totalPages > 1
                ? `<div style="padding-top:8px;text-align:right;font-size:10px;color:#94a3b8;font-family:monospace;">Page ${pageNumber} of ${totalPages}</div>`
                : ''
            }
          </div>
        </div>

        ${
          !hasBackdrop && isLast
            ? `<div style="padding:12px;border-top:1px solid #e2e8f0;text-align:center;font-size:10px;color:#94a3b8;background:#f8fafc;">
                This document is digitally verified and issued on behalf of ${escapeHtml(companyName)}.
              </div>`
            : ''
        }
      </div>`;
    })
    .join('');

  const fullHtml = `<!DOCTYPE html>
  <html>
    <head>
      <meta charset="utf-8" />
      <style>
        @page { size: A4; margin: 0; }
        * { box-sizing: border-box; }
        html, body { margin: 0; padding: 0; font-family: Arial, Helvetica, sans-serif; color: #1e293b; background: ${isPdfBackdrop ? 'transparent' : '#ffffff'}; }
        .a4-page { width: 210mm; min-height: 297mm; display: flex; flex-direction: column; justify-content: space-between; position: relative; }
        .page-break { page-break-after: always; break-after: page; }
        .fallback-header { padding: 28px 36px; border-bottom: 2px solid #4f46e5; display: flex; align-items: center; justify-content: space-between; background: #f8fafc; }
        .logo-box { width: 52px; height: 52px; border-radius: 10px; background: #4f46e5; color: #ffffff; display: flex; align-items: center; justify-content: center; font-weight: 800; font-size: 18px; }
        .page-content { flex: 1; padding-left: 44px; padding-right: 44px; display: flex; flex-direction: column; justify-content: space-between; }
        .ref-row { display: flex; justify-content: space-between; font-size: 11px; color: #475569; border-bottom: 1px solid #e2e8f0; padding-bottom: 6px; }
        .subject-line { margin-top: 10px; margin-bottom: 10px; font-size: 13px; font-weight: 700; color: #1e1b4b; text-transform: uppercase; border-bottom: 1px solid #c7d2fe; padding-bottom: 4px; }
        .quill-body { font-size: 12px; line-height: 1.6; color: #334155; }
        .quill-body p { margin: 0 0 8px; }
        .quill-body ul { list-style: disc; padding-left: 20px; margin: 0 0 8px; }
        .quill-body ol { list-style: decimal; padding-left: 20px; margin: 0 0 8px; }
        .quill-body h1 { font-size: 16px; font-weight: 700; margin: 8px 0 6px; }
        .quill-body h2 { font-size: 14px; font-weight: 700; margin: 8px 0 6px; }
      </style>
    </head>
    <body>${pageBlocksHtml}</body>
  </html>`;

const launchPdfBrowser = async () => {
  const launchArgs = ['--no-sandbox', '--disable-setuid-sandbox'];
  try {
    return await puppeteer.launch({ headless: true, args: launchArgs });
  } catch (err) {
    const candidates = [
      process.env.PUPPETEER_EXECUTABLE_PATH,
      'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
      'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
      'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
      'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
      '/usr/bin/google-chrome',
      '/usr/bin/chromium-browser',
      '/usr/bin/chromium',
    ].filter(Boolean);

    for (const exePath of candidates) {
      if (fs.existsSync(exePath)) {
        return await puppeteer.launch({
          headless: true,
          executablePath: exePath,
          args: launchArgs,
        });
      }
    }
    throw err;
  }
};

  const browser = await launchPdfBrowser();

  try {
    const page = await browser.newPage();
    await page.setContent(fullHtml, { waitUntil: 'networkidle0' });
    const contentPdfBytes = await page.pdf({
      format: 'A4',
      printBackground: true,
      omitBackground: isPdfBackdrop,
      margin: { top: '0mm', right: '0mm', bottom: '0mm', left: '0mm' },
    });

    if (!isPdfBackdrop || !letterheadDiskPath) {
      return Buffer.from(contentPdfBytes);
    }

    // Merge PDF letterhead behind every generated page
    const letterheadBytes = fs.readFileSync(letterheadDiskPath);
    const letterheadDoc = await PDFDocument.load(letterheadBytes);
    const contentDoc = await PDFDocument.load(contentPdfBytes);
    const outDoc = await PDFDocument.create();

    const [letterheadTemplate] = await outDoc.embedPdf(letterheadDoc, [0]);
    const contentPages = contentDoc.getPages();

    for (let i = 0; i < contentPages.length; i += 1) {
      const [embeddedContent] = await outDoc.embedPages([contentPages[i]]);
      const { width, height } = contentPages[i].getSize();
      const newPage = outDoc.addPage([width, height]);
      newPage.drawPage(letterheadTemplate, { x: 0, y: 0, width, height });
      newPage.drawPage(embeddedContent, { x: 0, y: 0, width, height });
    }

    const mergedBytes = await outDoc.save();
    return Buffer.from(mergedBytes);
  } finally {
    await browser.close();
  }
}

module.exports = { generateOfferLetterPdf };
